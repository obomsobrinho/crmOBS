// Sets and promotion of the bench (T3B-13) with fixed histories: no run, no network.
import { describe, expect, test } from "vitest";
import {
  CAPACIDADE,
  casosDoConjunto,
  conjuntoDe,
  K,
  passouKdeK,
  promover,
  registrar,
} from "./conjuntos";
import type { ExecucaoDoHistorico } from "./conjuntos";

function execucao(
  casos: ExecucaoDoHistorico["casos"],
  em = "2026-12-17T00:00:00.000Z",
): ExecucaoDoHistorico {
  return { em, k: K, casos };
}

function corrida(id: string, rodadas: number, passou: number): ExecucaoDoHistorico {
  return execucao({ [id]: { rodadas, passou } });
}

describe("conjuntos da bancada (T3B-13)", () => {
  test("K and CAPACIDADE are the decided constants; membership follows B6", () => {
    expect(K).toBe(5);
    expect(CAPACIDADE).toEqual(["C06", "C24"]);
    expect(conjuntoDe("C06")).toBe("capacidade");
    expect(conjuntoDe("C24")).toBe("capacidade");
    expect(conjuntoDe("C01")).toBe("regressao");
  });

  test("casosDoConjunto keeps the order of todos", () => {
    const todos = ["C01", "C06", "C24", "C25"];
    expect(casosDoConjunto(todos, "regressao")).toEqual(["C01", "C25"]);
    expect(casosDoConjunto(todos, "capacidade")).toEqual(["C06", "C24"]);
    expect(casosDoConjunto(todos, "todos")).toEqual(["C01", "C06", "C24", "C25"]);
  });

  test("two k of k runs in a row promote", () => {
    const historico = [corrida("C06", 5, 5), corrida("C06", 5, 5)];
    expect(promover(historico)).toEqual(["C06"]);
  });

  test("only one k of k run does not promote", () => {
    expect(promover([corrida("C06", 5, 5)])).toEqual([]);
    expect(promover([])).toEqual([]);
  });

  test("a fail resets the streak", () => {
    const historico = [
      corrida("C06", 5, 5),
      corrida("C06", 5, 4),
      corrida("C06", 5, 5),
    ];
    expect(promover(historico)).toEqual([]);
    expect(promover([...historico, corrida("C06", 5, 5)])).toEqual(["C06"]);
  });

  test("fewer than k runs is not k of k, even with every run passing", () => {
    expect(passouKdeK({ rodadas: 3, passou: 3 })).toBe(false);
    expect(passouKdeK({ rodadas: 5, passou: 5 })).toBe(true);
    expect(passouKdeK({ rodadas: 6, passou: 6 })).toBe(true);
    expect(passouKdeK({ rodadas: 5, passou: 4 })).toBe(false);
    const historico = [corrida("C06", 3, 3), corrida("C06", 3, 3)];
    expect(promover(historico)).toEqual([]);
  });

  test("a bench run without the case neither extends nor breaks its streak", () => {
    const historico = [
      corrida("C06", 5, 5),
      corrida("C01", 5, 5),
      corrida("C06", 5, 5),
    ];
    expect(promover(historico)).toEqual(["C06"]);
  });

  test("registrar returns a new array and does not mutate the input", () => {
    const entrada = [corrida("C06", 5, 5)];
    const nova = corrida("C06", 5, 4);
    const resultado = registrar(entrada, nova);
    expect(resultado).not.toBe(entrada);
    expect(entrada).toEqual([corrida("C06", 5, 5)]);
    expect(entrada).toHaveLength(1);
    expect(resultado).toHaveLength(2);
    expect(resultado[1]).toBe(nova);
  });
});
