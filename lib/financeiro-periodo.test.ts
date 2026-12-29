import { describe, expect, it } from "vitest";
import {
  anteriorDe, colunasDoGrafico, janelaDoGrafico, noPeriodo, periodoDe, periodoLivre, porMes, rotuloDoPeriodo, vizinho,
} from "./financeiro-periodo";

const HOJE = "2026-12-29"; // a Tuesday

describe("the period of the Financeiro", () => {
  it("day, week from Monday to Sunday and calendar month", () => {
    expect(periodoDe("dia", HOJE)).toMatchObject({ de: HOJE, ate: HOJE });
    expect(periodoDe("semana", HOJE)).toMatchObject({ de: "2026-12-28", ate: "2027-01-03" });
    expect(periodoDe("semana", "2027-01-03")).toMatchObject({ de: "2026-12-28", ate: "2027-01-03" });
    expect(periodoDe("mes", "2028-02-10")).toMatchObject({ de: "2028-02-01", ate: "2028-02-29" });
  });

  it("the arrows walk whole periods, month ends included", () => {
    expect(vizinho(periodoDe("mes", "2027-01-31"), 1)).toMatchObject({ de: "2027-02-01", ate: "2027-02-28" });
    expect(vizinho(periodoDe("mes", "2027-01-31"), -1)).toMatchObject({ de: "2026-12-01", ate: "2026-12-31" });
    expect(vizinho(periodoDe("semana", HOJE), -1)).toMatchObject({ de: "2026-12-21", ate: "2026-12-27" });
  });

  it("a chosen range comes in order and at most a year long", () => {
    expect(periodoLivre("2026-12-10", "2026-12-01")).toMatchObject({ de: "2026-12-01", ate: "2026-12-10" });
    expect(periodoLivre("2020-01-01", HOJE)).toMatchObject({ de: "2025-12-29", ate: HOJE });
  });

  it("a running period is compared only with the days already lived", () => {
    expect(anteriorDe(periodoDe("mes", "2026-12-05"), "2026-12-05")).toEqual({ de: "2026-11-01", ate: "2026-11-05" });
    // The 31st has no pair in November: the whole month before.
    expect(anteriorDe(periodoDe("mes", "2026-12-31"), "2026-12-31")).toEqual({ de: "2026-11-01", ate: "2026-11-30" });
    expect(anteriorDe(periodoDe("mes", "2026-10-05"), HOJE)).toEqual({ de: "2026-09-01", ate: "2026-09-30" });
    expect(anteriorDe(periodoDe("dia", HOJE), HOJE)).toEqual({ de: "2026-12-22", ate: "2026-12-22" });
    expect(anteriorDe(periodoDe("semana", HOJE), HOJE)).toEqual({ de: "2026-12-21", ate: "2026-12-22" });
  });

  it("the chart: a day inside its week, days up to two months, months after", () => {
    expect(janelaDoGrafico(periodoDe("dia", HOJE))).toEqual({ de: "2026-12-28", ate: "2027-01-03" });
    expect(colunasDoGrafico(periodoDe("mes", HOJE))).toHaveLength(31);
    const ano = periodoLivre("2026-01-10", HOJE);
    expect(porMes(ano)).toBe(true);
    expect(colunasDoGrafico(ano)).toHaveLength(12);
    expect(porMes(periodoLivre("2026-10-01", "2026-12-01"))).toBe(false);
  });

  it("the sentences", () => {
    expect(rotuloDoPeriodo(periodoDe("dia", HOJE), HOJE)).toBe("Hoje, terça");
    expect(rotuloDoPeriodo(periodoDe("dia", "2026-12-28"), HOJE)).toBe("segunda, 28/12");
    expect(rotuloDoPeriodo(periodoDe("mes", HOJE), HOJE)).toBe("dezembro de 2026");
    expect(noPeriodo(periodoDe("semana", "2026-12-21"), HOJE)).toBe("de 21/12 a 27/12");
    expect(noPeriodo(periodoDe("dia", HOJE), HOJE)).toBe("hoje");
  });
});
