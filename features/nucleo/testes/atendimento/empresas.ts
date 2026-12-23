// The two invented companies of the attendance test, built the way a real customer's is: the guided prompt from
// the segment preset (behavior only) and every fact in the knowledge document. The facts come from the sheet.
import { AGENT_PRESETS } from "@/lib/agent-presets";
import { compilePersona, EMPTY_CONFIG, type AgentConfig } from "@/lib/agent-prompt";
import { chunkText } from "@/lib/rag";
import { agendaDe } from "../casos-pagos/empresas";
import type { AgendaDaCaso, Empresa } from "../casos-pagos/motor";
import type { DadosDaEmpresa, NomeDaEmpresa } from "./planilha";

// There is no medical clinic preset: the dental one is the closest that does not add rules of its own subject.
const PRESET: Record<NomeDaEmpresa, string> = { clinica: "odontologia", escritorio: "advocacia" };
const O_QUE_FAZ: Record<NomeDaEmpresa, string> = { clinica: "é uma clínica médica.", escritorio: "é um escritório de advocacia." };

/** Production hands the model the 5 closest chunks: a document of up to 5 is always read whole, so no search is paid. */
const TRECHOS_POR_BUSCA = 5;

export function documentoDaEmpresa(d: DadosDaEmpresa, comPreco: boolean): string {
  const fatos = d.fatos.filter((f) => comPreco || f.rotulo !== "Preço");
  return [`# ${d.nome}: informações para o atendimento`, ...fatos.map((f) => `## ${f.rotulo}\n${f.texto}`)].join("\n\n");
}

export function empresaDoTeste(quem: NomeDaEmpresa, d: DadosDaEmpresa, comPreco: boolean): { empresa: Empresa; agenda: AgendaDaCaso } {
  const preset = AGENT_PRESETS.find((p) => p.id === PRESET[quem]);
  if (!preset) throw new Error(`o modelo ${PRESET[quem]} não existe em lib/agent-presets.ts`);
  const config: AgentConfig = {
    ...EMPTY_CONFIG,
    ...preset.config,
    companyName: d.nome,
    companyWhat: O_QUE_FAZ[quem],
    companyAddress: d.endereco,
    agentName: "Clara",
    agentRole: "assistente",
    hours: d.horario,
    hoursConfirmed: true,
    details: "",
  };
  const trechos = chunkText(documentoDaEmpresa(d, comPreco));
  if (trechos.length > TRECHOS_POR_BUSCA) throw new Error("o cadastro ficou grande demais para ser lido inteiro em cada busca");
  return {
    empresa: {
      nome: d.nome,
      clientId: `fixture-${quem}`,
      persona: (agendaAtiva) => {
        const r = compilePersona({ mode: "guiado", config, agendaAtiva });
        if (!r.ok) throw new Error(`o prompt da ${d.nome} não compila (${r.motivo})`);
        return r.persona;
      },
      horario: d.horario,
      buscar: async (pergunta) => (pergunta.trim() ? trechos : []),
      origem: "fixture",
    },
    agenda: agendaDe({ id: 1, ...d.servico }, d.horario, { antecedenciaMin: d.antecedenciaMin, inicio: "hora" }),
  };
}
