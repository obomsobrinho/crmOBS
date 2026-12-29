import { describe, expect, it } from "vitest";
import {
  caminhoDeComprovanteValido,
  diferencaDaSoma,
  chaveDoServico,
  descricaoDosItens,
  digitarValor,
  dinheiro,
  distribuirDesconto,
  distribuirPagamento,
  dividirEmParcelas,
  estadoDaParcela,
  lerCentavos,
  ordemNaCobranca,
  percentualValido,
  rotuloDasPartes,
  planoDeParcelas,
  rotuloDaForma,
  rotuloDaParcela,
  rotuloDoExito,
  saldoDaParcela,
  somarMeses,
  valorDoExito,
  valorNoCampo,
  type ParcelaAberta,
} from "./financeiro";

describe("money", () => {
  it("reads what a person types", () => {
    expect(lerCentavos("1.200,50")).toBe(120050);
    expect(lerCentavos("R$ 1.200")).toBe(120000);
    expect(lerCentavos("300")).toBe(30000);
    expect(lerCentavos("12.5")).toBe(1250);
    expect(lerCentavos("0,05")).toBe(5);
    for (const ruim of ["", "abc", "-3", "1,234", "1000000001"]) expect(lerCentavos(ruim)).toBeNull();
  });
  it("writes reais", () => {
    expect(dinheiro(120000)).toBe("R$ 1.200,00");
    expect(valorNoCampo(120050)).toBe("1.200,50");
  });
  it("formats while typing, from the cents", () => {
    let texto = "";
    const vistos = [..."10000"].map((tecla) => (texto = valorNoCampo(digitarValor(texto + tecla)!)));
    expect(vistos).toEqual(["0,01", "0,10", "1,00", "10,00", "100,00"]);
    expect(digitarValor("0,0")).toBeNull();
    expect(digitarValor("")).toBeNull();
    expect(digitarValor("999999999999999")).toBeUndefined();
  });
  it("takes a typed zero only where zero means something", () => {
    expect(digitarValor("0", "")).toBe(0);
    expect(digitarValor("0,000", "0,00")).toBe(0);
    expect(digitarValor("0", "250,00")).toBe(0);
    expect(digitarValor("0,0", "0,00")).toBeNull();
    expect(digitarValor("", "0,00")).toBeNull();
  });
  it("says which parts a receipt paid", () => {
    expect(rotuloDasPartes([2], 4, false)).toBe("2 de 4");
    expect(rotuloDasPartes([1, 2], 4, false)).toBe("1 e 2 de 4");
    expect(rotuloDasPartes([1, 3], 4, false)).toBe("1 e 3 de 4");
    expect(rotuloDasPartes([1, 2, 3, 4, 5], 12, false)).toBe("1 a 5 de 12");
    expect(rotuloDasPartes([1], 1, false)).toBe("");
    expect(rotuloDasPartes([], 1, true)).toBe("Êxito");
    expect(rotuloDasPartes([2], 2, true)).toBe("2 de 2 e êxito");
  });
  it("reads a paste in both writings", () => {
    expect(lerCentavos("1.234,56")).toBe(123456);
    expect(lerCentavos("1234.56")).toBe(123456);
  });
});

describe("installments", () => {
  it("puts the remaining cents on the first one", () => {
    expect(dividirEmParcelas(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(dividirEmParcelas(10001, 3)).toEqual([3335, 3333, 3333]);
    expect(dividirEmParcelas(2, 3)).toBeNull();
    expect(dividirEmParcelas(100_000, 61)).toBeNull();
  });
  it("keeps the original day and clamps the month end", () => {
    expect(somarMeses("2027-01-31", 1)).toBe("2027-02-28");
    expect(somarMeses("2027-01-31", 2)).toBe("2027-03-31");
    expect(somarMeses("2028-01-31", 1)).toBe("2028-02-29");
    expect(somarMeses("2027-11-30", 3)).toBe("2028-02-29");
    expect(somarMeses("2027-12-10", 1)).toBe("2028-01-10");
  });
  it("R$ 1.200 with 300 down is four lines, the down payment first", () => {
    const plano = planoDeParcelas({
      total: 120000,
      entrada: 30000,
      vencimentoDaEntrada: "2027-01-05",
      vezes: 4,
      primeiroVencimento: "2027-01-31",
    })!;
    expect(plano).toEqual([
      { vencimento: "2027-01-05", valor: 30000 },
      { vencimento: "2027-01-31", valor: 30000 },
      { vencimento: "2027-02-28", valor: 30000 },
      { vencimento: "2027-03-31", valor: 30000 },
    ]);
    expect(diferencaDaSoma(120000, plano)).toBe(0);
    expect(diferencaDaSoma(120000, plano.slice(1))).toBe(30000);
  });
  it("a down payment equal to or above the total, or with nothing left to split, is refused", () => {
    const p = { total: 500, primeiroVencimento: "2027-01-02" };
    expect(planoDeParcelas({ ...p, vezes: 1 })).toEqual([{ vencimento: "2027-01-02", valor: 500 }]);
    expect(planoDeParcelas({ ...p, entrada: 500, vezes: 3 })).toBeNull();
    expect(planoDeParcelas({ ...p, entrada: 600, vezes: 3 })).toBeNull();
    expect(planoDeParcelas({ ...p, entrada: 100, vezes: 1 })).toBeNull();
  });
});

describe("numbering and names", () => {
  const p = (numero: number, extra: Partial<Parameters<typeof ordemNaCobranca>[1]> = {}) => ({
    id: numero,
    vencimento: "2027-01-01",
    numero,
    tipo: "parte" as const,
    renegociado: 0,
    pago: 0,
    saldo: 100,
    canceladaEm: null,
    ...extra,
  });
  it("counts n de N without the entirely replaced ones", () => {
    const todas = [p(1, { pago: 10 }), p(2, { renegociado: 5, saldo: 0 }), p(3), p(4)];
    expect(ordemNaCobranca(todas, todas[2])).toEqual([2, 3]);
    // A replaced part that got its balance back (the earlier payment undone) counts again.
    const voltou = [p(1, { renegociado: 60, saldo: 40 }), p(2, { renegociado: 100, saldo: 0 }), p(3)];
    expect(ordemNaCobranca(voltou, voltou[0])).toEqual([1, 2]);
    expect(ordemNaCobranca(voltou, voltou[2])).toEqual([2, 2]);
    expect(rotuloDaParcela("parte", 2, 3)).toBe("2 de 3");
    expect(rotuloDaParcela("parte", 1, 1)).toBe("");
    expect(rotuloDaParcela("exito", 0, 3)).toBe("Êxito");
  });
  it("matches service names without accents and case, and writes the card times", () => {
    expect(chaveDoServico("  Avaliação ")).toBe(chaveDoServico("AVALIACAO"));
    expect(descricaoDosItens([{ nome: "Limpeza " }, { nome: "Raio X" }])).toBe("Limpeza, Raio X");
    expect(rotuloDaForma("cartao_credito", 3)).toBe("Cartão de crédito, 3x");
    expect(rotuloDaForma("pix", null)).toBe("Pix");
  });
});

const base = { valor: 30000, desconto: 0, renegociado: 0, pago: 0, canceladaEm: null, vencimento: "2027-01-10" };

describe("state", () => {
  it("is derived", () => {
    expect(estadoDaParcela(base, "2027-01-10")).toBe("a_vencer");
    expect(estadoDaParcela(base, "2027-01-11")).toBe("atrasada");
    expect(estadoDaParcela({ ...base, pago: 30000 }, "2027-02-01")).toBe("paga");
    expect(estadoDaParcela({ ...base, desconto: 30000 }, "2027-02-01")).toBe("abatida");
    expect(estadoDaParcela({ ...base, pago: 10000, renegociado: 20000 }, "2027-02-01")).toBe("renegociada");
    expect(estadoDaParcela({ ...base, canceladaEm: "x" }, "2027-02-01")).toBe("cancelada");
    expect(saldoDaParcela({ ...base, pago: 10000 })).toBe(20000);
  });
});

describe("payment distribution", () => {
  const p = (id: number, vencimento: string, saldo: number, tipo: ParcelaAberta["tipo"] = "parte"): ParcelaAberta => ({
    id,
    numero: id,
    tipo,
    vencimento,
    saldo,
  });
  const parcelas = [p(1, "2027-01-10", 30000), p(2, "2027-02-10", 30000), p(3, "2027-03-10", 30000)];

  it("fills the first open one and spills to the next by due date", () => {
    const d = distribuirPagamento(parcelas, 40000)!;
    expect(d.partes.map((x) => [x.parcela.id, x.valor])).toEqual([
      [1, 30000],
      [2, 10000],
    ]);
    expect(d.excesso).toBe(0);
  });
  it("starts at the chosen installment and refuses above what is missing", () => {
    const d = distribuirPagamento(parcelas, 100000, 2)!;
    expect(d.partes.map((x) => x.parcela.id)).toEqual([2, 1, 3]);
    expect(d.cabe).toBe(90000);
    expect(d.excesso).toBe(10000);
    expect(distribuirPagamento(parcelas, 1, 9)).toBeNull();
  });
  it("takes a discount from the last one backwards, never above what is open", () => {
    const d = distribuirDesconto(parcelas, 40000);
    expect(d.partes.map((x) => [x.parcela.id, x.valor])).toEqual([
      [3, 30000],
      [2, 10000],
    ]);
    expect(distribuirDesconto(parcelas, 90001)).toMatchObject({ cabe: 90000, excesso: 1 });
  });
});

describe("success", () => {
  it("rounds half up in cents", () => {
    expect(valorDoExito(1_000_000, 30)).toBe(300_000);
    expect(valorDoExito(5, 10)).toBe(1); // 0,5 cent goes up
    expect(valorDoExito(4, 10)).toBe(0);
    expect(valorDoExito(333_33, 33.33)).toBe(11110);
  });
  it("validates the percentage and labels it", () => {
    expect(percentualValido(30)).toBe(true);
    expect(percentualValido(33.33)).toBe(true);
    for (const ruim of [0, 100.01, 1.234, Number.NaN]) expect(percentualValido(ruim)).toBe(false);
    expect(rotuloDoExito(30, "a_definir")).toBe("Êxito: 30%, a definir");
  });
});

describe("receipt path", () => {
  const c = "11111111-1111-1111-1111-111111111111";
  const u = "22222222-2222-2222-2222-222222222222";
  it("accepts only {client_id}/{uuid}.{ext}", () => {
    expect(caminhoDeComprovanteValido(c, `${c}/${u}.pdf`)).toBe(true);
    for (const ruim of [`${u}/${u}.pdf`, `${c}/../${u}.pdf`, `${c}/${u}.exe`, `${c}/x/${u}.pdf`, `${c}/nota.pdf`]) {
      expect(caminhoDeComprovanteValido(c, ruim)).toBe(false);
    }
  });
});
