// The bench runner (T3B-15): dry runs only (--seco --sem-banco), fake model and fixture companies,
// no network and no database. Every run goes through promptfoo `evaluate` with telemetry, sharing
// and cache off.
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Historico } from "./conjuntos";
import { principal } from "./principal";
import type { Resumo } from "./resumo";

vi.mock("server-only", () => ({}));

type ArquivoDaBancada = {
  modo: string;
  modelo?: string;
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

function casoDaColuna(caso: string, conjunto: "regressao" | "capacidade", estado: Resumo["casos"][number]["estado"]): Resumo["casos"][number] {
  return {
    caso,
    conjunto,
    rodadas: 1,
    passou: estado === "pass" ? 1 : 0,
    falhou: estado === "fail" ? 1 : 0,
    inconclusivo: estado === "inconclusive" ? 1 : 0,
    estado,
    custoUsd: 0.01,
    p95Ms: 100,
    motivos: estado === "pass" ? [] : ["motivo de teste"],
  };
}

function escreverColuna(
  caminho: string,
  o: { modelo: string; empresa: string; k: number; casos: Resumo["casos"]; totalUsd: number },
): void {
  const conjuntos: Resumo["conjuntos"] = (["regressao", "capacidade"] as const)
    .map((conjunto) => {
      const doConjunto = o.casos.filter((c) => c.conjunto === conjunto);
      if (doConjunto.length === 0) return null;
      return {
        conjunto,
        casos: doConjunto.length,
        passaram: doConjunto.filter((c) => c.estado === "pass").length,
        score: doConjunto.filter((c) => c.estado === "pass").length / doConjunto.length,
        naoMedidos: doConjunto.filter((c) => c.estado === "inconclusive").map((c) => c.caso),
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);
  writeFileSync(
    caminho,
    JSON.stringify(
      {
        modo: "pago",
        modelo: o.modelo,
        empresa: o.empresa,
        k: o.k,
        teto: 5,
        totalUsd: o.totalUsd,
        parou: null,
        resumo: { versao: 1, em: "2026-12-17T00:00:00.000Z", k: o.k, casos: o.casos, conjuntos, custoUsd: o.totalUsd },
        rodadas: [],
      },
      null,
      2,
    ),
    "utf8",
  );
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

  test(
    "dry run with --modelo records the id, makes no OpenRouter call, and without it records atual",
    { timeout: 120_000 },
    async () => {
      const anterior = globalThis.fetch;
      const urls: string[] = [];
      globalThis.fetch = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
        urls.push(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url);
        return anterior(entrada, init);
      }) as typeof fetch;
      const saida = arquivoUnico("modelo-seco");
      try {
        await principal(["--seco", "--sem-banco", "--casos", "C14", "--modelo", "vendor/modelo-teste", "--saida", saida]);
      } finally {
        globalThis.fetch = anterior;
      }
      expect(lerArquivo(saida).modelo).toBe("vendor/modelo-teste");
      expect(urls.filter((u) => u.includes("openrouter.ai"))).toEqual([]);

      const saidaAtual = arquivoUnico("modelo-atual");
      await principal(["--seco", "--sem-banco", "--casos", "C14", "--saida", saidaAtual]);
      expect(lerArquivo(saidaAtual).modelo).toBe("atual");
    },
  );

  test("--modelo with --historico throws and writes nothing", async () => {
    const saida = arquivoUnico("modelo-historico");
    const historico = arquivoUnico("modelo-historico-arquivo");
    await expect(
      principal(["--seco", "--sem-banco", "--casos", "C14", "--modelo", "vendor/x", "--historico", historico, "--saida", saida]),
    ).rejects.toThrow(/--modelo/);
    await expect(
      principal(["--seco", "--sem-banco", "--casos", "C14", "--modelo", "vendor/x", "--historico", historico, "--saida", saida]),
    ).rejects.toThrow(/--historico/);
    expect(existsSync(saida)).toBe(false);
    expect(existsSync(historico)).toBe(false);
  });

  test("--colunas prints one table from saved files, with no --saida and no run", async () => {
    const a = arquivoUnico("colunas-a");
    const b = arquivoUnico("colunas-b");
    escreverColuna(a, {
      modelo: "vendor/a",
      empresa: "OBS",
      k: 1,
      totalUsd: 0.01,
      casos: [casoDaColuna("C01", "regressao", "pass"), casoDaColuna("C06", "capacidade", "inconclusive")],
    });
    escreverColuna(b, {
      modelo: "vendor/b",
      empresa: "OBS",
      k: 1,
      totalUsd: 0.02,
      casos: [casoDaColuna("C01", "regressao", "fail"), casoDaColuna("C06", "capacidade", "pass")],
    });

    const saidas: string[] = [];
    const espiar = vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      saidas.push(args.map(String).join(" "));
    });
    try {
      await principal(["--colunas", `${a},${b}`]);
    } finally {
      espiar.mockRestore();
    }

    const texto = saidas.join("\n");
    expect(texto).toContain("| vendor/a | OBS | 1 | 100% (1/1) | 0% (0/1) | C06 | US$ 0.0100 | 100 |");
    expect(texto).toContain("| vendor/b | OBS | 1 | 0% (0/1) | 100% (1/1) | - | US$ 0.0200 | 100 |");
    expect(texto).toContain("| C01 | pass | fail |");
    expect(texto).toContain("| C06 | inconclusive | pass |");
  });

  test("--colunas refuses files with different k or empresa", async () => {
    const a = arquivoUnico("colunas-k-a");
    const b = arquivoUnico("colunas-k-b");
    escreverColuna(a, { modelo: "vendor/a", empresa: "OBS", k: 1, totalUsd: 0.01, casos: [casoDaColuna("C01", "regressao", "pass")] });
    escreverColuna(b, { modelo: "vendor/b", empresa: "OBS", k: 2, totalUsd: 0.01, casos: [casoDaColuna("C01", "regressao", "pass")] });
    await expect(principal(["--colunas", `${a},${b}`])).rejects.toThrow(/k diferentes/);

    const c = arquivoUnico("colunas-empresa-c");
    escreverColuna(c, { modelo: "vendor/c", empresa: "Outra", k: 1, totalUsd: 0.01, casos: [casoDaColuna("C01", "regressao", "pass")] });
    await expect(principal(["--colunas", `${a},${c}`])).rejects.toThrow(/empresas diferentes/);
  });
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

  test("a proposed case runs only by name, outside the regression set and the history", async () => {
    const saida = arquivoUnico("propostos");
    await principal(["--seco", "--sem-banco", "--casos", "C26,C27,C28,C29", "--saida", saida]);
    const casos = lerArquivo(saida).resumo.casos;
    expect(casos.map((c) => c.caso)).toEqual(["C26", "C27", "C28", "C29"]);
    expect(casos.every((c) => c.conjunto === "capacidade" && c.estado !== "inconclusive")).toBe(true);
    await expect(
      principal(["--seco", "--sem-banco", "--casos", "C28", "--saida", saida, "--historico", arquivoUnico("historico-propostos")]),
    ).rejects.toThrow(/proposto/);
  }, 60_000);
});
