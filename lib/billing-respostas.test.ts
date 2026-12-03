import { describe, expect, it } from "vitest";
import { documentoEscondido, faturaEmAberto, linhaDoHistorico } from "./billing-respostas";
import { conversasDoTeto, LIMITE_POR_PLANO } from "./custo-ia";
import { linhasDoPlano, SELO_DO_PLANO } from "./planos-na-tela";

describe("linhaDoHistorico", () => {
  const base = { id: "pay_1", value: 347, dueDate: "2026-12-07", invoiceUrl: "https://fatura", transactionReceiptUrl: "https://recibo" };
  it("paga: recibo, sem pagar; final do cartão", () => {
    const l = linhaDoHistorico({ ...base, status: "RECEIVED", billingType: "CREDIT_CARD", creditCard: { creditCardNumber: "8829" } });
    expect(l).toMatchObject({ situacao: "paga", recibo: "https://recibo", pagar: null, forma: "CREDIT_CARD", finalDoCartao: "8829" });
  });
  it("em aberto ou vencida: pagar, sem recibo", () => {
    expect(linhaDoHistorico({ ...base, status: "PENDING", billingType: "PIX" })).toMatchObject({ situacao: "em_aberto", pagar: "https://fatura", recibo: null, forma: "PIX" });
    expect(linhaDoHistorico({ ...base, status: "OVERDUE" })).toMatchObject({ situacao: "vencida", pagar: "https://fatura", forma: null });
  });
});

describe("faturaEmAberto", () => {
  it("só cobrança em aberto vira fatura", () => {
    expect(faturaEmAberto({ id: "p", status: "OVERDUE", value: 347, dueDate: "2026-11-28" })).toEqual({ valor: 347, vencimento: "2026-11-28", vencida: true });
    expect(faturaEmAberto({ id: "p", status: "RECEIVED", value: 347, dueDate: "2026-11-28" })).toBeNull();
    expect(faturaEmAberto(null)).toBeNull();
  });
});

describe("documentoEscondido", () => {
  it("CPF e CNPJ com começo e fim escondidos; outro tamanho é null", () => {
    expect(documentoEscondido("12345678901")).toBe("***.456.789-**");
    expect(documentoEscondido("12.345.678/0001-95")).toBe("**.345.678/0001-**");
    expect(documentoEscondido("123")).toBeNull();
    expect(documentoEscondido(null)).toBeNull();
  });
});

describe("conversasDoTeto (a frase dos planos sai do teto real)", () => {
  it("13, 33 e 100 mi viram 400, 1.000 e 3.000 conversas", () => {
    expect(conversasDoTeto(LIMITE_POR_PLANO.essencial)).toBe(400);
    expect(conversasDoTeto(LIMITE_POR_PLANO.profissional)).toBe(1000);
    expect(conversasDoTeto(LIMITE_POR_PLANO.avancado)).toBe(3000);
  });
});

describe("linhasDoPlano (a tabela de preços acumula: plano maior nunca tem menos linhas)", () => {
  it("começa pelo que cresce, com o texto do site e os números do código", () => {
    const e = linhasDoPlano("essencial");
    expect(e[0]).toEqual({ texto: "Até 400 clientes atendidos por mês", destaque: true });
    expect(e[1]).toEqual({ texto: "1 atendente além do dono", destaque: true });
    expect(e.map((l) => l.texto)).toContain("Painel com os resultados do atendimento");
    const p = linhasDoPlano("profissional");
    const a = linhasDoPlano("avancado");
    expect(p.length).toBeGreaterThan(e.length);
    expect(a.length).toBeGreaterThan(p.length);
    expect(p[0].texto).toBe("Até 1.000 clientes atendidos por mês");
    expect(p.find((l) => l.texto === "Transferir conversas entre atendentes")?.destaque).toBe(true);
    expect(a.find((l) => l.texto === "Transferir conversas entre atendentes")?.destaque).toBe(false);
    expect(a.find((l) => l.texto === "Suporte prioritário")?.destaque).toBe(true);
    expect(a.find((l) => l.texto === "1 número de WhatsApp")?.destaque).toBe(false);
  });

  it("selos exatos do dono", () => {
    expect(SELO_DO_PLANO).toEqual({ essencial: "Para começar", profissional: "Mais vendido", avancado: "Mais completo" });
  });
});
