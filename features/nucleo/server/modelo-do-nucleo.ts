// What the core hands to `processTurn` in place of the single model call: the tool loop, the tools and the
// writes that follow the final check.
import type { AgentOutput } from "@/lib/agent";
import { applyGuardrail } from "@/lib/guardrail";
import type { ContextoDoModelo, NucleoDoTurno } from "@/lib/turno-do-nucleo";
import { conjuntoDeFontes, valoresDaResposta, type ValorAceito } from "../regras/fontes";
import type { NomeDaFerramenta } from "../regras/ferramentas";
import { agendaDoNucleo, REGRAS_DO_NUCLEO } from "../regras/regras-do-prompt";
import { fraseDaVolta, quandoOTimeVolta } from "../regras/volta-do-time";
import { criarExecutar, type AmbienteDasFerramentas } from "./ferramentas";
import { pensar, type Modelo, type Pensado } from "./pensar";

export type Colhido = Pick<Pensado, "passos" | "chamadasAoModelo" | "limite" | "feitas"> & { valores: ValorAceito[] };

type Ambiente = Omit<AmbienteDasFerramentas, "contexto" | "agora" | "voltaDoTime"> & {
  /** Values accepted in earlier replies; the ones a person typed stay valid (O12). */
  aceitos: ValorAceito[];
  modelo: Modelo;
  agora: () => number;
  colher: (c: Colhido) => void;
};

const nomesDoTurno = (c: ContextoDoModelo, comOrdem: boolean): NomeDaFerramenta[] => [
  "buscar_conhecimento",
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
    const executar = criarExecutar({ ...a, contexto, agora, voltaDoTime: quandoOTimeVolta(hours, agora) });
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
    const rodada = await pensar({
      chamada: {
        ...chamada,
        agenda: contexto.agenda
          ? agendaDoNucleo({ ...contexto.agenda, agora })
          : null,
      },
      regras: REGRAS_DO_NUCLEO,
      nomes: nomesDoTurno(contexto, !!a.ordem?.segurado),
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
        });
        return { agendou: rodada.feitas.includes("marcar") || rodada.feitas.includes("remarcar"), pedidoNaFila };
      },
    };
  };
}
