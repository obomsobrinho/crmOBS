// The wall time of the core step of a simulated turn (`duracaoMs`), measured in `rodar`.
import { describe, expect, test, vi } from "vitest";
import { normalizeOutput } from "@/lib/agent";
import type { Modelo } from "../../server/pensar";
import type { Caso } from "./casos";
import { escritorioDeTeste, obsDeFixture } from "./empresas";
import { modeloSeco } from "./modelo-seco";
import { criarMotor } from "./motor";
import { rodarUm } from "./rodar-um";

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

function modeloQueMede(acumulado: { valor: number }, porChamada: number[]): Modelo {
  let i = 0;
  return async () => {
    acumulado.valor += porChamada[i] ?? 0;
    i += 1;
    return {
      output: normalizeOutput({ messages: ["ok"] }),
      usage: { inputTokens: 1000, outputTokens: 100, cachedInputTokens: 0 },
      model: "gpt-5.4-mini",
    };
  };
}

describe("custoMedido do turno (T3B-27)", () => {
  test("the turn cost is the growth of the cumulative measured cost, per turn", async () => {
    const acumulado = { valor: 0 };
    const m = criarMotor({
      empresa: obsDeFixture(),
      modelo: modeloQueMede(acumulado, [0.0042, 0.001]),
      apiKey: "",
      seco: false,
      caso: "T",
      custoMedido: () => acumulado.valor,
    });
    m.cliente("oi");
    const r1 = await m.turno("t1", "2026-12-15 20:21");
    expect(r1.custoUsd).toBeCloseTo(0.0042);
    m.cliente("e aí?");
    const r2 = await m.turno("t2", "2026-12-15 20:22");
    expect(r2.custoUsd).toBeCloseTo(0.001);
    expect(m.custo()).toBeCloseTo(0.0052);
  });

  test("seco still costs 0 even with custoMedido present", async () => {
    const acumulado = { valor: 0 };
    const m = criarMotor({
      empresa: obsDeFixture(),
      modelo: modeloQueMede(acumulado, [0.0042]),
      apiKey: "",
      seco: true,
      caso: "T",
      custoMedido: () => acumulado.valor,
    });
    m.cliente("oi");
    const r = await m.turno("t1", "2026-12-15 20:21");
    expect(r.custoUsd).toBe(0);
    expect(m.custo()).toBe(0);
  });

  test("without custoMedido the estimate by tokens is kept", async () => {
    const acumulado = { valor: 0 };
    const m = criarMotor({
      empresa: obsDeFixture(),
      modelo: modeloQueMede(acumulado, [99]),
      apiKey: "",
      seco: false,
      caso: "T",
    });
    m.cliente("oi");
    const r = await m.turno("t1", "2026-12-15 20:21");
    // 1000 input and 100 output tokens at gpt-5.4-mini prices, not the 99 the fake accumulated.
    expect(r.custoUsd).toBeCloseTo(0.0012);
    expect(m.custo()).toBeCloseTo(0.0012);
  });

  test("rodarUm: a coluna gives each motor its own model port and measured cost", async () => {
    const criadas: { acumulado: { valor: number } }[] = [];
    const caso: Caso = {
      id: "TX",
      titulo: "two motors",
      modelo: true,
      naoCodificado: [],
      async rodar({ motor }) {
        const m1 = motor({ empresa: obsDeFixture() });
        m1.cliente("oi");
        await m1.turno("t1", "2026-12-15 20:21");
        const m2 = motor({ empresa: obsDeFixture() });
        m2.cliente("oi de novo");
        await m2.turno("t1", "2026-12-15 20:21");
      },
    };
    const r = await rodarUm(caso, 1, {
      obs: obsDeFixture(),
      escritorio: escritorioDeTeste(),
      seco: false,
      apiKey: "chave-original",
      coluna: () => {
        const acumulado = { valor: 0 };
        criadas.push({ acumulado });
        return { modelo: modeloQueMede(acumulado, [0.002]), custo: () => acumulado.valor };
      },
    });

    expect(criadas).toHaveLength(2);
    expect(criadas[0]?.acumulado.valor).toBeCloseTo(0.002);
    expect(criadas[1]?.acumulado.valor).toBeCloseTo(0.002);
    expect(r.custoUsd).toBeCloseTo(0.004);
    expect(r.turnos.map((t) => t.custoUsd)).toEqual([expect.closeTo(0.002), expect.closeTo(0.002)]);
  });

  test("rodarUm: coluna is ignored in seco mode, the dry model costs 0", async () => {
    let chamadasDaColuna = 0;
    const caso: Caso = {
      id: "TX",
      titulo: "dry with coluna",
      modelo: true,
      naoCodificado: [],
      async rodar({ motor }) {
        const m = motor({ empresa: obsDeFixture() });
        m.cliente("oi");
        await m.turno("t1", "2026-12-15 20:21");
      },
    };
    const r = await rodarUm(caso, 1, {
      obs: obsDeFixture(),
      escritorio: escritorioDeTeste(),
      seco: true,
      apiKey: "",
      coluna: () => {
        chamadasDaColuna += 1;
        const acumulado = { valor: 0 };
        return { modelo: modeloQueMede(acumulado, [5]), custo: () => acumulado.valor };
      },
    });

    expect(chamadasDaColuna).toBe(0);
    expect(r.custoUsd).toBe(0);
  });
});
