// Summary and baseline comparison of the bench (T3B-14) with fixed entries: no run, no network.
import { describe, expect, test } from "vitest";
import { comparar, resumir, tabelaDoResumo } from "./resumo";
import type { EntradaDoResumo } from "./resumo";

function entrada(
  sobrescrever: Partial<EntradaDoResumo> & Pick<EntradaDoResumo, "caso">,
): EntradaDoResumo {
  return {
    rodada: 1,
    estado: "pass",
    motivo: "ok",
    custoUsd: 0,
    duracoesMs: [],
    ...sobrescrever,
  };
}

describe("resumo da bancada (T3B-14)", () => {
  test("three passing runs pass the case; a failed run fails it, per set", () => {
    const r = resumir(
      [
        entrada({ caso: "C01", rodada: 1 }),
        entrada({ caso: "C01", rodada: 2 }),
        entrada({ caso: "C01", rodada: 3 }),
        entrada({ caso: "C06", rodada: 1, estado: "fail", motivo: "broke" }),
      ],
      { em: "2026-12-17T00:00:00.000Z", k: 3 },
    );

    expect(r.versao).toBe(1);
    expect(r.em).toBe("2026-12-17T00:00:00.000Z");
    expect(r.k).toBe(3);
    expect(r.casos.map((c) => c.caso)).toEqual(["C01", "C06"]);

    const c01 = r.casos[0];
    expect(c01?.conjunto).toBe("regressao");
    expect(c01?.rodadas).toBe(3);
    expect(c01?.passou).toBe(3);
    expect(c01?.falhou).toBe(0);
    expect(c01?.inconclusivo).toBe(0);
    expect(c01?.estado).toBe("pass");
    expect(c01?.motivos).toEqual([]);

    const c06 = r.casos[1];
    expect(c06?.conjunto).toBe("capacidade");
    expect(c06?.estado).toBe("fail");
    expect(c06?.motivos).toEqual(["broke"]);

    expect(r.conjuntos.map((c) => c.conjunto)).toEqual([
      "regressao",
      "capacidade",
    ]);
    expect(r.conjuntos[0]?.score).toBe(1);
    expect(r.conjuntos[1]?.score).toBe(0);
  });

  test("one pass and one inconclusive run is inconclusive and counts in the denominator", () => {
    const r = resumir(
      [
        entrada({ caso: "C01", rodada: 1 }),
        entrada({
          caso: "C01",
          rodada: 2,
          estado: "inconclusive",
          motivo: "no evidence",
        }),
        entrada({ caso: "C01", rodada: 3, estado: "inconclusive", motivo: "no evidence" }),
        entrada({ caso: "C02", rodada: 1 }),
      ],
      { em: "2026-12-17T00:00:00.000Z", k: 2 },
    );

    const c01 = r.casos[0];
    expect(c01?.estado).toBe("inconclusive");
    expect(c01?.passou).toBe(1);
    expect(c01?.inconclusivo).toBe(2);
    expect(c01?.motivos).toEqual(["no evidence"]);

    const regressao = r.conjuntos.find((c) => c.conjunto === "regressao");
    expect(regressao?.casos).toBe(2);
    expect(regressao?.passaram).toBe(1);
    expect(regressao?.score).toBe(0.5);
    expect(regressao?.naoMedidos).toEqual(["C01"]);
  });

  test("p95 is nearest-rank over every duration of the case; no durations gives null", () => {
    const duracoes = Array.from({ length: 20 }, (_, i) => (i + 1) * 100);
    const r = resumir(
      [
        entrada({ caso: "C01", rodada: 1, duracoesMs: duracoes }),
        entrada({ caso: "C02", rodada: 1, duracoesMs: [] }),
      ],
      { em: "2026-12-17T00:00:00.000Z", k: 1 },
    );

    expect(r.casos[0]?.p95Ms).toBe(1900);
    expect(r.casos[1]?.p95Ms).toBeNull();
  });

  test("comparar flags only regressao cases that went down and computes the deltas", () => {
    const base = resumir(
      [entrada({ caso: "C01" }), entrada({ caso: "C06" })],
      { em: "2026-12-16T00:00:00.000Z", k: 1 },
    );
    const atual = resumir(
      [
        entrada({ caso: "C01", estado: "inconclusive", motivo: "no evidence" }),
        entrada({ caso: "C06", estado: "fail", motivo: "broke" }),
        entrada({ caso: "C02" }),
      ],
      { em: "2026-12-17T00:00:00.000Z", k: 1 },
    );

    const comparacao = comparar(atual, base);

    expect(comparacao.pioraram).toEqual([
      { caso: "C01", antes: "pass", depois: "inconclusive" },
    ]);
    expect(comparacao.deltaScore.regressao).toBeCloseTo(-0.5);
    expect(comparacao.deltaScore.capacidade).toBeCloseTo(-1);
    expect(comparacao.semBase).toEqual(["C02"]);
  });

  test("tabelaDoResumo shows the header, the formatted cost and the WORSE line", () => {
    const base = resumir([entrada({ caso: "C01" })], {
      em: "2026-12-16T00:00:00.000Z",
      k: 1,
    });
    const atual = resumir(
      [
        entrada({
          caso: "C01",
          estado: "fail",
          motivo: "broke | leaked",
          custoUsd: 0.0123,
          duracoesMs: [100],
        }),
        entrada({ caso: "C02", estado: "inconclusive", motivo: "no evidence" }),
      ],
      { em: "2026-12-17T00:00:00.000Z", k: 1 },
    );

    const tabela = tabelaDoResumo(atual, comparar(atual, base));

    expect(tabela).toContain(
      "| case | set | runs | pass | fail | inconclusive | pass^k | cost | p95 ms | why |",
    );
    expect(tabela).toContain("US$ 0.0123");
    expect(tabela).toContain("WORSE C01: pass -> fail");
    expect(tabela).toContain("broke / leaked");
    expect(tabela).toContain("regressao: 0/2 (0%) not measured: C02");
    expect(tabela).toContain("delta regressao: -100 percentage points");
  });
});
