import { describe, expect, it } from "vitest";
import { applyGuardrail } from "../../../lib/guardrail";
import { conjuntoDeFontes, valoresDaResposta, type EntradaDasFontes } from "./fontes";

const nada: EntradaDasFontes = { versaoDaBase: "b1", prompt: "", conhecimento: [], sistema: [], ordensAbertas: [], aceitos: [] };
const passa = (texto: string, e: Partial<EntradaDasFontes>) => {
  const f = conjuntoDeFontes({ ...nada, ...e });
  const saida = { messages: [texto], action: "none", summary: "", preferencia_horario: "" } as never;
  return !applyGuardrail(saida, { persona: f.persona, knowledge: f.conhecimento, instruction: f.ordem }).guardrail.blocked;
};

describe("source set", () => {
  it("D32 ordem do time vale como fonte", () => {
    expect(passa("Fica R$ 80 para você.", { ordensAbertas: [{ handoffId: 3, texto: "pode fazer por 80" }] })).toBe(true);
    expect(passa("Fica R$ 80 para você.", {})).toBe(false);
  });
  it("D33 valor do cliente nao e fonte", () => {
    // The contact said "é 50, né?": nothing of what the contact typed enters the set.
    expect(passa("Isso, R$ 50.", { prompt: "Corte: R$ 70" })).toBe(false);
  });
  it("a person's value stays valid after the request closed (O12, C25)", () => {
    expect(passa("Como combinado, R$ 80.", { aceitos: [{ valor: "R$ 80", origem: "pessoa", fonte: "pedido 3" }] })).toBe(true);
  });
  it("a base change drops the base values, and old agenda values are dropped", () => {
    const aceitos = [
      { valor: "R$ 70", origem: "conhecimento" as const, fonte: "doc", base: "b0" },
      { valor: "R$ 60", origem: "agenda" as const, fonte: "agenda" },
    ];
    expect(passa("R$ 70", { aceitos })).toBe(false);
    expect(passa("R$ 60", { aceitos })).toBe(false);
    expect(passa("R$ 70", { aceitos, versaoDaBase: "b0" })).toBe(true);
  });
  it("gives the origin of each accepted value", () => {
    const f = conjuntoDeFontes({ ...nada, prompt: "Corte: R$ 70", ordensAbertas: [{ handoffId: 3, texto: "barba por 20" }] });
    expect(valoresDaResposta(["Corte R$ 70 e barba R$ 20."], f, "b1")).toEqual([
      { valor: "R$ 70", origem: "prompt", fonte: "prompt", base: "b1" },
      { valor: "R$ 20", origem: "pessoa", fonte: "pedido 3" },
    ]);
  });
});
