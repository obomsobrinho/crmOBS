import { describe, expect, it } from "vitest";
import { acessoAoCancelar, documentoEscondido, faturaEmAberto, linhaDoHistorico } from "./billing-respostas";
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

describe("linhasDoPlano (as mesmas linhas, na mesma ordem, nos três planos)", () => {
  it("o que cresce traz o número de cada plano; o que o plano não tem vem marcado", () => {
    const e = linhasDoPlano("essencial");
    const p = linhasDoPlano("profissional");
    const a = linhasDoPlano("avancado");
    expect(p.length).toBe(e.length);
    expect(a.length).toBe(e.length);
    expect(e.slice(2).map((l) => l.texto)).toEqual(a.slice(2).map((l) => l.texto));
    expect(e[0]).toEqual({ texto: "Até 400 clientes atendidos por mês", tem: true });
    expect(e[1]).toEqual({ texto: "1 atendente além do dono", tem: true });
    expect(p[0].texto).toBe("Até 1.000 clientes atendidos por mês");
    expect(a[1].texto).toBe("6 atendentes além do dono");
    const tem = (ls: typeof e, t: string) => ls.find((l) => l.texto === t)?.tem;
    expect([tem(e, "Transferir conversas entre atendentes"), tem(p, "Transferir conversas entre atendentes"), tem(a, "Transferir conversas entre atendentes")]).toEqual([false, true, true]);
    expect([tem(e, "Suporte prioritário"), tem(p, "Suporte prioritário"), tem(a, "Suporte prioritário")]).toEqual([false, false, true]);
    expect(e.map((l) => l.texto).slice(2)).toEqual([
      "Transferir conversas entre atendentes",
      "Suporte prioritário",
      "IA que responde só com o que você ensinou",
      "Pedido de ajuda com aviso no seu WhatsApp",
      "Funil e painel do atendimento",
    ]);
    expect(tem(e, "Funil e painel do atendimento")).toBe(true);
  });

  it("selos exatos do dono", () => {
    expect(SELO_DO_PLANO).toEqual({ essencial: "Para começar", profissional: "Mais vendido", avancado: "Mais completo" });
  });
});

describe("acessoAoCancelar (a mesma data na tela e no cancelamento)", () => {
  const agora = new Date("2026-12-02T21:00:00.000Z");
  const semNada = { trialEndsAt: null, graceUntil: null };

  it("em dia: o dia da última paga mais um mês, à meia-noite de São Paulo", () => {
    const r = acessoAoCancelar([{ status: "RECEIVED", dueDate: "2026-11-25" }, { status: "PENDING", dueDate: "2026-12-25" }], { kind: "ativo", ...semNada }, agora);
    expect(r).toEqual({ ate: "2026-12-25T03:00:00.000Z", motivo: "periodo_pago" });
  });

  it("no teste sem nada pago: o fim do teste", () => {
    const r = acessoAoCancelar([{ status: "PENDING", dueDate: "2026-12-07" }], { kind: "em_teste", trialEndsAt: "2026-12-07T15:00:00.000Z", graceUntil: null }, agora);
    expect(r).toEqual({ ate: "2026-12-07T15:00:00.000Z", motivo: "teste" });
  });

  it("em atraso com a última paga já vencida: trava na hora", () => {
    const r = acessoAoCancelar([{ status: "RECEIVED", dueDate: "2026-10-25" }, { status: "OVERDUE", dueDate: "2026-11-25" }], { kind: "carencia", ...semNada }, agora);
    expect(r).toBeNull();
  });
});
