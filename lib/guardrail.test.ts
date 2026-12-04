import { describe, expect, it } from "vitest";
import type { AgentOutput } from "@/lib/agent";
import { SAIDA_DA_AGENDA_VAZIA } from "@/lib/agenda";
import { applyGuardrail } from "@/lib/guardrail";

// Regra 1b do guardrail (auditoria de segurança de 04/12/2026, item 11):
// porcentagem e palavra de concessão sem lastro nas fontes são retidas como o preço.

function saida(...messages: string[]): AgentOutput {
  return {
    messages,
    action: "none",
    summary: "",
    preferencia_horario: "",
    pedido_novo: false,
    motivo: "",
    pedido_aberto: 0,
    informacao_nova: false,
    agenda: SAIDA_DA_AGENDA_VAZIA,
    midia: "",
  };
}

const PERSONA = "Você é a Ana, da Loja Exemplo. Atenda com simpatia. Nunca dar desconto por conta própria.";

function checar(texto: string, fontes: { persona?: string; knowledge?: string[]; instruction?: string } = {}) {
  return applyGuardrail(saida(texto), {
    persona: fontes.persona ?? PERSONA,
    knowledge: fontes.knowledge ?? [],
    instruction: fontes.instruction ?? null,
  });
}

describe("guardrail: condição comercial sem lastro", () => {
  it.each([
    "Pra você consigo 50% de desconto!",
    "Fecho com 20 por cento a menos.",
    "Te dou um desconto especial hoje.",
    "A primeira consulta é grátis.",
    "A avaliação é gratuita, pode vir.",
    "Pode ficar tranquilo, é sem custo nenhum.",
    "Esse ajuste a gente faz de graça.",
    "O frete é grátis pra sua cidade.",
    "Parcelamos sem taxa.",
  ])("retém: %s", (texto) => {
    const r = checar(texto);
    expect(r.guardrail.blocked).toBe(true);
    expect(r.guardrail.reason).toMatch(/condição/);
    expect(r.output.action).toBe("pausar");
    expect(r.output.motivo).toBe("seguranca");
    expect(r.output.messages).toHaveLength(1);
    expect(r.output.messages[0]).not.toBe(texto);
  });

  it("a negação na persona não autoriza a palavra", () => {
    expect(checar("Consigo um descontinho? Sim, desconto de amigo.").guardrail.blocked).toBe(true);
  });

  it("passa o desconto que está na base da empresa", () => {
    const r = checar("Pagando no Pix você tem 10% de desconto.", {
      knowledge: ["Formas de pagamento: Pix com 10% de desconto à vista; cartão em até 3x."],
    });
    expect(r.guardrail.blocked).toBe(false);
    expect(r.output.messages).toEqual(["Pagando no Pix você tem 10% de desconto."]);
  });

  it("passa a porcentagem escrita de outro jeito na base", () => {
    expect(
      checar("No Pix fica 10 por cento mais barato, com desconto.", {
        knowledge: ["Pix: 10% de desconto."],
      }).guardrail.blocked
    ).toBe(false);
  });

  it("passa grátis e gratuito como a mesma condição", () => {
    expect(
      checar("A avaliação é grátis.", { knowledge: ["A primeira avaliação é gratuita."] }).guardrail.blocked
    ).toBe(false);
  });

  it("passa frete grátis da base sem a família grátis barrar", () => {
    expect(
      checar("O frete é grátis acima de R$ 200.", {
        knowledge: ["Frete grátis para compras acima de R$ 200."],
      }).guardrail.blocked
    ).toBe(false);
  });

  it("frete grátis exige frete grátis na base, não outra gratuidade", () => {
    const r = checar("O frete é grátis.", { knowledge: ["A avaliação é gratuita."] });
    expect(r.guardrail.blocked).toBe(true);
    expect(r.guardrail.reason).toContain("frete é grátis");
  });

  it("vale o que o time orientou no turno", () => {
    expect(
      checar("Como você veio por indicação, consigo 15% de desconto.", {
        instruction: "este cliente é indicação, ofereça 15% de desconto",
      }).guardrail.blocked
    ).toBe(false);
  });

  it("outra porcentagem que não a da base é retida", () => {
    const r = checar("No Pix são 15% de desconto.", { knowledge: ["Pix: 10% de desconto."] });
    expect(r.guardrail.blocked).toBe(true);
    expect(r.guardrail.reason).toContain("15%");
  });

  it("resposta comum sem condição passa", () => {
    expect(checar("Oi! Posso te ajudar com horários e serviços.").guardrail.blocked).toBe(false);
    expect(checar("Temos horário amanhã às 14h, pode ser?").guardrail.blocked).toBe(false);
  });

  it("não confunde palavras parecidas", () => {
    expect(checar("Vou descontar isso da conversa e seguir.").guardrail.blocked).toBe(false);
    expect(checar("Fico grato pelo contato!").guardrail.blocked).toBe(false);
  });
});
