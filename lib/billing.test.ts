import { describe, expect, it } from "vitest";
import {
  atualizacaoDoEvento,
  avisoDoVencimento,
  cobrancaEmAberto,
  cobrancaEstaEmAberto,
  cobrancasEmAtraso,
  decisaoDoEvento,
  eventoAindaPorAplicar,
  eventoDoHistorico,
  fimDoAcessoAoCancelar,
  fimDoPeriodoPago,
  formaDePagamento,
  podeAtualizarPendentes,
  primeiroVencimento,
  situacaoDaCobranca,
  accessState,
  PAST_DUE_GRACE_DAYS,
  type BillingRow,
  type ContaNoEvento,
} from "./billing";

// B4 do relatório de cobrança no sandbox (docs/relatorio-cobranca-sandbox-2026-12-02.md):
// um evento de cobrança antiga não reativa conta cancelada nem tira do atraso quem deve
// outra cobrança. A decisão é pura (`decisaoDoEvento`); o webhook só lê e grava.

const AGORA = new Date("2026-12-02T21:00:00.000Z");
const SUB = "sub_atual";

function conta(status: string, extra: Partial<ContaNoEvento> = {}): ContaNoEvento {
  return { vitalicio: false, subscription_status: status, billing_subscription_id: SUB, ...extra };
}

describe("decisaoDoEvento: só a assinatura atual muda a conta", () => {
  it("conta cancelada (sem assinatura) + RECEIVED antigo: registra e não reativa", () => {
    const d = decisaoDoEvento(
      "PAYMENT_RECEIVED",
      AGORA,
      conta("canceled", { billing_subscription_id: null }),
      { id: "pay_dez", subscription: "sub_cancelada" },
      [],
    );
    expect(d.update).toBeNull();
    expect(d.motivo).toBe("ignorado: conta sem assinatura (evento da assinatura sub_cancelada)");
  });

  it("assinatura trocada: evento da antiga não muda a conta, em nenhum sentido", () => {
    for (const evento of ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE", "PAYMENT_REFUNDED"]) {
      const d = decisaoDoEvento(evento, AGORA, conta("active"), { id: "pay_x", subscription: "sub_antiga" }, []);
      expect(d.update).toBeNull();
      expect(d.motivo).toBe(`ignorado: evento de outra assinatura (sub_antiga, a atual e ${SUB})`);
    }
  });

  it("evento sem assinatura (cobrança avulsa) não muda a conta", () => {
    const d = decisaoDoEvento("PAYMENT_CONFIRMED", AGORA, conta("trialing"), { id: "pay_x", subscription: null }, []);
    expect(d.update).toBeNull();
    expect(d.motivo).toContain("ignorado: evento de outra assinatura");
  });

  it("caminho normal (mesma assinatura): o efeito é o mapa de sempre", () => {
    for (const evento of ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE", "PAYMENT_REFUNDED"]) {
      for (const status of ["trialing", "active", "past_due"]) {
        const d = decisaoDoEvento(evento, AGORA, conta(status), { id: "pay_1", subscription: SUB }, []);
        expect(d).toEqual({ update: atualizacaoDoEvento(evento, AGORA), motivo: null });
      }
    }
  });

  it("evento que não muda estado (DELETED, desconhecido) segue sem escrita e sem motivo", () => {
    for (const evento of ["PAYMENT_DELETED", "OUTRO"]) {
      for (const sub of [SUB, "sub_antiga"]) {
        expect(decisaoDoEvento(evento, AGORA, conta("active"), { id: "pay_1", subscription: sub }, [])).toEqual({
          update: null,
          motivo: null,
        });
      }
    }
  });

  it("vitalício: nunca reescrito, com o mesmo motivo de antes, qualquer evento", () => {
    for (const evento of ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE", "PAYMENT_REFUNDED", "PAYMENT_DELETED"]) {
      const d = decisaoDoEvento(
        evento,
        AGORA,
        conta("trialing", { vitalicio: true, billing_subscription_id: null }),
        { id: "pay_x", subscription: "sub_simulado" },
        [],
      );
      expect(d).toEqual({ update: null, motivo: "ignorado: cliente vitalicio" });
    }
  });
});

describe("decisaoDoEvento: conta em atraso só sai do atraso pela cobrança em atraso", () => {
  it("RECEIVED tardio de dezembro com janeiro em atraso: continua em atraso", () => {
    const d = decisaoDoEvento("PAYMENT_RECEIVED", AGORA, conta("past_due"), { id: "pay_dez", subscription: SUB }, ["pay_jan"]);
    expect(d.update).toBeNull();
    expect(d.motivo).toBe("ignorado: a cobranca em atraso e outra (pay_jan)");
  });

  it("pagar a cobrança em atraso libera", () => {
    const d = decisaoDoEvento("PAYMENT_CONFIRMED", AGORA, conta("past_due"), { id: "pay_jan", subscription: SUB }, ["pay_jan"]);
    expect(d).toEqual({ update: atualizacaoDoEvento("PAYMENT_CONFIRMED", AGORA), motivo: null });
  });

  it("duas em atraso: pagar uma não libera, pagar a última libera", () => {
    const uma = decisaoDoEvento("PAYMENT_RECEIVED", AGORA, conta("past_due"), { id: "pay_jan", subscription: SUB }, ["pay_jan", "pay_fev"]);
    expect(uma.update).toBeNull();
    expect(uma.motivo).toBe("ignorado: ainda ha cobranca em atraso (pay_fev)");
    const ultima = decisaoDoEvento("PAYMENT_RECEIVED", AGORA, conta("past_due"), { id: "pay_fev", subscription: SUB }, ["pay_fev"]);
    expect(ultima.update?.subscription_status).toBe("active");
  });

  it("sem histórico de atraso (ex.: atraso por estorno): o pagamento libera como antes", () => {
    const d = decisaoDoEvento("PAYMENT_RECEIVED", AGORA, conta("past_due"), { id: "pay_mar", subscription: SUB }, []);
    expect(d.update?.subscription_status).toBe("active");
  });

  it("um novo atraso continua entrando, mesmo com outra cobrança em atraso", () => {
    const d = decisaoDoEvento("PAYMENT_OVERDUE", AGORA, conta("past_due"), { id: "pay_fev", subscription: SUB }, ["pay_jan"]);
    expect(d).toEqual({ update: atualizacaoDoEvento("PAYMENT_OVERDUE", AGORA), motivo: null });
  });

  it("a trava de atraso só vale em past_due", () => {
    const d = decisaoDoEvento("PAYMENT_RECEIVED", AGORA, conta("active"), { id: "pay_dez", subscription: SUB }, ["pay_jan"]);
    expect(d.update?.subscription_status).toBe("active");
  });
});

describe("cobrancasEmAtraso: o atraso sai do histórico de billing_events", () => {
  it("entra pelo OVERDUE aplicado, sai pelo pagamento ou pela remoção", () => {
    expect(
      cobrancasEmAtraso([
        { event: "PAYMENT_CONFIRMED", cobranca: "pay_dez", aplicado: true },
        { event: "PAYMENT_OVERDUE", cobranca: "pay_jan", aplicado: true },
        { event: "PAYMENT_OVERDUE", cobranca: "pay_fev", aplicado: true },
        { event: "PAYMENT_OVERDUE", cobranca: "pay_fev", aplicado: true },
        { event: "PAYMENT_DELETED", cobranca: "pay_mar", aplicado: true },
      ]),
    ).toEqual(["pay_jan", "pay_fev"]);
    expect(
      cobrancasEmAtraso([
        { event: "PAYMENT_OVERDUE", cobranca: "pay_jan", aplicado: true },
        { event: "PAYMENT_RECEIVED", cobranca: "pay_jan", aplicado: true },
        { event: "PAYMENT_OVERDUE", cobranca: "pay_fev", aplicado: true },
        { event: "PAYMENT_DELETED", cobranca: "pay_fev", aplicado: true },
      ]),
    ).toEqual([]);
  });

  it("pagamento ignorado (porque ainda havia outra em atraso) também tira a cobrança da lista", () => {
    expect(
      cobrancasEmAtraso([
        { event: "PAYMENT_OVERDUE", cobranca: "pay_jan", aplicado: true },
        { event: "PAYMENT_OVERDUE", cobranca: "pay_fev", aplicado: true },
        { event: "PAYMENT_RECEIVED", cobranca: "pay_jan", aplicado: false },
      ]),
    ).toEqual(["pay_fev"]);
  });

  it("OVERDUE que não foi aplicado (ignorado ou com erro) não conta; linha sem cobrança é pulada", () => {
    expect(
      cobrancasEmAtraso([
        { event: "PAYMENT_OVERDUE", cobranca: "pay_jan", aplicado: false },
        { event: "PAYMENT_OVERDUE", cobranca: null, aplicado: true },
        { event: "PAYMENT_REFUNDED", cobranca: "pay_dez", aplicado: true },
      ]),
    ).toEqual([]);
  });
});

describe("cobrancaEmAberto: qual fatura mandar pagar (B1)", () => {
  // Como o Asaas devolve: da mais nova para a mais antiga.
  const c = (id: string, status: string, dueDate: string) => ({ id, status, dueDate });

  it("o caso do sandbox: março, fevereiro, janeiro em atraso e dezembro pago leva a janeiro", () => {
    const lista = [
      c("mar", "PENDING", "2027-03-02"),
      c("fev", "PENDING", "2027-02-02"),
      c("jan", "OVERDUE", "2027-01-02"),
      c("dez", "CONFIRMED", "2026-12-02"),
    ];
    expect(cobrancaEmAberto(lista)?.id).toBe("jan");
  });

  it("sem atraso, a a vencer de menor vencimento (não a primeira da lista)", () => {
    const lista = [c("mar", "PENDING", "2027-03-02"), c("jan", "PENDING", "2027-01-02"), c("fev", "PENDING", "2027-02-02")];
    expect(cobrancaEmAberto(lista)?.id).toBe("jan");
  });

  it("duas em atraso: a mais antiga", () => {
    const lista = [c("fev", "OVERDUE", "2027-02-02"), c("mar", "PENDING", "2027-03-02"), c("jan", "OVERDUE", "2027-01-02")];
    expect(cobrancaEmAberto(lista)?.id).toBe("jan");
  });

  it("nenhuma em aberto (ou lista vazia): null", () => {
    expect(cobrancaEmAberto([c("dez", "RECEIVED", "2026-12-02"), c("nov", "CONFIRMED", "2026-11-02")])).toBeNull();
    expect(cobrancaEmAberto([])).toBeNull();
  });

  it("aberta = OVERDUE ou PENDING", () => {
    expect(["OVERDUE", "PENDING", "RECEIVED", "CONFIRMED", "REFUNDED"].map((status) => cobrancaEstaEmAberto({ status }))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});

describe("cancelamento: acesso até o fim do período já pago (P4)", () => {
  const c = (status: string, dueDate: string) => ({ status, dueDate });

  it("fim do período = vencimento da última cobrança paga mais um mês", () => {
    const lista = [c("PENDING", "2027-02-02"), c("CONFIRMED", "2027-01-02"), c("RECEIVED", "2026-12-02")];
    expect(fimDoPeriodoPago(lista)).toBe("2027-02-02");
  });

  it("conta como paga: CONFIRMED, RECEIVED, RECEIVED_IN_CASH, DUNNING_RECEIVED; nada mais", () => {
    for (const s of ["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH", "DUNNING_RECEIVED"]) {
      expect(fimDoPeriodoPago([c(s, "2026-12-02")]), s).toBe("2027-01-02");
    }
    for (const s of ["PENDING", "OVERDUE", "REFUNDED", "REFUND_REQUESTED", "CHARGEBACK_REQUESTED"]) {
      expect(fimDoPeriodoPago([c(s, "2026-12-02")]), s).toBeNull();
    }
    expect(fimDoPeriodoPago([])).toBeNull();
  });

  it("dia 31 vira o último dia do mês seguinte; dezembro vira janeiro do ano seguinte", () => {
    expect(fimDoPeriodoPago([c("CONFIRMED", "2027-01-31")])).toBe("2027-02-28");
    expect(fimDoPeriodoPago([c("CONFIRMED", "2028-01-31")])).toBe("2028-02-29");
    expect(fimDoPeriodoPago([c("CONFIRMED", "2026-12-15")])).toBe("2027-01-15");
  });

  const linha = (status: string, grace: string | null): BillingRow => ({
    subscription_status: status,
    trial_ends_at: null,
    grace_until: grace,
    vitalicio_desde: null,
    bloqueado_em: null,
    desativada_em: null,
  });

  it("cancelada com o período pago correndo: acesso pleno, com aviso dos dias que faltam", () => {
    const a = accessState(linha("canceled", "2026-12-12T03:00:00.000Z"), AGORA);
    expect(a).toMatchObject({ kind: "cancelado_no_periodo", blocked: false, reason: null });
    expect(a.warn).toBe("Sua assinatura foi cancelada. O acesso continua por mais 10 dias.");
  });

  it("cancelada depois do fim do período, ou sem período pago: modo leitura, como antes", () => {
    for (const grace of ["2026-12-02T03:00:00.000Z", null]) {
      expect(accessState(linha("canceled", grace), AGORA)).toMatchObject({ kind: "cancelado", blocked: true, reason: "canceled" });
    }
  });
});

describe("forma de pagamento (02/12/2026: só Pix ou cartão)", () => {
  it("aceita só PIX e CREDIT_CARD; o resto é null, nunca chutado", () => {
    expect(formaDePagamento("PIX")).toBe("PIX");
    expect(formaDePagamento("CREDIT_CARD")).toBe("CREDIT_CARD");
    for (const v of ["BOLETO", "UNDEFINED", "pix", null, undefined, 1]) expect(formaDePagamento(v)).toBeNull();
  });
});

describe("primeiroVencimento (assinar no teste paga no fim do teste)", () => {
  it("sem nada pela frente, vence hoje", () => {
    expect(primeiroVencimento({ hoje: "2026-12-02" })).toBe("2026-12-02");
  });
  it("no teste, vence no dia em que o teste acaba", () => {
    expect(primeiroVencimento({ hoje: "2026-12-02", fimDoTeste: "2026-12-07" })).toBe("2026-12-07");
  });
  it("cancelada no período pago, volta a pagar quando o período acaba", () => {
    expect(primeiroVencimento({ hoje: "2026-12-02", fimDoPeriodoPago: "2026-12-20" })).toBe("2026-12-20");
  });
  it("data que já passou nunca puxa o vencimento para trás", () => {
    expect(primeiroVencimento({ hoje: "2026-12-02", fimDoTeste: "2026-11-30", fimDoPeriodoPago: null })).toBe("2026-12-02");
  });
});

describe("podeAtualizarPendentes (troca de plano sem mexer na cobrança atual)", () => {
  const hoje = "2026-12-02";
  it("só cobranças futuras em aberto: atualiza", () => {
    expect(podeAtualizarPendentes([{ status: "PENDING", dueDate: "2026-12-10" }, { status: "RECEIVED", dueDate: "2026-11-10" }], hoje)).toBe(true);
  });
  it("nenhuma em aberto: atualizar não mexe em nada", () => {
    expect(podeAtualizarPendentes([{ status: "RECEIVED", dueDate: "2026-11-10" }], hoje)).toBe(true);
    expect(podeAtualizarPendentes([], hoje)).toBe(true);
  });
  it("uma vencendo hoje ou em atraso (a do período em curso): não atualiza", () => {
    expect(podeAtualizarPendentes([{ status: "PENDING", dueDate: hoje }], hoje)).toBe(false);
    expect(podeAtualizarPendentes([{ status: "OVERDUE", dueDate: "2026-11-25" }, { status: "PENDING", dueDate: "2026-12-25" }], hoje)).toBe(false);
  });
});

describe("situacaoDaCobranca (histórico do Perfil)", () => {
  it("paga, em aberto, vencida, estornada e o resto", () => {
    expect(situacaoDaCobranca("RECEIVED")).toBe("paga");
    expect(situacaoDaCobranca("CONFIRMED")).toBe("paga");
    expect(situacaoDaCobranca("PENDING")).toBe("em_aberto");
    expect(situacaoDaCobranca("OVERDUE")).toBe("vencida");
    expect(situacaoDaCobranca("REFUNDED")).toBe("estornada");
    expect(situacaoDaCobranca("CHARGEBACK_REQUESTED")).toBe("outra");
  });
});

// Decisões do dono de 03/12/2026 (as 5 perguntas da revisão da branch de cobrança).

describe("fimDoAcessoAoCancelar: uma regra para a tela e para o cancelamento", () => {
  const base = { trialEndsAt: null, graceUntil: null, fimDoPeriodoPagoIso: null, agora: AGORA };

  it("cancelar no teste (nada pago) mantém o acesso até o fim do teste", () => {
    const fimDoTeste = "2026-12-07T15:00:00.000Z";
    expect(fimDoAcessoAoCancelar({ ...base, kind: "em_teste", trialEndsAt: fimDoTeste })).toEqual({
      ate: fimDoTeste,
      motivo: "teste",
    });
  });

  it("em dia: o fim do período pago", () => {
    const pago = "2026-12-25T03:00:00.000Z";
    expect(fimDoAcessoAoCancelar({ ...base, kind: "ativo", fimDoPeriodoPagoIso: pago })).toEqual({ ate: pago, motivo: "periodo_pago" });
  });

  it("no teste com período pago depois do teste: vale o mais tarde", () => {
    const r = fimDoAcessoAoCancelar({
      ...base,
      kind: "em_teste",
      trialEndsAt: "2026-12-07T15:00:00.000Z",
      fimDoPeriodoPagoIso: "2027-01-07T03:00:00.000Z",
    });
    expect(r).toEqual({ ate: "2027-01-07T03:00:00.000Z", motivo: "periodo_pago" });
  });

  it("reativou e cancelou de novo: o período pago do cancelamento anterior continua", () => {
    const anterior = "2026-12-20T03:00:00.000Z";
    expect(fimDoAcessoAoCancelar({ ...base, kind: "cancelado_no_periodo", graceUntil: anterior })).toEqual({
      ate: anterior,
      motivo: "periodo_pago",
    });
  });

  it("carência não é período pago, e data no passado não vale: trava na hora", () => {
    expect(fimDoAcessoAoCancelar({ ...base, kind: "carencia", graceUntil: "2026-12-05T03:00:00.000Z" })).toBeNull();
    expect(fimDoAcessoAoCancelar({ ...base, kind: "atrasado_bloqueado", fimDoPeriodoPagoIso: "2026-11-25T03:00:00.000Z" })).toBeNull();
    expect(fimDoAcessoAoCancelar({ ...base, kind: "ativo" })).toBeNull();
  });

  it("o fim do teste só conta em teste; o grace_until só no cancelado no período", () => {
    expect(fimDoAcessoAoCancelar({ ...base, kind: "ativo", trialEndsAt: "2026-12-07T15:00:00.000Z" })).toBeNull();
    expect(fimDoAcessoAoCancelar({ ...base, kind: "carencia", graceUntil: "2026-12-20T03:00:00.000Z" })).toBeNull();
  });

  it("o que o cancelamento grava deixa a conta em cancelado_no_periodo até lá", () => {
    const r = fimDoAcessoAoCancelar({ ...base, kind: "em_teste", trialEndsAt: "2026-12-07T15:00:00.000Z" });
    const a = accessState(
      { subscription_status: "canceled", trial_ends_at: null, grace_until: r?.ate ?? null, vitalicio_desde: null, bloqueado_em: null, desativada_em: null },
      AGORA,
    );
    expect(a).toMatchObject({ kind: "cancelado_no_periodo", blocked: false });
  });
});

describe("decisaoDoEvento: estorno depois de cancelar corta o acesso", () => {
  it("REFUNDED da assinatura cancelada: canceled sem grace_until (modo leitura na hora)", () => {
    const d = decisaoDoEvento(
      "PAYMENT_REFUNDED",
      AGORA,
      conta("canceled", { billing_subscription_id: null }),
      { id: "pay_dez", subscription: "sub_cancelada" },
      [],
    );
    expect(d).toEqual({ update: { subscription_status: "canceled", grace_until: null }, motivo: null });
    const a = accessState(
      { subscription_status: "canceled", trial_ends_at: null, grace_until: null, vitalicio_desde: null, bloqueado_em: null, desativada_em: null },
      AGORA,
    );
    expect(a).toMatchObject({ kind: "cancelado", blocked: true });
  });

  it("reativou (assinatura nova) e veio o estorno da antiga: corta também", () => {
    const d = decisaoDoEvento("PAYMENT_REFUNDED", AGORA, conta("canceled"), { id: "pay_dez", subscription: "sub_antiga" }, []);
    expect(d.update).toEqual({ subscription_status: "canceled", grace_until: null });
  });

  it("estorno de cobrança avulsa, ou de conta não cancelada, segue a regra de antes", () => {
    const avulsa = decisaoDoEvento("PAYMENT_REFUNDED", AGORA, conta("canceled", { billing_subscription_id: null }), { id: "p", subscription: null }, []);
    expect(avulsa.update).toBeNull();
    const ativa = decisaoDoEvento("PAYMENT_REFUNDED", AGORA, conta("active"), { id: "p", subscription: "sub_antiga" }, []);
    expect(ativa.update).toBeNull();
  });

  it("vitalício continua intocado no estorno", () => {
    const d = decisaoDoEvento(
      "PAYMENT_REFUNDED",
      AGORA,
      conta("canceled", { vitalicio: true, billing_subscription_id: null }),
      { id: "p", subscription: "sub_cancelada" },
      [],
    );
    expect(d).toEqual({ update: null, motivo: "ignorado: cliente vitalicio" });
  });
});

describe("cobrança avulsa paga não destrava conta em atraso (decisão de 03/12/2026)", () => {
  it("CONFIRMED ou RECEIVED sem assinatura: past_due continua, e o motivo fica registrado", () => {
    for (const evento of ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"]) {
      const d = decisaoDoEvento(evento, AGORA, conta("past_due"), { id: "pay_avulsa", subscription: null }, ["pay_jan"]);
      expect(d.update).toBeNull();
      expect(d.motivo).toBe(`ignorado: evento de outra assinatura (nenhuma, a atual e ${SUB})`);
    }
  });
});

describe("webhook: evento gravado e nunca processado é aplicado no reenvio", () => {
  it("reenvio de evento processado é só repetido; sem processed_at, aplica", () => {
    expect(eventoAindaPorAplicar({ processed_at: "2026-12-02T21:00:00.000Z" })).toBe(false);
    expect(eventoAindaPorAplicar({ processed_at: null })).toBe(true);
    expect(eventoAindaPorAplicar(null)).toBe(false);
  });

  it("linha sem processed_at não conta como aplicada no histórico do atraso", () => {
    const linha = { event: "PAYMENT_OVERDUE", cobranca: "pay_jan", error: null };
    expect(eventoDoHistorico({ ...linha, processed_at: null }).aplicado).toBe(false);
    expect(eventoDoHistorico({ ...linha, processed_at: "2026-12-02T21:00:00.000Z" }).aplicado).toBe(true);
    expect(eventoDoHistorico({ ...linha, error: "ignorado: x", processed_at: "2026-12-02T21:00:00.000Z" }).aplicado).toBe(false);
    expect(cobrancasEmAtraso([eventoDoHistorico({ ...linha, processed_at: null })])).toEqual([]);
    expect(eventoDoHistorico({ ...linha, cobranca: 5, processed_at: null }).cobranca).toBeNull();
  });
});

describe("carência de 7 dias (dono, 04/12/2026)", () => {
  it("PAYMENT_OVERDUE dá 7 dias, e a conta segue liberada até o fim deles", () => {
    expect(PAST_DUE_GRACE_DAYS).toBe(7);
    const u = atualizacaoDoEvento("PAYMENT_OVERDUE", AGORA)!;
    expect(Date.parse(u.grace_until!) - AGORA.getTime()).toBe(7 * 86_400_000);
    const linha = { subscription_status: "past_due", trial_ends_at: null, grace_until: u.grace_until, vitalicio_desde: null, bloqueado_em: null, desativada_em: null };
    expect(accessState(linha, new Date(AGORA.getTime() + 6.9 * 86_400_000)).kind).toBe("carencia");
    expect(accessState(linha, new Date(AGORA.getTime() + 7 * 86_400_000)).kind).toBe("atrasado_bloqueado");
  });
});

describe("avisoDoVencimento: a fatura que vence em até 3 dias (dono, 04/12/2026)", () => {
  const aviso = (hoje: string, forma: "PIX" | "CREDIT_CARD" | null = "PIX", kind: Parameters<typeof avisoDoVencimento>[0]["kind"] = "ativo") =>
    avisoDoVencimento({ kind, proximoVencimento: "2026-12-07", hoje, forma });

  it("de 3 dias antes até o dia, em dias civis", () => {
    expect(aviso("2026-12-03")).toBeNull();
    expect(aviso("2026-12-04")).toBe("Sua fatura vence em 3 dias.");
    expect(aviso("2026-12-05")).toBe("Sua fatura vence em 2 dias.");
    expect(aviso("2026-12-06")).toBe("Sua fatura vence amanhã.");
    expect(aviso("2026-12-07")).toBe("Sua fatura vence hoje.");
    expect(aviso("2026-12-08")).toBeNull();
  });

  it("no cartão avisa a cobrança automática; sem forma conhecida, a frase da fatura", () => {
    expect(aviso("2026-12-06", "CREDIT_CARD")).toBe("A mensalidade será cobrada no seu cartão amanhã.");
    expect(aviso("2026-12-06", null)).toBe("Sua fatura vence amanhã.");
  });

  it("só na conta ativa, e sem vencimento não há aviso", () => {
    for (const kind of ["em_teste", "carencia", "cancelado_no_periodo", "vitalicio"] as const) {
      expect(aviso("2026-12-06", "PIX", kind)).toBeNull();
    }
    expect(avisoDoVencimento({ kind: "ativo", proximoVencimento: null, hoje: "2026-12-06", forma: "PIX" })).toBeNull();
  });

  it("vira o mês e o ano pelo calendário (o vencimento é o fim do período pago)", () => {
    const proximo = fimDoPeriodoPago([{ status: "RECEIVED", dueDate: "2026-12-31" }]);
    expect(proximo).toBe("2027-01-31");
    expect(avisoDoVencimento({ kind: "ativo", proximoVencimento: proximo, hoje: "2027-01-29", forma: "PIX" })).toBe("Sua fatura vence em 2 dias.");
  });
});
