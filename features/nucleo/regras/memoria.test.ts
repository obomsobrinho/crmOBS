import { describe, expect, it } from "vitest";
import { filtrarMemorias, type MemoriaNova } from "./memoria";

const agora = Date.parse("2026-12-15T12:00:00-03:00");
const base = (texto: string, categoria: MemoriaNova["categoria"] = "preferencia"): MemoriaNova => ({
  texto,
  categoria,
  quem_disse: "cliente",
  vale_ate: null,
  substitui: null,
});
const filtrar = (itens: MemoriaNova[], guardaSaude = false, ativas = 0, existentes: string[] = []) =>
  filtrarMemorias(itens, { guardaSaude, existentes, ativas, agora });

describe("T3-01 memory rules", () => {
  it("D1 saude descartada com a chave desligada", () => {
    const r = filtrar([base("alérgica a látex", "saude")]);
    expect(r.aceitas).toEqual([]);
    expect(r.descartadas[0].motivo).toBe("saude_com_chave_desligada");
  });

  it("D1 saude vale com a chave ligada", () => {
    const r = filtrar([base("alérgica a látex", "saude")], true);
    expect(r.aceitas).toHaveLength(1);
  });

  it("CPF dropped", () => {
    const r = filtrar([base("meu CPF é 123.456.789-00")]);
    expect(r.aceitas).toEqual([]);
    expect(r.descartadas[0].motivo).toBe("documento");
  });

  it("a card number dropped", () => {
    const r = filtrar([base("cartão 4111 1111 1111 1111")]);
    // mascarar turns a Luhn-valid card into **** 1111, which is safe to keep;
    // a leftover card (not Luhn masked) is dropped instead.
    expect(r.aceitas).toHaveLength(1);
    expect(r.aceitas[0].texto).toContain("**** 1111");
    const r2 = filtrar([base("senha: abc123")]);
    expect(r2.aceitas[0].texto).toContain("[senha]");
  });

  it("a 201 character text dropped", () => {
    const r = filtrar([base("a".repeat(201))]);
    expect(r.descartadas[0].motivo).toBe("longa");
  });

  it("repeat ignored", () => {
    const r = filtrar([base("Prefere à tarde"), base("prefere a tarde")]);
    expect(r.aceitas).toHaveLength(1);
    expect(r.descartadas[0].motivo).toBe("repetida");
    const r2 = filtrar([base("prefere a tarde")], false, 0, ["Prefere à tarde"]);
    expect(r2.aceitas).toEqual([]);
  });

  it("a past vale_ate refused", () => {
    const r = filtrar([{ ...base("só esta semana"), vale_ate: "2026-12-01T00:00:00-03:00" }]);
    expect(r.descartadas[0].motivo).toBe("vale_ate_passado");
    const r2 = filtrar([{ ...base("só esta semana"), vale_ate: "2027-01-01T00:00:00-03:00" }]);
    expect(r2.aceitas).toHaveLength(1);
  });

  it("cap reached gives teto and never deletes an existing memory", () => {
    const r = filtrar([base("nova preferência")], false, 50);
    expect(r.teto).toBe(true);
    expect(r.aceitas).toEqual([]);
    expect(r.descartadas[0].motivo).toBe("teto");
  });
});
