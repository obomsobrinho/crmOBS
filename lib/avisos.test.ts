import { describe, expect, it } from "vitest";
import { textoDoAviso } from "./avisos";

describe("textoDoAviso: pedido atualizado (06/12/2026)", () => {
  const base = { nome: "Ana", phone: "5511912345678", resumo: "Quer o preço até sexta.", motivo: "Preço", abrir: "https://x.test/pedidos?abrir=7" };
  it("o novo mantém o título de sempre; a atualização diz que é do mesmo pedido, com o mesmo link", () => {
    expect(textoDoAviso(base)).toContain("A IA pediu sua ajuda");
    const t = textoDoAviso({ ...base, atualizacao: true });
    expect(t).toContain("Pedido de ajuda atualizado");
    expect(t).toContain("já estava aberto");
    expect(t).toContain("pedidos?abrir=7");
    expect(t).not.toContain("A IA pediu sua ajuda");
  });
  it("nenhum dos dois leva travessão", () => {
    expect(textoDoAviso(base)).not.toMatch(/[—–]/);
    expect(textoDoAviso({ ...base, atualizacao: true })).not.toMatch(/[—–]/);
  });
});
