// O7 and section 9: the AI side never reads the money nor the service price.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function arquivos(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    const caminho = `${pasta}/${e.name}`;
    if (e.isDirectory()) return e.name === "testes" ? [] : arquivos(caminho);
    return /\.(ts|tsx)$/.test(e.name) && !e.name.endsWith(".test.ts") ? [caminho] : [];
  });
}

/** The agent: the core, the prompt and model modules, and what they read the agenda through. */
const DA_IA = [
  ...arquivos("features/nucleo"),
  ...readdirSync("lib")
    .filter((n) => /^(agent|agente|agentes|rag|guardrail|turno|agenda)[-.]?[a-z-]*\.ts$/.test(n) && !n.endsWith(".test.ts"))
    .map((n) => `lib/${n}`),
];

describe("the AI never reads the Financeiro", () => {
  it("covers the core and the prompt modules", () => {
    expect(DA_IA).toContain("lib/agent.ts");
    expect(DA_IA).toContain("lib/agenda-leitura.ts");
    expect(DA_IA.some((a) => a.startsWith("features/nucleo/server/"))).toBe(true);
  });
  it("no financeiro_* table or function, and no service price", () => {
    const culpados = DA_IA.filter((a) => {
      const t = readFileSync(a, "utf8");
      if (/financeiro_|@\/lib\/financeiro|features\/financeiro/i.test(t)) return true;
      // Any read of the services table that asks for the price (or for every column).
      return [...t.matchAll(/agenda_servicos[\s\S]{0,300}/g)].some(
        (m) => /\bpreco\b/.test(m[0]) || /select\(\s*["']\*["']/.test(m[0]),
      );
    });
    expect(culpados).toEqual([]);
  });
});
