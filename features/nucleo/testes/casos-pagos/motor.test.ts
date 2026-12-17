// The wall time of the core step of a simulated turn (`duracaoMs`), measured in `rodar`.
import { describe, expect, test, vi } from "vitest";
import type { Modelo } from "../../server/pensar";
import { obsDeFixture } from "./empresas";
import { modeloSeco } from "./modelo-seco";
import { criarMotor } from "./motor";

vi.mock("server-only", () => ({}));

const modeloLento: Modelo = async (p) => {
  await new Promise((resolve) => setTimeout(resolve, 60));
  return modeloSeco(p);
};

describe("duracaoMs do turno", () => {
  test("a model that waits 60 ms: duracaoMs is an integer >= 60", async () => {
    const m = criarMotor({ empresa: obsDeFixture(), modelo: modeloLento, apiKey: "", seco: true, caso: "T" });
    m.cliente("oi");
    const r = await m.turno("t1", "2026-12-15 20:21");
    expect(Number.isInteger(r.duracaoMs)).toBe(true);
    expect(r.duracaoMs).toBeGreaterThanOrEqual(60);
  });

  test("the plain dry model: duracaoMs is a finite number >= 0", async () => {
    const m = criarMotor({ empresa: obsDeFixture(), modelo: modeloSeco, apiKey: "", seco: true, caso: "T" });
    m.cliente("oi");
    const r = await m.turno("t1", "2026-12-15 20:21");
    expect(Number.isFinite(r.duracaoMs)).toBe(true);
    expect(r.duracaoMs).toBeGreaterThanOrEqual(0);
  });
});
