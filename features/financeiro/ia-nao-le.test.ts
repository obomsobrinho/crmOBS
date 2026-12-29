// O7 and section 9: the AI side never reads the money (prices are `agenda_servicos.preco`, never in the
// reading of the agent: lib/agenda-leitura.test.ts).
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
  it("no financeiro_* table or function", () => {
    const culpados = DA_IA.filter((a) => /financeiro_|@\/lib\/financeiro|features\/financeiro/i.test(readFileSync(a, "utf8")));
    expect(culpados).toEqual([]);
  });
});
