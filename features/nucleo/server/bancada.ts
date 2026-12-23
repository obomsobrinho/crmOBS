// The production core over a conversation in memory: the owner's test screen and the prompt rehearsal script.
// The model, the tools, the check and the closing are the ones that attend on WhatsApp; only the database of
// the core is simulated (`simulacao.ts`), so nothing is written, booked or sent.
import { runAgent } from "@/lib/agent";
import { ocupadosDoDia } from "@/lib/agenda-servidor";
import { diaMesHoraSP } from "@/lib/fuso";
import type { NucleoDoTurno } from "@/lib/turno-do-nucleo";
import type { ConversaDeTeste } from "../regras/conversa-de-teste";
import { paraOModelo } from "../regras/entrada";
import { BUSCA_TIMEOUT_MS, criarBuscaDoAgente, criarEmbutir, MODELO_TIMEOUT_MS, type ClienteDeLeitura } from "./conhecimento-do-agente";
import { lerConhecimento } from "./conhecimento";
import { criarDados, type Rpc } from "./dados";
import { criarModeloDoNucleo } from "./modelo-do-nucleo";
import type { Modelo } from "./pensar";
import { agendamentosFuturos, ocupadosDaSimulacao, rpcSimulado, type Mundo } from "./simulacao";

/** A held slot goes back to free once its request closed without the team's answer. */
function soltarSegurados(m: Mundo, alvo: number | null) {
  for (const p of m.pedidos) {
    if (!p.fechado || p.id === alvo || !p.segurado) continue;
    const g = m.agendamentos.find((x) => x.id === p.segurado!.agendamentoId);
    if (g?.status === "segurado") g.status = "cancelado";
  }
}

export function nucleoDaBancada(a: {
  svc: ClienteDeLeitura;
  /** Read-only use: the new reading of the knowledge base. */
  rpc: Rpc;
  apiKey: string;
  clientId: string;
  phone: string;
  conversa: ConversaDeTeste;
  /** The team answered a request: the closed one, or the newest closed when absent. */
  retomada: { pedidoId: number | null } | null;
  /** The message as the person wrote it; null in the retomada. */
  mensagem: string | null;
  modelo?: Modelo;
}): { nucleo: NucleoDoTurno; conversa: () => ConversaDeTeste } {
  const c = structuredClone(a.conversa);
  const mundo: Mundo = { ...c, acoes: [], naoSimulado: [], turnoAtual: "teste", agora: Date.now() };
  if (!a.retomada) mundo.versao++;
  const alvo = a.retomada
    ? (mundo.pedidos.find((p) => p.id === a.retomada!.pedidoId) ?? mundo.pedidos.findLast((p) => p.fechado) ?? null)
    : null;
  soltarSegurados(mundo, alvo?.id ?? null);

  const doModelo: NonNullable<NucleoDoTurno["modelo"]> = async (chamada, contexto) => {
    const agora = contexto.agoraMs;
    mundo.agora = agora;
    const servicos = contexto.agenda?.servicos ?? [];
    // During the team's answer the request is still open, as in production: it closes when the turn is done.
    const abertos = mundo.pedidos.filter((p) => !p.fechado || p.id === alvo?.id).filter((p) => p.resumo.trim() !== "");
    if (alvo) alvo.fechado = false;
    const segurado = alvo?.segurado && mundo.agendamentos.some((g) => g.id === alvo.segurado!.agendamentoId && g.status === "segurado") ? alvo.segurado.inicio : null;
    const resolvidos = mundo.pedidos
      .filter((p) => p.fechado && p.fechadoEm !== null)
      .slice(-2)
      .map((p) => `${diaMesHoraSP(p.fechadoEm!)}: ${p.resumo.trim() || "pedido sem resumo"} (já respondido pelo time)`);

    const rodar = criarModeloDoNucleo({
      d: criarDados(rpcSimulado(mundo, () => servicos)),
      e: { clientId: a.clientId, phone: a.phone },
      modo: "real",
      rodadaId: crypto.randomUUID(),
      versao: mundo.versao,
      temMensagem: a.mensagem !== null,
      ordem: a.retomada ? { handoffId: alvo?.id ?? 0, segurado } : null,
      mensagens: a.mensagem === null ? undefined : [{ texto: a.mensagem, em: agora }],
      aceitos: [],
      aviso: () => null,
      buscar: criarBuscaDoAgente(a),
      async ocupados(dia) {
        const doBanco = await ocupadosDoDia(a.svc, a.clientId, dia);
        return doBanco && [...doBanco, ...ocupadosDaSimulacao(mundo)];
      },
      modelo: a.modelo ?? runAgent,
      agora: () => agora + (Date.now() - comeco),
      colher: () => {},
      contextoMemoria: null,
    });
    const comeco = Date.now();
    const antes = mundo.pedidos.length;
    const r = await rodar(
      { ...chamada, pedidosAbertos: abertos.map((p) => p.resumo.trim()), pedidosResolvidos: resolvidos },
      {
        ...contexto,
        pedidos: abertos.map((p) => ({ id: p.id, summary: p.resumo, motivo: null, avisado_em: null })),
        agenda: contexto.agenda && { ...contexto.agenda, daPessoa: agendamentosFuturos(mundo, agora) },
      },
    );
    return {
      ...r,
      async fechar(saida, barrada) {
        const f = await r.fechar(saida, barrada);
        if (alvo) {
          alvo.fechado = true;
          alvo.fechadoEm ??= agora;
          soltarSegurados(mundo, null);
        }
        return {
          agendou: f.agendou,
          pedidoNaFila: mundo.pedidos.length > antes,
          pedidoAtualizado: mundo.acoes.some((x) => x.tipo === "pedido_atualizado"),
        };
      },
    };
  };

  return {
    nucleo: {
      modeloTimeoutMs: MODELO_TIMEOUT_MS,
      buscaTimeoutMs: BUSCA_TIMEOUT_MS,
      prepararTexto: paraOModelo,
      lerConhecimento: (pergunta, agenteId) =>
        lerConhecimento(a.rpc, criarEmbutir(a.apiKey, BUSCA_TIMEOUT_MS), { clientId: a.clientId, agenteId, pergunta }),
      modelo: doModelo,
    },
    conversa: () => ({
      versao: mundo.versao,
      seq: mundo.seq,
      pedidos: mundo.pedidos,
      agendamentos: mundo.agendamentos,
      proposta: mundo.proposta,
    }),
  };
}
