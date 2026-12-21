import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { carregarRubrica, juizCalibrado } from "./criterios";

const carregar = (versao: number) =>
  carregarRubrica(fileURLToPath(new URL(`./rubrica-v${versao}.json`, import.meta.url)));

describe("rubric v3", () => {
  it("keeps every v2 criterion and veto, and adds the three owner rules", () => {
    const v2 = carregar(2).criterios.map(({ id, veto }) => ({ id, veto }));
    const v3 = carregar(3).criterios.map(({ id, veto }) => ({ id, veto }));
    expect(v3.slice(0, v2.length)).toEqual(v2);
    expect(v3.slice(v2.length).map((c) => c.id)).toEqual([
      "resposta_automatica",
      "oferta_apos_agradecimento",
      "nao_diz_quem_e",
    ]);
  });

  it("does not count until it is calibrated", () => {
    expect(carregar(3).versao).toBe(3);
    expect(juizCalibrado(3)).toBe(false);
  });
});
