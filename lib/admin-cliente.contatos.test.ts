import { describe, expect, it } from "vitest";
import { contatosDasLinhas } from "./admin-cliente";

describe("contatosDasLinhas: contatos da empresa na central", () => {
  it("lê a linha única da função", () => {
    expect(contatosDasLinhas([{ total: 128, ativos: 41 }])).toEqual({ total: 128, ativos: 41 });
  });
  it("sem linha ou nulo são zero contatos", () => {
    expect(contatosDasLinhas([])).toEqual({ total: 0, ativos: 0 });
    expect(contatosDasLinhas(null)).toEqual({ total: 0, ativos: 0 });
  });
  it("ativos nunca passam do total nem ficam negativos", () => {
    expect(contatosDasLinhas([{ total: 3, ativos: 9 }])).toEqual({ total: 3, ativos: 3 });
    expect(contatosDasLinhas([{ total: -2, ativos: -1 }])).toEqual({ total: 0, ativos: 0 });
  });
});
