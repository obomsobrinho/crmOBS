import { describe, expect, it } from "vitest";
import { mascaraCpfCnpj } from "./format";

describe("mascaraCpfCnpj: formata enquanto digita, troca pelo tamanho", () => {
  it("CPF progressivo até 11 dígitos", () => {
    expect(["", "1", "123", "1234", "123456", "1234567", "123456789", "1234567890", "12345678901"].map(mascaraCpfCnpj)).toEqual([
      "",
      "1",
      "123",
      "123.4",
      "123.456",
      "123.456.7",
      "123.456.789",
      "123.456.789-0",
      "123.456.789-01",
    ]);
  });

  it("de 12 a 14 dígitos vira CNPJ", () => {
    expect(mascaraCpfCnpj("123456789012")).toBe("12.345.678/9012");
    expect(mascaraCpfCnpj("1234567890123")).toBe("12.345.678/9012-3");
    expect(mascaraCpfCnpj("12345678000195")).toBe("12.345.678/0001-95");
  });

  it("ignora o que não é dígito, corta no 14º e remascara o colado", () => {
    expect(mascaraCpfCnpj("12.345.678/0001-95999")).toBe("12.345.678/0001-95");
    expect(mascaraCpfCnpj("123.456.789-01")).toBe("123.456.789-01");
    expect(mascaraCpfCnpj("abc")).toBe("");
  });
});
