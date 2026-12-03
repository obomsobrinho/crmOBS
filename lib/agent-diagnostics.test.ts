import { describe, expect, it } from "vitest";
import { turnoSilenciado } from "./agent-diagnostics";

describe("turnoSilenciado: a bancada só marca \"testou\" quando o agente respondeu (B9)", () => {
  it("gate antes do modelo (assinatura e os outros): silenciado", () => {
    expect(turnoSilenciado({ personaOrigem: "nenhuma" })).toBe(true);
  });
  it("turno que chegou ao modelo e respondeu: não silenciado", () => {
    for (const personaOrigem of ["montada", "montada_longa", "salva", "fallback", "override"] as const) {
      expect(turnoSilenciado({ personaOrigem })).toBe(false);
    }
    // Robô em campanha que ganhou o pedido de uma pessoa: a mensagem saiu.
    expect(turnoSilenciado({ personaOrigem: "override", robo: "pediu_pessoa" })).toBe(false);
  });
  it("silêncio depois do modelo (robô, frase fixa em campanha): silenciado", () => {
    expect(turnoSilenciado({ personaOrigem: "override", robo: "silencio" })).toBe(true);
    expect(turnoSilenciado({ personaOrigem: "override", fraseFixaEmCampanha: true })).toBe(true);
  });
});
