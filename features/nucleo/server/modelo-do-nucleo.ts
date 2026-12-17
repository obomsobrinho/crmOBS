// What the core hands to `processTurn` in place of the single model call: the tool loop, the tools and the
// writes that follow the final check.
import type { AgentOutput } from "@/lib/agent";
import { applyGuardrail } from "@/lib/guardrail";
import type { ContextoDoModelo, NucleoDoTurno } from "@/lib/turno-do-nucleo";
import { blocoDasMemorias, blocoDasPendencias, blocoDoResumo } from "../regras/contexto-da-memoria";
import { conjuntoDeFontes, valoresDaResposta, type ValorAceito } from "../regras/fontes";
import type { ContextoDaMemoria, Dados, Escopo } from "./dados";
import type { NomeDaFerramenta } from "../regras/ferramentas";
import { agendaDoNucleo, linhaDaSaude, REGRAS_DO_NUCLEO } from "../regras/regras-do-prompt";
import { fraseDaVolta, quandoOTimeVolta } from "../regras/volta-do-time";
import type { MensagemEscrita } from "../regras/horario-pedido";
import { criarExecutar, type AmbienteDasFerramentas } from "./ferramentas";
import { pensar, type Modelo, type Pensado } from "./pensar";
import { prepararReserva } from "./reserva-por-codigo";

export type Colhido = Pick<Pensado, "passos" | "chamadasAoModelo" | "limite" | "feitas"> & {
  valores: ValorAceito[];
  /** Phase 3: what this turn read from summary, pending and memory (spec 15.3, C08). */
  memoriaLida?: { resumoId: number | null; memoriaIds: number[]; pendenciaIds: number[] };
};

type Ambiente = Omit<AmbienteDasFerramentas, "contexto" | "agora" | "voltaDoTime"> & {
  /** Values accepted in earlier replies; the ones a person typed stay valid (O12). */
  aceitos: ValorAceito[];
  modelo: Modelo;
  agora: () => number;
  colher: (c: Colhido) => void;
  /**
   * Phase 3: the memory context pre-read by deps (it also decides the history
   * window before processTurn reads). Absent, the model reads it here, once.
   */
  contextoMemoria?: ContextoDaMemoria | null;
  /** C06: the customer messages of the round as written (text and written time), for the named-time rule. */
  mensagens?: MensagemEscrita[];
};

/**
 * TD10: one read per turn. The customer message is embedded only when the
 * contact has more than 8 active memories; any failure falls back to no
 * embedding, and the SQL then gives the 8 newest.
 */
export async function lerContextoDaMemoria(
  d: Dados,
  e: Escopo,
  mensagem: string | null,
  embedTexto?: (texto: string) => Promise<string | null>,
): Promise<ContextoDaMemoria | null> {
  try {
    let embedding: string | null = null;
    if (mensagem && embedTexto && (await d.contarMemorias(e)) > 8) {
      embedding = await embedTexto(mensagem).catch(() => null);
    }
    return await d.contextoDaMemoria(e, embedding);
  } catch {
    return null;
  }
}

const nomesDoTurno = (c: ContextoDoModelo, comOrdem: boolean, temAntigas = false): NomeDaFerramenta[] => [
  "buscar_conhecimento",
  // TD12: offered only when the contact has messages older than the window or a summary.
  ...(temAntigas ? (["buscar_conversa_antiga"] as const) : []),
  ...(c.agenda ? (["ver_horarios", "marcar"] as const) : []),
  ...(c.agenda?.daPessoa.length ? (["remarcar", "cancelar", "confirmar_presenca"] as const) : []),
  "chamar_pessoa",
  ...(c.midias.length ? (["enviar_midia"] as const) : []),
  ...(comOrdem ? (["responder_horario_segurado"] as const) : []),
];

export function criarModeloDoNucleo(a: Ambiente): NonNullable<NucleoDoTurno["modelo"]> {
  return async (chamada, contexto) => {
    const agora = a.agora();
    const hours = chamada.hours ?? null;
    // Phase 3 (TD10, TD13): summary, pending and memories as fenced data blocks.
    // Never guardrail sources (TD14): they stay out of `conferir` below.
    const ctxMemoria =
      a.contextoMemoria !== undefined
        ? a.contextoMemoria
        : await lerContextoDaMemoria(a.d, a.e, chamada.message, a.embedTexto);
    const blocoResumo = ctxMemoria ? blocoDoResumo(ctxMemoria.resumo?.texto ?? null) : null;
    const blocoPendencias = ctxMemoria ? blocoDasPendencias(ctxMemoria.pendencias, agora) : null;
    const blocoMemorias = ctxMemoria ? blocoDasMemorias(ctxMemoria.memorias, agora) : null;
    const temAntigas = !!(ctxMemoria?.tem_antigas || ctxMemoria?.resumo);
    const executar = criarExecutar({
      ...a,
      contexto,
      agora,
      voltaDoTime: quandoOTimeVolta(hours, agora),
      ...(temAntigas
        ? { buscaAntiga: { antesDe: ctxMemoria?.janela_inicio_id ?? null, numeroDeAvisos: a.buscaAntiga?.numeroDeAvisos ?? null } }
        : {}),
    });
    const conhecimento = chamada.knowledge ?? [];
    const digitados = a.aceitos.filter((v) => v.origem === "pessoa").map((v) => v.valor);
    const temAgendamento = !!contexto.agenda?.daPessoa.length;
    const conferir = (saida: AgentOutput, fontes: string[], feitas: string[]) => {
      const r = applyGuardrail(saida, {
        persona: chamada.persona,
        knowledge: [...conhecimento, ...digitados, ...fontes],
        instruction: chamada.operatorInstruction,
        nucleo: { feitas, temAgendamento },
      });
      return r.guardrail.blocked ? (r.guardrail.reason ?? "a resposta não passou na checagem") : null;
    };

    const volta = fraseDaVolta(hours, agora);
    // C06: a named day and time is booked by code; a day alone gets the periods that are free.
    const preparo = await prepararReserva({
      mensagens: a.mensagens,
      agora,
      contexto,
      temMensagem: a.temMensagem,
      ordem: a.ordem,
      ocupados: a.ocupados,
    });
    const rodada = await pensar({
      preparo,
      chamada: {
        ...chamada,
        agenda: contexto.agenda
          ? agendaDoNucleo({ ...contexto.agenda, agora })
          : null,
        resumo: blocoResumo,
        pendencias: blocoPendencias,
        memorias: blocoMemorias,
      },
      regras: ctxMemoria?.guarda_saude ? REGRAS_DO_NUCLEO : [REGRAS_DO_NUCLEO, linhaDaSaude(false)].join("\n"),
      nomes: nomesDoTurno(contexto, !!a.ordem?.segurado, temAntigas),
      executar,
      conferir,
      voltaDoTime: volta,
      modelo: a.modelo,
      agora: a.agora,
    });
    const fontes = [...digitados, ...rodada.fontes];

    return {
      ...rodada,
      fontes,
      acoes: { feitas: rodada.feitas, temAgendamento },
      async fechar(saida, barrada) {
        const chamou = rodada.passos.some((p) => p.tipo === "ferramenta" && p.dados.nome === "chamar_pessoa");
        let pedidoNaFila = rodada.feitas.includes("chamar_pessoa");
        // A refused reply or a `pausar` without the tool still opens the request (spec 12.2).
        if (!chamou && (barrada || saida.action === "pausar")) {
          const resumo = saida.summary.trim() || "A IA precisa de ajuda nesta conversa.";
          const r = await executar("chamar_pessoa", { resumo, cliente_pediu: false, horario: null });
          // C02: the loop never saw this call, so the return sentence goes out here, once, on a new request.
          if (r.avisaVolta && volta && !saida.messages.some((m) => m.includes(volta))) {
            saida.messages = [...saida.messages, volta];
          }
          pedidoNaFila = r.estado === "feita" || r.estado === "faria";
          rodada.passos.push({ tipo: "ferramenta", dados: { nome: "chamar_pessoa", estado: r.estado, pelaChecagem: barrada } });
        }
        const conjunto = conjuntoDeFontes({
          versaoDaBase: "",
          prompt: chamada.persona,
          conhecimento: conhecimento.map((texto) => ({ fonte: "base", texto })),
          sistema: rodada.fontes.map((texto) => ({ fonte: "ferramenta", texto })),
          ordensAbertas: [],
          aceitos: a.aceitos,
        });
        a.colher({
          passos: rodada.passos,
          chamadasAoModelo: rodada.chamadasAoModelo,
          limite: rodada.limite,
          feitas: rodada.feitas,
          valores: valoresDaResposta(saida.messages, conjunto, ""),
          memoriaLida: ctxMemoria
            ? {
                resumoId: ctxMemoria.resumo?.id ?? null,
                memoriaIds: ctxMemoria.memorias.map((m) => m.id),
                pendenciaIds: ctxMemoria.pendencias.map((p) => p.id),
              }
            : undefined,
        });
        return { agendou: rodada.feitas.includes("marcar") || rodada.feitas.includes("remarcar"), pedidoNaFila };
      },
    };
  };
}
