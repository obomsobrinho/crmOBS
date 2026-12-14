// T2-15, T2-16: the checks only the core asks for. The current engine calls the guardrail without them.
import { describe, expect, test, vi } from "vitest";
import { normalizeOutput } from "@/lib/agent";
import { applyGuardrail, type AcoesDoTurno } from "@/lib/guardrail";

vi.mock("server-only", () => ({}));

const NADA: AcoesDoTurno = { feitas: [], temAgendamento: false };
const barrada = (texto: string, nucleo: AcoesDoTurno | undefined = NADA, persona = "Corte R$ 40, barba R$ 30, pacote R$ 120") =>
  applyGuardrail(normalizeOutput({ messages: [texto] }), { persona, knowledge: [], nucleo }).guardrail.blocked;

describe("checagem do núcleo", () => {
  test("marquei without a done write is blocked", () => {
    expect(barrada("Marquei para você às 10h")).toBe(true);
    expect(barrada("Marquei para você às 10h", { feitas: ["marcar"], temAgendamento: false })).toBe(false);
    expect(barrada("Seu horário está marcado", { feitas: [], temAgendamento: true })).toBe(false);
    expect(barrada("Ainda não foi cancelado, confirma para mim?")).toBe(false);
    expect(barrada("Pronto, cancelei")).toBe(true);
  });

  test("action agendar without a booking write is blocked (C10)", () => {
    const agendar = (feitas: string[]) =>
      applyGuardrail(normalizeOutput({ messages: ["Perfeito, sexta às 15h."], action: "agendar" }), {
        persona: "x",
        knowledge: [],
        nucleo: { feitas, temAgendamento: true },
      }).guardrail.blocked;
    expect(agendar([])).toBe(true);
    expect(agendar(["chamar_pessoa"])).toBe(true);
    expect(agendar(["marcar"])).toBe(false);
    expect(agendar(["responder_horario_segurado"])).toBe(false);
    expect(
      applyGuardrail(normalizeOutput({ messages: ["Perfeito, sexta às 15h."], action: "agendar" }), { persona: "x", knowledge: [] })
        .guardrail.blocked
    ).toBe(false);
  });

  test("without the core the current engine checks as before", () => {
    expect(applyGuardrail(normalizeOutput({ messages: ["Marquei para você"] }), { persona: "x", knowledge: [] }).guardrail.blocked).toBe(false);
  });

  test("a computed value passes only when the code gets the same number", () => {
    expect(barrada("Corte R$ 40 e barba R$ 30 dão R$ 70")).toBe(false);
    expect(barrada("Corte R$ 40 e barba R$ 30 dão R$ 60")).toBe(true);
    expect(barrada("O pacote sai em 3x de R$ 40")).toBe(false);
    expect(barrada("O pacote sai em 3x de R$ 35")).toBe(true);
  });

  test("D33 a number only the customer typed is never a source", () => {
    expect(barrada("Fechado, R$ 25 então")).toBe(true);
  });
});
