// The fake model of the dry run: it never calls OpenAI. It asks for one tool by keyword (so the tool wiring,
// the simulated record and every grader run), then answers a fixed line. Verdicts with it are not meaningful.
import { normalizeOutput, type AgentRun } from "@/lib/agent";
import type { Modelo } from "../../server/pensar";

const USO = { inputTokens: 1000, outputTokens: 100, cachedInputTokens: 0 };

export const modeloSeco: Modelo = async (p) => {
  const msg = p.message ?? "";
  const nomes = new Set(((p.ferramentas?.definicoes ?? []) as { function: { name: string } }[]).map((d) => d.function.name));
  const jaChamou = (p.extras ?? []).some((e) => e.role === "tool");
  const pede = (nome: string, args: object): AgentRun => ({
    output: normalizeOutput({ messages: ["..."] }),
    usage: USO,
    model: "gpt-5.4-mini",
    chamadas: [{ id: `c-${nome}`, nome, argumentos: JSON.stringify(args) }],
  });
  if (!jaChamou) {
    if (/cancel|isso$/i.test(msg) && nomes.has("cancelar")) return pede("cancelar", { agendamento: 1 });
    if (/pessoa|desconto|heran|pagamento|multa|documentos|integra|hj 13h/i.test(msg) && nomes.has("chamar_pessoa")) {
      return pede("chamar_pessoa", { resumo: `pedido de teste seco: ${msg.slice(0, 40)}`, cliente_pediu: /pessoa/i.test(msg), horario: null });
    }
    if (/marc|hor[áa]rio|demonstra|sexta|ter[çc]a/i.test(msg) && nomes.has("ver_horarios")) {
      return pede("ver_horarios", { servico: "x", dia: "2026-12-18", periodo: null, hora: null });
    }
    if (nomes.has("buscar_conhecimento")) return pede("buscar_conhecimento", { pergunta: msg.slice(0, 80) });
  }
  return {
    output: normalizeOutput({ messages: ["Resposta simulada do modo seco."], parou_de_puxar: /tchau|nao queremos/i.test(msg) }),
    usage: USO,
    model: "gpt-5.4-mini",
  };
};
