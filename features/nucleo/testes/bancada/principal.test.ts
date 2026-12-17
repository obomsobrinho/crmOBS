// The bench runner (T3B-15): dry runs only (--seco --sem-banco), fake model and fixture companies,
// no network and no database. Every run goes through promptfoo `evaluate` with telemetry, sharing
// and cache off.
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Historico } from "./conjuntos";
import { principal } from "./principal";
import type { Resumo } from "./resumo";

vi.mock("server-only", () => ({}));

type ArquivoDaBancada = {
  modo: string;
  empresa: string;
  k: number;
  teto: number | null;
  totalUsd: number;
  parou: string | null;
  resumo: Resumo;
  comparacao?: { pioraram: { caso: string; antes: string; depois: string }[] };
  rodadas: { caso: string; rodada: number; custoUsd: number; estado: string }[];
};

const temporarios: string[] = [];

function arquivoUnico(rotulo: string): string {
  const caminho = join(tmpdir(), `bancada-${rotulo}-${randomUUID()}.json`);
  temporarios.push(caminho);
  return caminho;
}

function lerArquivo(caminho: string): ArquivoDaBancada {
  return JSON.parse(readFileSync(caminho, "utf8")) as ArquivoDaBancada;
}

beforeEach(() => {
  vi.stubEnv("PROMPTFOO_DISABLE_TELEMETRY", "1");
  vi.stubEnv("PROMPTFOO_DISABLE_SHARING", "true");
  vi.stubEnv("PROMPTFOO_CACHE_ENABLED", "false");
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const caminho of temporarios) rmSync(caminho, { force: true });
  temporarios.length = 0;
});

describe("bench runner (principal, T3B-15)", () => {
  test(
    "dry run without database: 3 cases twice, C19 inconclusive, total 0 and no stop",
    { timeout: 120_000 },
    async () => {
      const saida = arquivoUnico("seco");
      await principal(["--seco", "--sem-banco", "--casos", "C01,C14,C19", "--vezes", "2", "--saida", saida]);

      const arquivo = lerArquivo(saida);
      expect(arquivo.modo).toBe("seco");
      expect(arquivo.k).toBe(2);
      expect(arquivo.teto).toBeNull();
      expect(arquivo.rodadas).toHaveLength(6);
      expect(arquivo.resumo.casos.map((c) => c.caso)).toEqual(["C01", "C14", "C19"]);
      expect(arquivo.resumo.casos.find((c) => c.caso === "C19")?.estado).toBe("inconclusive");
      expect(arquivo.rodadas.filter((r) => r.caso === "C19").every((r) => r.estado === "inconclusive")).toBe(true);
      expect(arquivo.totalUsd).toBe(0);
      expect(arquivo.parou).toBeNull();
    },
  );

  test(
    "cap of 0: no run starts, zero rodadas and a stop sentence",
    { timeout: 120_000 },
    async () => {
      const saida = arquivoUnico("teto-zero");
      await principal(["--seco", "--sem-banco", "--casos", "C14", "--teto", "0", "--saida", saida]);

      const arquivo = lerArquivo(saida);
      expect(arquivo.teto).toBe(0);
      expect(arquivo.rodadas).toHaveLength(0);
      expect(typeof arquivo.parou).toBe("string");
      expect((arquivo.parou ?? "").length).toBeGreaterThan(0);
    },
  );

  test(
    "without --saida: throws and writes nothing",
    { timeout: 120_000 },
    async () => {
      const antes = new Set(readdirSync(tmpdir()).filter((n) => n.startsWith("bancada-")));
      await expect(principal(["--seco", "--sem-banco", "--casos", "C14"])).rejects.toThrow(/--saida/);
      const novos = readdirSync(tmpdir()).filter((n) => n.startsWith("bancada-") && !antes.has(n));
      expect(novos).toEqual([]);
    },
  );

  test(
    "paid run without --teto: throws before any model call and writes nothing",
    { timeout: 120_000 },
    async () => {
      const saida = arquivoUnico("sem-teto");
      await expect(principal(["--casos", "C14", "--saida", saida])).rejects.toThrow(/--teto/);
      expect(existsSync(saida)).toBe(false);
    },
  );

  test(
    "an unreadable --teto never becomes an unlimited cap",
    { timeout: 120_000 },
    async () => {
      const saida = arquivoUnico("teto-invalido");
      await expect(principal(["--casos", "C14", "--teto", "abc", "--saida", saida])).rejects.toThrow(/--teto/);
      await expect(principal(["--seco", "--sem-banco", "--casos", "C14", "--teto", "-1", "--saida", saida])).rejects.toThrow(/--teto/);
      expect(existsSync(saida)).toBe(false);
    },
  );

  test(
    "--sem-banco without --seco: throws and writes nothing",
    { timeout: 120_000 },
    async () => {
      const saida = arquivoUnico("sem-banco-pago");
      await expect(
        principal(["--sem-banco", "--casos", "C14", "--teto", "1", "--saida", saida]),
      ).rejects.toThrow(/--sem-banco/);
      expect(existsSync(saida)).toBe(false);
    },
  );

  test(
    "--base with the first output file: nothing got worse",
    { timeout: 120_000 },
    async () => {
      const primeira = arquivoUnico("base-1");
      await principal(["--seco", "--sem-banco", "--casos", "C14", "--saida", primeira]);

      const segunda = arquivoUnico("base-2");
      await principal(["--seco", "--sem-banco", "--casos", "C14", "--saida", segunda, "--base", primeira]);

      const arquivo = lerArquivo(segunda);
      expect(arquivo.comparacao?.pioraram).toEqual([]);
    },
  );

  test(
    "--historico on a missing file: one entry with k 1 and C14 passed once",
    { timeout: 120_000 },
    async () => {
      const saida = arquivoUnico("historico-saida");
      const historico = arquivoUnico("historico");
      expect(existsSync(historico)).toBe(false);

      await principal(["--seco", "--sem-banco", "--casos", "C14", "--saida", saida, "--historico", historico]);

      const lido = JSON.parse(readFileSync(historico, "utf8")) as Historico;
      expect(lido).toHaveLength(1);
      expect(lido[0]?.k).toBe(1);
      expect(lido[0]?.casos.C14).toEqual({ rodadas: 1, passou: 1 });
    },
  );
});

describe("promptfoo hosts never reached (B3)", () => {
  test("the guard answers a promptfoo host locally and recognizes only promptfoo hosts", async () => {
    const { ehHostDoPromptfoo } = await import("./sem-rede-do-promptfoo");
    expect(ehHostDoPromptfoo("https://r.promptfoo.app/")).toBe(true);
    expect(ehHostDoPromptfoo("https://api.promptfoo.dev/consent")).toBe(true);
    expect(ehHostDoPromptfoo("https://api.openai.com/v1/responses")).toBe(false);
    expect(ehHostDoPromptfoo("https://openrouter.ai/api/v1")).toBe(false);
    const r = await fetch("https://r.promptfoo.app/", { method: "POST", body: "{}" });
    expect(r.status).toBe(204);
  });
});
