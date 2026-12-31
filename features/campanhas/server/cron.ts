import "server-only";
import { grafiasDoTelefone } from "@/lib/clientes";
import { desistirDaBusca, estadoDoNumero, fecharBusca } from "./campanhas";
import { NOME_AUSENTE } from "../apify-campos";
import { enviarParteAtiva } from "@/lib/envio-ativo";
import type { ArquivoParaEnviar } from "@/lib/evolution";
import { baixarArquivo } from "./arquivos";
import {
  atrasoDaParte,
  camposDaLinha,
  faltasDoLead,
  partesDaVarianteN,
  partesParaLead,
  quantasVariantes,
  tempoMaximoDaSequencia,
  textoGravado,
  type LinhaDaParte,
  type ParteDoLead,
} from "../sequencia";
import { fonteApify } from "./apify";
import { diaIsoSP, inicioDoDiaSP } from "@/lib/fuso";
import { minutosAgoraSP } from "@/lib/horarios";
import {
  MESES_DE_RETENCAO,
  ehHoraDaLimpeza,
  PARADAS_PARA_PAUSAR,
  dentroDaJanela,
  proximoEnvioEm,
  marcarRoboPelaIa,
  respostasDosEnvios,
  varianteDaOrdem,
  type EnvioObservado,
  type MensagemRecebida,
} from "../regras";
import { partesDaLinha } from "@/lib/resposta-automatica";
import type { Supa } from "@/lib/supabase/tipos";
import { ROTULO_SEM_TURNO } from "@/features/nucleo/regras/textos";
import { envDoServidor } from "@/lib/env";

// O CRON DA PROSPECÇÃO (docs/plano-campanhas.md, seção 5.2): `GET
// /api/prospeccao/cron` a cada 5 minutos, chamado pelo pg_cron do Supabase (D3:
// a Vercel Hobby só roda cron uma vez por dia). Cada execução:
// 1. ativa as agendadas cujo início chegou e apaga da base, pela guarda LGPD (D8),
//    quem entrou há 12 meses e nunca respondeu;
// 2. fecha as buscas que o webhook da fonte não fechou;
// 3. manda a sequência de UM lead por campanha que está na vez (`proximo_envio_em`), parte
//    a parte pelo `enviarParteAtiva`, com o nome limpo e a saudação da hora (sem linha de saída desde 27/11/2026)
//    postos pelo código (`textoParaLead`), grava o texto que saiu e marca o próximo
//    envio (`proximoEnvioEm`);
// 4. lê `chat_messages` (SÓ leitura) atrás das respostas e dos pedidos para parar,
//    e pausa a campanha com pedidos demais no dia (D6).
// Nada aqui escreve em tabela de conversa; nada aqui toca o n8n.
//
// O job do banco (`prospeccao_tick_5m`) só chama esta rota quando há trabalho: campanha
// rodando ou agendada, envio em observação, busca buscando, ou a janela da limpeza. A
// condição está em SQL (migração `prospeccao_cron_so_com_trabalho`) e repete o que este
// arquivo faz: um trabalho novo aqui precisa entrar lá, senão o job não chama.

/** Quanto tempo a vez de uma campanha fica reservada para esta execução (uma que morrer devolve sozinha). */
const RESERVA_MS = 4 * 60_000;
/** Por quantos dias depois do envio o cron ainda procura a resposta. */
const OBSERVACAO_DIAS = 14;
/** Uma busca sem webhook depois disto é conferida na fonte pelo cron. */
const BUSCA_PRESA_MS = 8 * 60_000;
/** Campanhas atendidas por execução (cada uma manda no máximo uma mensagem). */
const CAMPANHAS_POR_EXECUCAO = 20;
/** Celulares por leitura de `chat_messages` (as grafias com e sem o nono dígito e com e sem o JID vão juntas). */
const FONES_POR_LEITURA = 25;
/** Mensagens por página dessa leitura (o teto do PostgREST); a leitura segue de página em página até o fim. */
const MENSAGENS_POR_PAGINA = 1000;
const LEAD_NENHUM = "00000000-0000-0000-0000-000000000000";
/** Depois disto o tick não começa outra campanha (a rota tem `maxDuration` de 120 s). */
const ORCAMENTO_DE_ENVIO_MS = 60_000;
/** Uma sequência só começa se o pior caso dela termina antes disto (folga dos 120 s da rota). */
const FIM_DO_TICK_MS = 105_000;
/** Uma busca ainda "buscando" depois disto é dada como perdida (execução sumida na fonte). */
const BUSCA_PERDIDA_MS = 2 * 60 * 60_000;

export interface ResumoDoTick {
  campanhas: number;
  enviados: number;
  pausadas: number;
  respostas: number;
}

export async function tickProspeccao(svc: Supa, agora: number): Promise<ResumoDoTick> {
  const comeco = Date.now();
  const agoraIso = new Date(agora).toISOString();
  const inicioDoDia = new Date(inicioDoDiaSP(diaIsoSP(agora))).toISOString();

  const corte = new Date(agora);
  corte.setUTCMonth(corte.getUTCMonth() - MESES_DE_RETENCAO);
  await Promise.all([
    chamar(svc.rpc("prospeccao_ativar_agendadas", { p_agora: agoraIso })),
    // Uma vez por dia, de madrugada (D12): não a cada 5 min.
    ehHoraDaLimpeza(minutosAgoraSP(new Date(agora)))
      ? chamar(svc.rpc("prospeccao_apagar_antigos", { p_antes: corte.toISOString() }))
      : Promise.resolve(),
  ]);

  // As respostas e os pedidos para parar ANTES dos envios: um "SAIR" lido agora já
  // tira o lead de toda fila neste tick. Se a leitura falhar, este tick não envia.
  const respostas = await registrarRespostas(svc, agora, inicioDoDia);

  await fecharBuscasPresas(svc, agora);

  const { data: devidas, error } = await svc
    .from("prospeccao_campanhas")
    .select("id")
    .eq("status", "rodando")
    .lte("proximo_envio_em", agoraIso)
    .order("proximo_envio_em")
    .limit(CAMPANHAS_POR_EXECUCAO);
  if (error) throw error;
  let enviados = 0;
  let tentadas = 0;
  let pausadas = 0;
  for (const c of devidas ?? []) {
    // Folga para a rota terminar dentro do `maxDuration`: o resto fica para o próximo tick.
    if (Date.now() - comeco > ORCAMENTO_DE_ENVIO_MS) break;
    try {
      // Fora da janela (uma agendada que ativou de noite ou no domingo): só empurra a vez
      // para a próxima abertura. A janela é conferida aqui, num lugar só, para todo envio.
      if (!dentroDaJanela(agora)) {
        await adiar(svc, c.id, proximoEnvioEm(agora, 0));
        continue;
      }
      // A sequência da campanha e a lista dela, ANTES de reservar um lead: uma sequência
      // que não cabe no resto do tick fica para o próximo, sem tocar em lead nenhum.
      const seq = await sequenciaDaCampanha(svc, c.id);
      // A primeira campanha do tick sempre pode começar (senão uma sequência longa nunca sairia).
      if (tentadas > 0 && Date.now() - comeco + tempoMaximoDaSequencia(seq.partes.length > 0 ? seq.partes : [{ tipo: "texto" }]) > FIM_DO_TICK_MS) break;
      tentadas++;
      const r = await vezDaCampanha(svc, c.id, agora, inicioDoDia, seq);
      if (r === "enviado") enviados++;
      if (r === "pausada") pausadas++;
    } catch (e) {
      // Uma campanha que falhou não segura as outras; a reserva vence e ela volta na próxima.
      console.error("prospecção, vez da campanha:", c.id, e);
    }
  }
  return { campanhas: devidas?.length ?? 0, enviados, pausadas, respostas };
}

/** As partes da campanha (todas as variantes) e a lista de onde vêm os campos dos leads. */
interface Sequencia {
  partes: LinhaDaParte[];
  buscaId: string | null;
}

async function sequenciaDaCampanha(svc: Supa, campanhaId: string): Promise<Sequencia> {
  const [{ data: partes, error: e1 }, { data: campanha, error: e2 }] = await Promise.all([
    svc
      .from("prospeccao_partes")
      .select("variante, ordem, tipo, texto, origem, link, arquivo_path, mime, nome_arquivo")
      .eq("campanha_id", campanhaId)
      .order("variante")
      .order("ordem"),
    svc.from("prospeccao_campanhas").select("filtro").eq("id", campanhaId).maybeSingle(),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const filtro = campanha?.filtro && typeof campanha.filtro === "object" && !Array.isArray(campanha.filtro) ? campanha.filtro : {};
  const buscaId = typeof filtro.buscaId === "string" && filtro.buscaId ? filtro.buscaId : null;
  return { partes: (partes ?? []) as LinhaDaParte[], buscaId };
}

/** Só muda a vez da campanha (`adiar` não toca em lead nenhum). */
function adiar(svc: Supa, campanhaId: string, proximo: number) {
  return chamar(
    svc.rpc("prospeccao_registrar_envio", {
      p_campanha: campanhaId,
      p_lead: LEAD_NENHUM,
      p_resultado: "adiar",
      p_variante: 0,
      p_erro: null,
      p_proximo: new Date(proximo).toISOString(),
    }),
  );
}

async function chamar(p: PromiseLike<{ error: unknown }>) {
  const { error } = await p;
  if (error) throw error;
}

async function fecharBuscasPresas(svc: Supa, agora: number) {
  if (!envDoServidor("APIFY_TOKEN")) return;
  const { data, error } = await svc
    .from("prospeccao_buscas")
    .select("id, criada_em")
    .eq("status", "buscando")
    .lt("criada_em", new Date(agora - BUSCA_PRESA_MS).toISOString())
    .order("criada_em")
    .limit(5);
  if (error) throw error;
  for (const b of data ?? []) {
    // Passou do prazo e a fonte ainda não fechou (ou nem responde): desiste, e a fila
    // de buscas paradas não fica presa nas mesmas cinco para sempre.
    const perdida = Date.parse(b.criada_em) < agora - BUSCA_PERDIDA_MS;
    try {
      const situacao = await fecharBusca(svc, fonteApify, b.id);
      if (situacao === "buscando" && perdida) await desistirDaBusca(svc, b.id);
    } catch (e) {
      console.error("prospecção, busca presa:", b.id, e);
      if (perdida) await desistirDaBusca(svc, b.id).catch(() => undefined);
    }
  }
}

/**
 * A VEZ de uma campanha: reserva e reivindica UM lead no SQL (duas execuções nunca
 * mandam para o mesmo lead), confere o número, manda e grava o resultado com o
 * próximo envio. Sem número conectado (ou sem instância), a campanha pausa sozinha
 * (D6) e o lead volta para a fila.
 */
async function vezDaCampanha(
  svc: Supa,
  campanhaId: string,
  agora: number,
  inicioDoDia: string,
  seq: Sequencia,
): Promise<"enviado" | "pausada" | "nada"> {
  const { data, error } = await svc.rpc("prospeccao_reivindicar_envio", {
    p_campanha: campanhaId,
    p_agora: new Date(agora).toISOString(),
    p_inicio_do_dia: inicioDoDia,
    p_reserva_ate: new Date(agora + RESERVA_MS).toISOString(),
  });
  if (error) throw error;
  const vez = data?.[0];
  if (!vez || vez.situacao === "concluida") return "nada";
  if (vez.situacao === "cota_cheia") {
    await adiar(svc, campanhaId, proximoEnvioEm(agora, vez.enviados_hoje ?? 0));
    return "nada";
  }
  if (vez.situacao !== "enviar" || !vez.lead_id || !vez.telefone || !vez.client_id) return "nada";
  const lead = vez.lead_id;
  const registrar = (
    resultado: "enviado" | "falhou" | "devolver",
    variante: number,
    erro: string | null,
    proximo: number,
    texto?: string,
  ) =>
    chamar(
      svc.rpc("prospeccao_registrar_envio", {
        p_campanha: campanhaId,
        p_lead: lead,
        p_resultado: resultado,
        p_variante: variante,
        p_erro: erro,
        p_proximo: new Date(proximo).toISOString(),
        // O texto exato que saiu (11/11/2026): a origem do contato mostra ao agente o que o lead recebeu.
        p_texto: texto,
      }),
    );

  // O lead já está reivindicado ("enviado" no banco, para nunca sair duas vezes).
  // Até a mensagem ser entregue à Evolution, qualquer falha o devolve à fila.
  let entregueAEvolution = false;
  try {
    const hoje = vez.enviados_hoje ?? 0;
    const pausar = async (motivo: string) => {
      await chamar(svc.rpc("prospeccao_pausar_campanha", { p_quem: null, p_id: campanhaId, p_motivo: motivo }));
      await registrar("devolver", 0, null, agora + RESERVA_MS);
      return "pausada" as const;
    };
    if (!vez.instancia) return await pausar("A empresa do número não tem WhatsApp");
    const estado = await estadoDoNumero(vez.instancia);
    // Só "desconectado" pausa (D6); "reconectando" ou uma falha da Evolution tenta no próximo tick.
    if (estado === "desconectado") return await pausar("WhatsApp desconectado");
    if (estado !== "conectado") {
      await registrar("devolver", 0, null, agora + RESERVA_MS);
      return "nada";
    }
    // Um nome que a fonte não trouxe não vai para dentro da mensagem ("Achei a Sem nome...").
    const empresa = (vez.nome ?? "").trim();
    if (!empresa || empresa === NOME_AUSENTE) {
      await registrar("falhou", 0, "Lead sem o nome da empresa", proximoEnvioEm(agora, hoje));
      return "nada";
    }
    // A SEQUÊNCIA (27/11/2026, docs/plano-agentes-por-campanha.md, seção 6): as partes da
    // variante do lead, na ordem; campanha antiga sem partes manda o texto como uma parte.
    const textos = vez.variantes ?? [];
    const variante = varianteDaOrdem(vez.ordem ?? 0, quantasVariantes(seq.partes, textos));
    const partes = partesDaVarianteN(seq.partes, variante, textos);
    // A cidade do lead sai do fim do nome (`nomeParaMensagem`) e os campos vêm da lista dele.
    const [{ data: doLead, error: eLead }, { data: daLista, error: eLista }] = await Promise.all([
      svc.from("prospeccao_leads").select("cidade").eq("id", lead).maybeSingle(),
      seq.buscaId
        ? svc.from("prospeccao_busca_leads").select("campos").eq("busca_id", seq.buscaId).eq("lead_id", lead).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (eLead) throw eLead;
    if (eLista) throw eLista;
    const campos = camposDaLinha(daLista?.campos);
    // Campo usado e vazio para este lead: fora da fila, com o motivo (nunca uma mensagem com "{destaque}").
    const faltas = faltasDoLead(partes, campos);
    if (partes.length === 0 || faltas.length > 0) {
      const motivo = partes.length === 0 ? "A campanha não tem mensagem" : `Campo vazio na lista: {${faltas[0]}}`;
      await registrar("falhou", 0, motivo, proximoEnvioEm(agora, hoje));
      return "nada";
    }
    const prontas = partesParaLead(partes, { empresa, cidade: doLead?.cidade, campos }, agora);
    // Os arquivos são baixados ANTES da primeira parte: um link quebrado nunca deixa a
    // sequência pela metade. Um link é do lead (campo da lista), então o lead sai da fila.
    const envios: ({ tipo: "texto"; texto: string } | ArquivoParaEnviar)[] = [];
    for (const p of prontas) {
      if (p.tipo === "texto") {
        envios.push({ tipo: "texto", texto: p.texto });
        continue;
      }
      const a = await baixarArquivo(svc, p);
      if (typeof a === "string") {
        await registrar("falhou", 0, a, proximoEnvioEm(agora, hoje));
        return "nada";
      }
      envios.push(a);
    }
    entregueAEvolution = true;
    const saiu: ParteDoLead[] = [];
    for (let i = 0; i < prontas.length; i++) {
      const p = prontas[i];
      const resultado = await enviarParteAtiva({
        instancia: vez.instancia,
        telefone: vez.telefone,
        numeroDeAvisos: vez.avisos,
        parte: envios[i],
        delayMs: atrasoDaParte(),
      });
      if (resultado !== "enviado") {
        // Sem confirmação da Evolution (a parte pode até ter saído) ou pulado (número de
        // teste ou o de avisos): o lead sai da fila com o motivo e o que já saiu fica
        // gravado; nunca é tentado de novo, para nunca receber duas vezes.
        const erro =
          resultado === "recusado"
            ? `O WhatsApp não confirmou o envio${prontas.length > 1 ? ` (parte ${i + 1} de ${prontas.length})` : ""}`
            : "Número de teste ou de avisos";
        await registrar("falhou", variante, erro, proximoEnvioEm(agora, hoje), saiu.length > 0 ? textoGravado(saiu) : undefined);
        return "nada";
      }
      saiu.push(p);
    }
    // `enviado_em` é gravado AGORA, depois da última parte: a janela da trava do robô e o
    // aviso "Lead da campanha respondeu" contam dela.
    await registrar("enviado", variante, null, proximoEnvioEm(agora, hoje + 1), textoGravado(saiu));
    return "enviado";
  } catch (e) {
    if (!entregueAEvolution) await registrar("devolver", 0, null, agora + RESERVA_MS).catch(() => undefined);
    throw e;
  }
}

/**
 * As respostas: lê, por empresa e em lotes de celulares, as mensagens RECEBIDAS
 * depois dos envios observados (os dos últimos 14 dias) e grava a primeira
 * resposta e os pedidos para parar (`respostasDosEnvios`, puro). A pausa por
 * pedidos demais no dia (D6) acontece no SQL, na mesma transação.
 */
async function registrarRespostas(svc: Supa, agora: number, inicioDoDia: string): Promise<number> {
  const { data, error } = await svc.rpc("prospeccao_em_observacao", {
    p_desde: new Date(agora - OBSERVACAO_DIAS * 86_400_000).toISOString(),
  });
  if (error) throw error;
  const porEmpresa = new Map<string, EnvioObservado[]>();
  for (const o of data ?? []) {
    if (!o.client_id || !o.telefone || !o.enviado_em || (o.status !== "enviado" && o.status !== "robo" && o.status !== "respondeu")) continue;
    const lista = porEmpresa.get(o.client_id) ?? [];
    lista.push({ campanhaId: o.campanha_id, leadId: o.lead_id, telefone: o.telefone, situacao: o.status, enviadoEm: Date.parse(o.enviado_em) });
    porEmpresa.set(o.client_id, lista);
  }

  const itens: { campanha_id: string; lead_id: string; respondeu_em?: string; robo_em?: string; parou_em?: string }[] = [];
  for (const [clientId, envios] of porEmpresa) {
    const porFone = new Map<string, EnvioObservado[]>();
    for (const e of envios) {
      const g = porFone.get(e.telefone);
      if (g) g.push(e);
      else porFone.set(e.telefone, [e]);
    }
    const fones = [...porFone.keys()];
    for (let i = 0; i < fones.length; i += FONES_POR_LEITURA) {
      const lote = fones.slice(i, i + FONES_POR_LEITURA);
      const doLote = lote.flatMap((f) => porFone.get(f) ?? []);
      const desde = Math.min(...doLote.map((e) => e.enviadoEm));
      const [recebidas, turnos] = await Promise.all([mensagensRecebidas(svc, clientId, lote, desde), turnosDoAgente(svc, clientId, lote, desde)]);
      for (const r of respostasDosEnvios(doLote, marcarRoboPelaIa(recebidas, turnos))) {
        itens.push({
          campanha_id: r.campanhaId,
          lead_id: r.leadId,
          ...(r.respondeuEm !== undefined ? { respondeu_em: new Date(r.respondeuEm).toISOString() } : {}),
          ...(r.roboEm !== undefined ? { robo_em: new Date(r.roboEm).toISOString() } : {}),
          ...(r.parouEm !== undefined ? { parou_em: new Date(r.parouEm).toISOString() } : {}),
        });
      }
    }
  }
  if (itens.length === 0) return 0;
  await chamar(
    svc.rpc("prospeccao_registrar_respostas", {
      p_itens: itens,
      p_inicio_do_dia: inicioDoDia,
      p_paradas: PARADAS_PARA_PAUSAR,
      p_motivo: "Mais de 2 pedidos para parar hoje",
    }),
  );
  return itens.length;
}

/**
 * Os turnos reais do agente com esses celulares depois de `desde` (01/12/2026): quando o
 * turno julgou robô (`agent_turns.robo`), a mensagem dele não conta como "respondeu"
 * (`marcarRoboPelaIa`). Poucos por celular: a conversa de um lead de campanha.
 */
export async function turnosDoAgente(svc: Supa, clientId: string, fones: string[], desde: number) {
  // De página em página até o fim (o PostgREST corta qualquer leitura em 1000 linhas: um
  // `.limit(2000)` perdia os turnos MAIS NOVOS, justo os que dizem robô).
  const grafias = fones.flatMap(grafiasDoTelefone);
  const turnos: { telefone: string; em: number; robo: boolean }[] = [];
  let depois: { em: string; id: number } | null = null;
  for (;;) {
    let q = svc
      .from("agent_turns")
      .select("id, phone, created_at, robo")
      .eq("client_id", clientId)
      .gt("created_at", new Date(desde).toISOString())
      .in("phone", grafias)
      .eq("dry_run", false);
    if (depois) q = q.or(`created_at.gt."${depois.em}",and(created_at.eq."${depois.em}",id.gt.${depois.id})`);
    const { data, error } = await q.order("created_at").order("id").limit(MENSAGENS_POR_PAGINA);
    if (error) throw error;
    const pagina = data ?? [];
    for (const t of pagina) turnos.push({ telefone: t.phone, em: Date.parse(t.created_at), robo: t.robo !== null });
    if (pagina.length < MENSAGENS_POR_PAGINA) return turnos;
    const ultimo = pagina[pagina.length - 1];
    depois = { em: ultimo.created_at, id: ultimo.id };
  }
}

/**
 * O texto que diz se a pessoa respondeu ou pediu para parar. Uma mensagem com botões
 * (`other`) é disparo de outra empresa e costuma trazer "digite SAIR" no rodapé: lida como
 * texto, tiraria o lead da campanha sem ninguém ter pedido.
 */
function textoParaJulgar(m: { user_message: string | null; message_type: string | null }): string {
  return m.message_type === "other" && m.user_message ? (ROTULO_SEM_TURNO.other ?? "") : (m.user_message ?? "");
}

/**
 * As mensagens de uma empresa com alguns celulares, depois de `desde`: de página
 * em página na ordem (`created_at`, `id`), a mesma do índice da tabela por
 * empresa, telefone e data, até o fim, para um "SAIR" depois de uma conversa longa
 * com a IA nunca ficar de fora. As RECEBIDAS e, marcadas `nossa`, as respostas da
 * IA ou do time: sem elas a resposta automática (robô de menu) contaria como
 * "respondeu" (`respostasDosEnvios`).
 */
export async function mensagensRecebidas(svc: Supa, clientId: string, fones: string[], desde: number) {
  const recebidas: MensagemRecebida[] = [];
  let cursor: { em: string; id: number } | null = null;
  for (;;) {
    let q = svc
      .from("chat_messages")
      .select("id, phone, user_message, bot_message, created_at, message_type")
      .eq("client_id", clientId)
      // O n8n grava `phone` como JID (`55...@s.whatsapp.net`): só dígitos nunca casava, e
      // nenhuma resposta nem SAIR era registrado (teste de 04/11/2026).
      .in("phone", fones.flatMap(grafiasDoTelefone))
      .gt("created_at", new Date(desde).toISOString());
    // O instante vai entre aspas: tem ":" e "+", que o `or` do PostgREST leria como sintaxe.
    if (cursor) q = q.or(`created_at.gt."${cursor.em}",and(created_at.eq."${cursor.em}",id.gt.${cursor.id})`);
    const { data, error } = await q.order("created_at").order("id").limit(MENSAGENS_POR_PAGINA);
    if (error) throw error;
    for (const m of data ?? []) {
      if (!m.created_at) continue;
      const em = Date.parse(m.created_at);
      // A nossa só serve à janela rápida: o texto não é lido.
      if (m.bot_message?.trim()) recebidas.push({ telefone: m.phone, texto: "", em, nossa: true, partes: partesDaLinha(m.bot_message) });
      else if (m.user_message || m.message_type === "audio")
        recebidas.push({ telefone: m.phone, texto: textoParaJulgar(m), em, audio: m.message_type === "audio" });
    }
    const ultima = data?.[data.length - 1];
    if (!data || data.length < MENSAGENS_POR_PAGINA || !ultima?.created_at) return recebidas;
    cursor = { em: ultima.created_at, id: ultima.id };
  }
}
