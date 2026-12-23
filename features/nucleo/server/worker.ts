// The worker (spec 4.1, 6, 10.2): claim a conversation, run one round, close it in one SQL call.
import { quandoFalado, textoDoAvisoDaAgenda } from "@/lib/agenda";
import { JANELA_DA_CONVERSA_RECENTE_MS, PEDIDO_VENCEU_PASSA_NO_GATE, TETO_DIARIO_DE_PUXADAS } from "../regras/constantes";
import { listaDoDia, textoDaListaDoDia } from "../regras/lista-do-dia";
import { efeitoDaOrdem } from "../regras/ordem-do-time";
import { podePuxar } from "../regras/pode-puxar";
import { abertoAgora, proximaAbertura } from "../regras/volta-do-time";
import { telefoneImpossivel, textoDoAviso } from "@/lib/avisos";
import { custoEstimadoUsd } from "@/lib/custo-ia";
import { paraOModelo, textoDeMidiaNaoAberta } from "../regras/entrada";
import { aposFalha, cabeNaChamada, ORCAMENTO_DA_CHAMADA_MS, TETO_DA_ETAPA_MS, type ClasseDeFalha } from "../regras/falhas";
import { marcaDaHoraEscrita } from "../regras/hora-escrita";
import { juntarLote } from "../regras/lote";
import { pessoaAtende } from "../regras/pode-falar";
import {
  NAO_ENTENDI_O_AUDIO,
  textoDaConversaMarcada,
  textoDaMidiaLida,
  textoDaMidiaQueFalhou,
  textoDaMidiaSemLeitura,
} from "../regras/textos";
import { criarDados, type Dados, type Escopo, type NovaParte, type Pega, type Rodada } from "./dados";
import type { Portas } from "./portas";

const VIAS = 20;
const FALHA_PARA_O_TIME = "A IA não conseguiu responder esta conversa.";

/** Outside failures wait and retry; ours give up after 4 attempts (spec 6.5). */
export function classeDaFalha(e: unknown): ClasseDeFalha {
  const erro = e as { name?: string; status?: number };
  if (["AgentError", "TimeoutError", "AbortError", "ErroDeDados"].includes(erro?.name ?? "")) return "fora";
  if ((erro?.status ?? 0) >= 500) return "fora";
  if (e instanceof TypeError && /fetch|network|socket/i.test(e.message)) return "fora";
  return "nossa";
}

export const SEM_FALA = /^\s*\[?\(?(silence|silêncio|silencio)\)?\]?[\s.]*$/i;

export async function processarConversa(p: Portas, pega: Pega, inicioMs: number, orcamentoMs: number): Promise<void> {
  const d = criarDados(p.rpc);
  const e: Escopo = { clientId: pega.client_id, phone: pega.phone };
  const rodada = await d.lerRodada(e, pega.rodada_id);
  if (rodada.eventos.length === 0) return void (await d.soltar(e, pega.trava_token));
  const exec = await d.iniciarExecucao(e, pega.rodada_id, p.motor, rodada.eventos[0].modo);
  try {
    await umaRodada(p, d, e, pega, rodada, exec, inicioMs, orcamentoMs);
  } catch (erro) {
    await tratarFalha(p, d, e, pega, rodada, exec, erro);
  }
}

async function umaRodada(
  p: Portas,
  d: Dados,
  e: Escopo,
  pega: Pega,
  rodada: Rodada,
  exec: string,
  inicioMs: number,
  orcamentoMs: number,
): Promise<void> {
  const modo = rodada.eventos[0].modo;
  const ids = rodada.eventos.map((x) => x.id);
  const ordem = modo === "real" ? rodada.eventos.find((x) => x.tipo === "orientacao") : undefined;
  const pedido = ordem ? Number(ordem.dados.handoff_id) : null;
  const instrucao = ordem ? String(ordem.dados.instrucao ?? "") : null;
  const mensagens = rodada.eventos.filter((x) => x.tipo === "mensagem");

  const fechar = (partes: NovaParte[], agenteExtra = false) =>
    d.fecharRodada(e, { token: pega.trava_token, versao: pega.versao, eventos: ids, execucaoId: exec, partes, agenteExtra });
  const quieta = async (motivo: string) => {
    const r = await fechar([]);
    await d.encerrarExecucao(exec, { resultado: r === "fechada" ? "quieta" : "descartada", motivo });
    if (pedido !== null && r === "fechada") {
      await d.orientacaoFim(e, pedido, motivo === "pessoa_atendendo" ? "uma pessoa assumiu a conversa" : motivo);
    }
  };
  /** false = the stage does not fit or the lease is gone: nothing else is written. */
  const comecar = async (etapa: keyof typeof TETO_DA_ETAPA_MS) => {
    if (!cabeNaChamada(etapa, p.agora() - inicioMs, orcamentoMs)) {
      await d.soltar(e, pega.trava_token);
      await d.encerrarExecucao(exec, { resultado: "descartada", motivo: `etapa ${etapa} não coube; continua na próxima chamada` });
      return false;
    }
    if (await d.renovar(e, pega.trava_token)) return true;
    await d.encerrarExecucao(exec, { resultado: "descartada", motivo: "trava perdida" });
    return false;
  };

  if (pessoaAtende(rodada.atendimento_ia)) return quieta("pessoa_atendendo");

  const empresa = await d.empresa({ clientId: e.clientId });
  if (!empresa) return quieta("empresa não encontrada");

  // Media to text (7.3). `observa` uses the text n8n already stored (18).
  const textos: string[] = [];
  const brutas: { texto: string; em: number | null }[] = [];
  const escritas: (string | null)[] = [];
  let semMidiaSemTexto = 0;
  let audioSemFala = 0;

  // What the clock put in the queue: the AI coming back (D5) and a held slot that expired (D11).
  const volta = modo === "real" ? rodada.eventos.find((x) => x.tipo === "volta_da_ia") : undefined;
  const venceu = modo === "real" ? rodada.eventos.find((x) => x.tipo === "pedido_venceu") : undefined;
  // A message the AI starts waits for business hours (D9, 12.5; W1: the expired slot passes no other gate).
  if ((volta || venceu) && mensagens.length === 0 && !ordem) {
    const dados = await d.listaDoDia(e.clientId);
    const hours = dados && dados.hoursConfirmed !== false ? dados.hours : null;
    const agora = p.agora();
    if (volta || PEDIDO_VENCEU_PASSA_NO_GATE) {
      const porta = podePuxar({
        agora,
        hours,
        ultimaDoClienteEm: null,
        ultimaPuxadaEm: null,
        parouDePuxar: false,
        canalConectado: !!empresa.instancia,
        // A paused conversation already stopped above; the switch is checked when the round closes.
        fala: {},
        janelaRecenteMs: JANELA_DA_CONVERSA_RECENTE_MS,
        tetoDiario: TETO_DIARIO_DE_PUXADAS,
        puxadasHoje: 0,
      });
      if (!porta.pode && porta.motivo !== "fora_do_horario") {
        await d.passo(exec, "conferencia", { recusada: true, motivo: porta.motivo });
        return quieta(`não puxou: ${porta.motivo}`);
      }
    }
    if (!hours) return quieta("sem horário de atendimento");
    if (!abertoAgora(hours, agora)) {
      const ate = proximaAbertura(hours, agora);
      if (ate === null) return quieta("sem horário de atendimento");
      await d.adiar(e, pega.trava_token, ids, ate);
      return void (await d.encerrarExecucao(exec, { resultado: "descartada", motivo: "fora do horário; espera abrir" }));
    }
  }
  const avisoDoVencido = venceu
    ? `O time não respondeu a tempo e o horário reservado de ${String(venceu.dados.servico)}, ${quandoFalado(Date.parse(String(venceu.dados.inicio)), p.agora())}, foi liberado. Avise a pessoa com gentileza e ofereça outro horário.`
    : null;
  for (const ev of mensagens) {
    const tipo = ev.tipo_da_mensagem ?? "text";
    let texto = ev.texto ?? "";
    let naoObtida = ev.dados.sem_midia === true;
    if (modo === "real" && ev.dados.lida !== true && (tipo === "audio" || tipo === "image")) {
      if (!(await comecar("midia"))) return;
      const legenda = String(ev.dados.legenda ?? "");
      const lida = await p.lerMidia({ ...e, instancia: empresa.instancia, evento: ev });
      naoObtida = lida.estado === "nao_obtida";
      texto = lida.estado === "lida" ? textoDaMidiaLida(tipo, legenda, lida.texto) : textoDaMidiaSemLeitura(tipo, legenda, lida.estado);
      await d.gravarLeitura(e, ev.id, texto, naoObtida);
      // O5: nothing heard (empty transcription, or the model's marker for silence).
      if (tipo === "audio" && !legenda.trim() && (lida.estado === "ilegivel" || (lida.estado === "lida" && SEM_FALA.test(lida.texto)))) {
        audioSemFala++;
      }
    } else if (modo === "real" && ev.dados.lida !== true && (tipo === "video" || tipo === "document")) {
      texto = textoDeMidiaNaoAberta(tipo, String(ev.dados.legenda ?? ""), ev.dados.arquivo as string | undefined);
      await d.gravarLeitura(e, ev.id, texto, false);
    }
    if (naoObtida && !String(ev.dados.legenda ?? "").trim()) semMidiaSemTexto++;
    const escritaBruta = ev.dados.escrita_em;
    const escritaMs = typeof escritaBruta === "string" ? Date.parse(escritaBruta) : Number.NaN;
    const escritaValida = Number.isFinite(escritaMs) ? escritaMs : null;
    escritas.push(escritaValida === null ? null : new Date(escritaValida).toISOString());
    brutas.push({ texto, em: escritaValida });
    const marca = marcaDaHoraEscrita(escritaValida, p.agora());
    const citacao = ev.dados.citacao as string | undefined;
    textos.push(`${marca}${citacao ? `[citando: "${citacao}"] ${texto}` : texto}`);
  }

  // O4, O5: nothing but media that could not be obtained or heard gets a fixed reply, with no model.
  const soSemMidia = semMidiaSemTexto === mensagens.length;
  if (modo === "real" && !ordem && mensagens.length > 0 && (soSemMidia || audioSemFala === mensagens.length)) {
    // Several media in one round are one failure.
    const vez = soSemMidia ? (await d.falhasDeMidia(e, pega.rodada_id)) + 1 : 0;
    const fixa = soSemMidia
      ? textoDaMidiaQueFalhou(vez, mensagens[mensagens.length - 1].tipo_da_mensagem ?? "text")
      : NAO_ENTENDI_O_AUDIO;
    await d.passo(exec, "saida", { fixa: true });
    const r = await fechar([{ tipo: "texto", conteudo: fixa }]);
    if (r === "fechada" && vez === 2) await chamarPorFalha(p, d, e, FALHA_PARA_O_TIME, rodada.nome, "");
    return void (await d.encerrarExecucao(exec, {
      resultado: r === "fechada" ? "enviou" : "descartada",
      motivo: soSemMidia ? "mídia não obtida" : "áudio sem fala",
    }));
  }

  if (volta) textos.push(String(volta.dados.texto ?? ""));

  const lote = juntarLote(textos);
  if (!ordem && !venceu && lote === "") return quieta("nada a responder");
  if (!(await comecar("cerebro"))) return;

  const historicoAte = modo === "observa" ? Math.max(0, ...mensagens.map((x) => x.chat_message_id ?? 0)) || null : null;
  await d.passo(exec, "contexto", {
    eventos: ids,
    mensagens: mensagens.map((x) => x.chat_message_id),
    escritas,
    historicoAte,
  });
  const t0 = p.agora();
  const segurado = pedido !== null ? await d.horarioSegurado(e, pedido) : null;
  const resp = await p.cerebro({
    ...e,
    modo,
    // With a new message of the customer the expired slot is a note beside it; alone, it is a team-style turn.
    mensagem: avisoDoVencido && lote ? `${lote}\n[Aviso do sistema: ${avisoDoVencido}]` : lote,
    mensagens: brutas,
    retomada: instrucao ?? (lote ? null : avisoDoVencido),
    historicoAte,
    rodadaId: pega.rodada_id,
    versao: pega.versao,
    temMensagem: mensagens.length > 0 || !!volta,
    ordem: pedido !== null ? { handoffId: pedido, segurado: segurado ? new Date(segurado).getTime() : null } : null,
    nome: rodada.nome,
    avisos: empresa.avisos,
  });
  // Phase 3 (C08, 15.3): what the turn read from summary, pending and memory.
  // The cerebro reads them, so this lands in a second contexto step after the call.
  if (resp.memoriaLida) {
    await d.passo(exec, "contexto", {
      resumoId: resp.memoriaLida.resumoId,
      memoriaIds: resp.memoriaLida.memoriaIds,
      pendenciaIds: resp.memoriaLida.pendenciaIds,
    }).catch(() => undefined);
  }
  const custo = custoEstimadoUsd(
    { entrada: resp.tokens.entrada ?? 0, cache: resp.tokens.cache ?? 0, saida: resp.tokens.saida ?? 0 },
    resp.modelo,
  );
  // One row per tool and check of the loop (T2-09). The model row also carries this round's counters,
  // so the steps of every round sum to the execution totals.
  for (const passo of resp.ferramentas?.passos ?? []) await d.passo(exec, passo.tipo, passo.dados);
  await d.passo(
    exec,
    "modelo",
    {
      action: resp.action,
      modelo: resp.modelo,
      respostas: resp.mensagens.map(paraOModelo),
      tokens: resp.tokens,
      custoUsd: custo,
      ...(resp.ferramentas
        ? { chamadas: resp.ferramentas.chamadasAoModelo, limite: resp.ferramentas.limite }
        : {}),
    },
    p.agora() - t0,
  );
  if (resp.recusadaPelaChecagem) await d.passo(exec, "conferencia", { recusada: true });

  const medida = {
    tokens: resp.tokens,
    custo,
    agenteId: resp.agenteId,
    // F14: the full copy only for what the check refused (failures save theirs in tratarFalha).
    copia: resp.recusadaPelaChecagem ? { mensagem: paraOModelo(lote) } : null,
  };

  if (modo === "observa") {
    await d.passo(exec, "saida", { enviaria: resp.mensagens.length, faria: resp.faria });
    await fechar([]);
    return void (await d.encerrarExecucao(exec, { resultado: "quieta", motivo: resp.motivoDoSilencio ?? "observa", ...medida }));
  }

  const partes: NovaParte[] = resp.mensagens.map((m) => ({ tipo: "texto", conteudo: m, sem_digitar: !!ordem }));
  if (resp.midia && partes.length > 0) partes.push({ tipo: "midia", conteudo: resp.midia.legenda, midia: resp.midia });

  if (resp.ferramentas && partes[0]?.tipo === "texto") partes[0].valores = resp.ferramentas.valores;

  // "Conversa marcada" (Q7): kept as an action of the round, so a restart does not lose the notice.
  const avisos = rodada.acoes.flatMap((a) => (a.tipo === "marcar" && a.resultado?.aviso ? [a.resultado.aviso] : []));
  // The requests the tools opened in this round, read again because they were written after the first read.
  const daRodada = (await d.lerRodada(e, pega.rodada_id)).acoes;
  const pedidos = daRodada.flatMap((a) =>
    a.tipo === "abrir_pedido" && a.resultado?.aviso ? [{ aviso: a.resultado.aviso, handoffId: a.resultado.handoffId }] : [],
  );
  // A cancel made by the AI is told to the team, as today's engine does (owner, 2026-12-22).
  if (!telefoneImpossivel(e.phone) && empresa.avisos) {
    for (const a of daRodada) {
      if (a.tipo !== "cancelar" || !a.resultado?.inicio) continue;
      avisos.push(
        textoDoAvisoDaAgenda({
          nome: rodada.nome ?? "",
          servico: a.resultado.servico ?? "um horário",
          antes: Date.parse(a.resultado.inicio),
          agora: p.agora(),
          comNota: true,
        }),
      );
    }
  }
  if (resp.action === "agendar" && !telefoneImpossivel(e.phone) && empresa.avisos) {
    const aviso = textoDaConversaMarcada({
      nome: rodada.nome,
      phone: e.phone,
      quando: resp.preferenciaHorario,
      assunto: resp.resumo,
      abrir: p.dominio ? `https://${p.dominio}/inbox/${encodeURIComponent(e.phone)}` : null,
    });
    await d.registrarAcao(e, pega.rodada_id, `marcar:${pega.rodada_id}:${resp.preferenciaHorario}`, "marcar", { aviso });
    if (!avisos.includes(aviso)) avisos.push(aviso);
  }
  partes.push(...avisos.map((conteudo): NovaParte => ({ tipo: "texto", conteudo, destino: "aviso" })));
  partes.push(...pedidos.map((x): NovaParte => ({ tipo: "texto", conteudo: x.aviso, destino: "aviso", handoff_id: x.handoffId })));

  const r = await fechar(partes, resp.agenteId !== null);
  // D10, T2-47: written once the round closed; the person's next message clears it (database trigger).
  if (r === "fechada" && resp.parouDePuxar) await d.parouDePuxar(e);
  const paraOCliente = resp.mensagens.length > 0;
  const resultado =
    r !== "fechada" ? "descartada" : !paraOCliente ? "quieta" : resp.action === "pausar" ? "pediu_pessoa" : "enviou";
  const motivos = {
    repensar: "chegou mensagem nova",
    pessoa: "uma pessoa assumiu",
    desligada: "agente desativado",
    perdeu_trava: "trava perdida",
    fechada: resp.motivoDoSilencio,
  };
  await d.encerrarExecucao(exec, { resultado, motivo: motivos[r], ...medida });

  // The request closes only after the order was carried out (Q3).
  if (pedido === null || r === "repensar" || r === "perdeu_trava") return;
  // T2-38: with a held slot the request closes only when the team's decision was carried out.
  const respondido = !!resp.ferramentas?.passos.some(
    (x) => x.dados.nome === "responder_horario_segurado" && x.dados.estado === "feita",
  );
  const efeito = efeitoDaOrdem({ temHorarioSegurado: !!segurado, decisao: respondido ? "pode" : null, respondeu: paraOCliente });
  if (r === "fechada" && efeito !== "manter_aberto") {
    await p.fecharPedido(e, pedido, instrucao ?? "", (ordem!.dados.user_id as string | null) ?? null);
    await d.orientacaoFim(e, pedido, null);
  } else {
    await d.orientacaoFim(e, pedido, motivos[r] ?? "a IA não respondeu");
  }
}

async function tratarFalha(p: Portas, d: Dados, e: Escopo, pega: Pega, rodada: Rodada, exec: string, erro: unknown) {
  const classe = classeDaFalha(erro);
  const eventos = rodada.eventos;
  const ordem = eventos.find((x) => x.tipo === "orientacao");
  const inicios = eventos.flatMap((x) => (x.primeira_falha_em ? [new Date(x.primeira_falha_em).getTime()] : []));
  const r = aposFalha({
    classe,
    falhas: Math.max(...eventos.map((x) => x.tentativas)) + 1,
    ordemDoTime: !!ordem,
    desdeAPrimeiraMs: inicios.length ? p.agora() - Math.min(...inicios) : 0,
  });
  const mensagem = erro instanceof Error ? erro.message : String(erro);
  const ultima = [...eventos].reverse().find((x) => x.texto)?.texto ?? "";
  await d.registrarFalha(e, pega.trava_token, eventos.map((x) => x.id), r.esperaMs, `${classe}: ${mensagem}`, r.acao === "desistir");
  await d.encerrarExecucao(exec, { resultado: "falhou", motivo: `${classe}: ${mensagem}`, copia: { mensagem: paraOModelo(ultima) } });
  if (eventos[0].modo !== "real") return;
  if (ordem) {
    // The request is already open: it stays open, with the reason.
    if (r.abrirPedido || r.acao === "desistir") {
      await d.orientacaoFim(e, Number(ordem.dados.handoff_id), "a IA não conseguiu executar a orientação");
    }
    return;
  }
  if (r.abrirPedido) await chamarPorFalha(p, d, e, FALHA_PARA_O_TIME, rodada.nome, ultima);
}

/** A help request born of a failure (F5, D23, D25), with today's notice. */
export async function chamarPorFalha(p: Portas, d: Dados, e: Escopo, resumo: string, nome: string | null, ultima: string) {
  const texto = ultima.trim() ? `${resumo} Última mensagem: "${ultima.trim().slice(0, 200)}"` : resumo;
  const id = await d.abrirPedidoDeFalha(e, texto);
  if (id === null || telefoneImpossivel(e.phone)) return;
  const aviso = textoDoAviso({
    nome,
    phone: e.phone,
    resumo: texto,
    abrir: p.dominio ? `https://${p.dominio}/pedidos?abrir=${id}` : null,
  });
  if (await p.avisar(e, aviso)) await d.pedidoAvisado(e, id);
}

/** The clock (T2-34): due timers become events, and each company's daily list goes to the outbox (D3). */
export async function relogios(p: Portas, d: Dados) {
  await d.relogio();
  for (const clientId of await d.listasDevidas()) {
    const x = await d.listaDoDia(clientId);
    const agora = p.agora();
    const lista = x && listaDoDia({ pedidos: x.pedidos, hours: x.hoursConfirmed === false ? null : x.hours, agora, jaEnviada: false });
    if (lista) await d.registrarLista(clientId, lista.dia, textoDaListaDoDia(lista.pedidos, agora, p.dominio), p.motor);
  }
}

export type OpcoesDaRodada = {
  orcamentoMs?: number;
  /** Fast path: wait for this conversation's grouping time when it fits (4.1). */
  esperar?: { clientId: string; phone: string };
};

/**
 * Phase 3 (T3-12, TD3): due consolidations run last, at most 3 per call, only in
 * observa/real. The due rule itself is SQL (nucleo_consolidacoes_devidas); this
 * loop mirrors nucleo_tem_trabalho's consolidation arm, which wakes the cron.
 */
export async function rodarConsolidacoes(p: Portas, d: Dados, limite = 3): Promise<number> {
  const devidas = await d.consolidacoesDevidas(limite);
  let feitas = 0;
  for (const devida of devidas) {
    const empresa = await d.empresa({ clientId: devida.client_id });
    if (!empresa || (empresa.modo !== "observa" && empresa.modo !== "real")) continue;
    await p.consolidar({ clientId: devida.client_id, phone: devida.phone, modo: empresa.modo }).catch((erro) =>
      console.error("nucleo: consolidação:", erro instanceof Error ? erro.message : erro),
    );
    feitas++;
  }
  return feitas;
}

/** Claims and runs conversations, several at once, until there is nothing left or no time. */
export async function rodarConversas(p: Portas, o: OpcoesDaRodada = {}): Promise<number> {
  const d = criarDados(p.rpc);
  const orcamento = o.orcamentoMs ?? ORCAMENTO_DA_CHAMADA_MS;
  const inicio = p.agora();
  const vivas = new Set<Promise<void>>();
  let feitas = 0;
  await relogios(p, d).catch((erro) => console.error("nucleo: relógios:", erro instanceof Error ? erro.message : erro));
  for (;;) {
    const sobra = orcamento - (p.agora() - inicio);
    const pega = sobra >= TETO_DA_ETAPA_MS.cerebro && vivas.size < VIAS ? await d.pegarConversa() : null;
    if (pega) {
      feitas++;
      const uma: Promise<void> = processarConversa(p, pega, inicio, orcamento)
        // A failure writing the failure itself: the lease expires and the next call takes it again.
        .catch((erro) => console.error("nucleo: conversa sem fechar:", erro instanceof Error ? erro.message : erro))
        .finally(() => void vivas.delete(uma));
      vivas.add(uma);
      continue;
    }
    if (o.esperar) {
      const em = await d.proximaEm(o.esperar);
      const falta = em === null ? 0 : em - p.agora();
      if (falta > 0 && falta + TETO_DA_ETAPA_MS.cerebro < sobra) {
        await p.dormir(Math.min(falta + 50, 2_000));
        continue;
      }
    }
    if (vivas.size === 0) {
      // TD3: consolidations are the lowest priority: no conversation due above,
      // at least 30 s of the call left, at most 3.
      if (!o.esperar && orcamento - (p.agora() - inicio) >= 30_000) {
        await rodarConsolidacoes(p, d).catch((erro) =>
          console.error("nucleo: consolidações:", erro instanceof Error ? erro.message : erro),
        );
      }
      return feitas;
    }
    await Promise.race(vivas);
  }
}
