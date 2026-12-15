import { describe, expect, it } from "vitest";
import {
  filtrarPendenciasContraPedidos,
  pendenciasValidas,
  resolverPendencias,
  valeAteDaPendencia,
  type PendenciaAberta,
} from "./pendencias";

const agora = Date.parse("2026-12-15T12:00:00-03:00");
const aberta = (id: number, quer: string): PendenciaAberta => ({
  id,
  quer,
  ja_fez: "",
  falta: "",
  vale_ate: valeAteDaPendencia(agora),
  resolvida_em: null,
});

describe("T3-03 pending rules", () => {
  it("duplicate of an open request dropped", () => {
    const r = filtrarPendenciasContraPedidos(
      [
        { quer: "verificar o prazo de entrega do pedido", ja_fez: "", falta: "resposta do time" },
        { quer: "remarcar a visita", ja_fez: "", falta: "novo dia" },
      ],
      ["cliente quer saber o prazo de entrega"],
    );
    expect(r.descartadas).toHaveLength(1);
    expect(r.aceitas).toHaveLength(1);
  });

  it("expired item not returned", () => {
    const vencida: PendenciaAberta = { ...aberta(1, "verificar"), vale_ate: "2026-12-01T00:00:00-03:00" };
    const resolvida: PendenciaAberta = { ...aberta(2, "verificar"), resolvida_em: "2026-12-10T00:00:00-03:00" };
    expect(pendenciasValidas([vencida, resolvida, aberta(3, "verificar")], agora).map((p) => p.id)).toEqual([3]);
  });

  it("resolved id closes only an item of the same contact", () => {
    const abertas = [aberta(7, "remarcar a visita")];
    const r = resolverPendencias(abertas, [7, 999]);
    expect(r.resolvidas.map((p) => p.id)).toEqual([7]);
    expect(r.ignorados).toEqual([999]);
  });

  it("vale_ate is 14 days from now (business row 4 recommendation)", () => {
    expect(valeAteDaPendencia(agora)).toBe("2026-12-29T15:00:00.000Z");
  });
});
