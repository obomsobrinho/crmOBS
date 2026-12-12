// The worker (spec 4.1, 6, 10.2): claim a conversation, run one round, close it in one SQL call.
import { telefoneImpossivel, textoDoAviso } from "@/lib/avisos";
import { custoEstimadoUsd } from "@/lib/custo-ia";
import { paraOModelo, textoDeMidiaNaoAberta } from "../regras/entrada";
import { aposFalha, cabeNaChamada, ORCAMENTO_DA_CHAMADA_MS, TETO_DA_ETAPA_MS, type ClasseDeFalha } from "../regras/falhas";
import { juntarLote } from "../regras/lote";
import { pessoaAtende } from "../regras/pode-falar";
import { PEDE_DE_NOVO, PEDE_PARA_ESCREVER, textoDaConversaMarcada, textoDaMidiaLida, textoDaMidiaSemLeitura } from "../regras/textos";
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
  let semMidiaSemTexto = 0;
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
    } else if (modo === "real" && ev.dados.lida !== true && (tipo === "video" || tipo === "document")) {
      texto = textoDeMidiaNaoAberta(tipo, String(ev.dados.legenda ?? ""), ev.dados.arquivo as string | undefined);
      await d.gravarLeitura(e, ev.id, texto, false);
    }
    if (naoObtida && !String(ev.dados.legenda ?? "").trim()) semMidiaSemTexto++;
    const citacao = ev.dados.citacao as string | undefined;
    textos.push(citacao ? `[citando: "${citacao}"] ${texto}` : texto);
  }

  // D36: nothing but media that could not be obtained gets a fixed reply, with no model.
  if (modo === "real" && !ordem && mensagens.length > 0 && semMidiaSemTexto === mensagens.length) {
    const fixa = rodada.midia_anterior_falhou ? PEDE_PARA_ESCREVER : PEDE_DE_NOVO;
    await d.passo(exec, "saida", { fixa: true });
    const r = await fechar([{ tipo: "texto", conteudo: fixa }]);
    return void (await d.encerrarExecucao(exec, { resultado: r === "fechada" ? "enviou" : "descartada", motivo: "mídia não obtida" }));
  }

  const lote = juntarLote(textos);
  if (!ordem && lote === "") return quieta("nada a responder");
  if (!(await comecar("cerebro"))) return;

  const historicoAte = modo === "observa" ? Math.max(0, ...mensagens.map((x) => x.chat_message_id ?? 0)) || null : null;
  await d.passo(exec, "contexto", { eventos: ids, mensagens: mensagens.map((x) => x.chat_message_id), historicoAte });
  const t0 = p.agora();
  const resp = await p.cerebro({
    ...e,
    modo,
    mensagem: lote,
    retomada: instrucao,
    historicoAte,
    rodadaId: pega.rodada_id,
    versao: pega.versao,
    temMensagem: mensagens.length > 0,
    ordem: ordem ? { handoffId: Number(ordem.dados.handoff_id) } : null,
    nome: rodada.nome,
    avisos: empresa.avisos,
  });
  // One row per tool and check of the loop (T2-09).
  for (const passo of resp.ferramentas?.passos ?? []) await d.passo(exec, passo.tipo, passo.dados);
  await d.passo(
    exec,
    "modelo",
    {
      action: resp.action,
      modelo: resp.modelo,
      respostas: resp.mensagens.map(paraOModelo),
      ...(resp.ferramentas
        ? { chamadas: resp.ferramentas.chamadasAoModelo, limite: resp.ferramentas.limite }
        : {}),
    },
    p.agora() - t0,
  );
  if (resp.recusadaPelaChecagem) await d.passo(exec, "conferencia", { recusada: true });

  const medida = {
    tokens: resp.tokens,
    custo: custoEstimadoUsd(
      { entrada: resp.tokens.entrada ?? 0, cache: resp.tokens.cache ?? 0, saida: resp.tokens.saida ?? 0 },
      resp.modelo,
    ),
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
  const pedidos = (await d.lerRodada(e, pega.rodada_id)).acoes.flatMap((a) =>
    a.tipo === "abrir_pedido" && a.resultado?.aviso ? [{ aviso: a.resultado.aviso, handoffId: a.resultado.handoffId }] : [],
  );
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
  if (r === "fechada" && paraOCliente) {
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

export type OpcoesDaRodada = {
  orcamentoMs?: number;
  /** Fast path: wait for this conversation's grouping time when it fits (4.1). */
  esperar?: { clientId: string; phone: string };
};

/** Claims and runs conversations, several at once, until there is nothing left or no time. */
export async function rodarConversas(p: Portas, o: OpcoesDaRodada = {}): Promise<number> {
  const d = criarDados(p.rpc);
  const orcamento = o.orcamentoMs ?? ORCAMENTO_DA_CHAMADA_MS;
  const inicio = p.agora();
  const vivas = new Set<Promise<void>>();
  let feitas = 0;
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
    if (vivas.size === 0) return feitas;
    await Promise.race(vivas);
  }
}
