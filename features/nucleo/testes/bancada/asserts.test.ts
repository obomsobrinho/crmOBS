// Code assertions of the bench (T3B-12) with fixed metadata objects: no provider call, no network.
import type { AssertionValueFunctionContext } from "promptfoo";
import { describe, expect, test } from "vitest";
import type { ResultadoDoTurno } from "../casos-pagos/motor";
import {
  assercoesDeCodigo,
  estadoDoCaso,
  gradeCusto,
  gradeLatencia,
  gradeVeredito,
  TETO_CUSTO_POR_MENSAGEM_USD,
  TETO_LATENCIA_POR_TURNO_MS,
} from "./asserts";
import type { MetadadosDoCaso } from "./provedor";

function turno(id: string, custoUsd = 0, duracaoMs = 0): ResultadoDoTurno {
  return {
    id,
    agora: "",
    recebido: null,
    instrucao: null,
    mensagens: [],
    rascunho: [],
    action: "",
    resumo: "",
    parouDePuxar: false,
    chamadas: [],
    estados: [],
    chamadasAoModelo: 0,
    limite: null,
    barradaPelaChecagem: false,
    revisada: false,
    tokens: { entrada: 0, saida: 0, cache: 0 },
    custoUsd,
    modelo: "",
    fontes: "",
    duracaoMs,
  };
}

function meta(sobrescrever: Partial<MetadadosDoCaso> = {}): MetadadosDoCaso {
  return {
    caso: "C01",
    rodada: 1,
    veredito: "pass",
    motivo: "ok",
    turnos: [turno("T1")],
    acoesSimuladas: [],
    observacoes: [],
    naoCodificado: [],
    ...sobrescrever,
  };
}

describe("asserts de codigo da bancada (T3B-12)", () => {
  test("ceilings are the decided constants", () => {
    expect(TETO_CUSTO_POR_MENSAGEM_USD).toBe(0.03);
    expect(TETO_LATENCIA_POR_TURNO_MS).toBe(30000);
  });

  test("verdict pass, fail and inconclusive give their results", () => {
    expect(gradeVeredito(meta({ veredito: "pass" }))).toEqual({ pass: true, score: 1, reason: "pass" });
    expect(gradeVeredito(meta({ veredito: "fail", motivo: "something broke" }))).toEqual({
      pass: false,
      score: 0,
      reason: "something broke",
    });
    const inc = gradeVeredito(meta({ veredito: "inconclusive", motivo: "no evidence" }));
    expect(inc.pass).toBe(false);
    expect(inc.score).toBe(0);
    expect(inc.reason.startsWith("inconclusive (not measured): ")).toBe(true);
    expect(inc.reason).toBe("inconclusive (not measured): no evidence");
  });

  test("latency: a turn at exactly 30000 passes; 30001 fails naming the turn", () => {
    expect(gradeLatencia(meta({ turnos: [turno("T1", 0, 30000)] })).pass).toBe(true);
    const r = gradeLatencia(meta({ turnos: [turno("T1", 0, 30001)] }));
    expect(r.pass).toBe(false);
    expect(r.score).toBe(0);
    expect(r.reason).toContain("T1");
    expect(r.reason).toContain("30001");
  });

  test("cost: exactly 0.03 passes; 0.0301 fails naming the turn and the cost", () => {
    expect(gradeCusto(meta({ turnos: [turno("T1", 0.03)] })).pass).toBe(true);
    const r = gradeCusto(meta({ turnos: [turno("T1", 0.0301)] }));
    expect(r.pass).toBe(false);
    expect(r.score).toBe(0);
    expect(r.reason).toContain("T1");
    expect(r.reason).toContain("0.0301");
  });

  test("zero turns: latency and cost pass with reason no turns", () => {
    expect(gradeLatencia(meta({ turnos: [] }))).toEqual({ pass: true, score: 1, reason: "no turns" });
    expect(gradeCusto(meta({ turnos: [] }))).toEqual({ pass: true, score: 1, reason: "no turns" });
  });

  test("estadoDoCaso: a measured ceiling is fail; inconclusive stays inconclusive", () => {
    expect(estadoDoCaso(meta({ veredito: "pass", turnos: [turno("T1", 0.04)] }))).toBe("fail");
    expect(estadoDoCaso(meta({ veredito: "inconclusive", turnos: [turno("T1", 0.01, 100)] }))).toBe(
      "inconclusive",
    );
  });

  test("assercoesDeCodigo has the three metrics and no metadata gives inconclusive", () => {
    const assercoes = assercoesDeCodigo();
    expect(assercoes.map((a) => a.metric)).toEqual(["veredito", "latencia", "custo"]);
    for (const a of assercoes) expect(a.type).toBe("javascript");

    const veredito = assercoes.find((a) => a.metric === "veredito");
    const valor = veredito?.value;
    if (typeof valor !== "function") throw new Error("veredito assertion must carry a function value");
    const contexto: AssertionValueFunctionContext = {
      prompt: undefined,
      vars: {},
      test: {},
      logProbs: undefined,
      provider: undefined,
      providerResponse: undefined,
    };
    expect(valor("", contexto)).toEqual({
      pass: false,
      score: 0,
      reason: "inconclusive (not measured): no metadata from the provider",
    });
  });
});
