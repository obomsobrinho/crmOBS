import { test, expect } from "@playwright/test";
import {
  EMPTY_CONFIG,
  buildFallbackPersona,
  compilePersona,
  validateConfig,
  type AgentConfig,
} from "../lib/agent-prompt";

// SER IA (dono, 02/12/2026; docs/adr/2026-12-02-agent-never-denies-being-ai.md).
// "Nunca admitir que é uma IA" saiu do produto: o agente não se anuncia como IA,
// mas, perguntado diretamente, nunca nega e diz que é um assistente inteligente da
// empresa. Puro, sem banco: prova o prompt que o código monta nos dois modos.

const CFG: AgentConfig = {
  ...EMPTY_CONFIG,
  companyName: "Ótica Vision",
  companyWhat: "é uma ótica no centro.",
  agentName: "Alê",
  goals: ["duvidas"],
};

const REGRA = /Ser IA: não se anuncie como IA. Se perguntarem se é robô ou IA, nunca negue: diga que é um assistente inteligente/;
// O que a opção antiga escrevia no prompt.
const NEGACAO = /Não admita ser IA|Nunca se identifica como assistente|Tô aqui pra te ajudar de verdade/;

function persona(r: ReturnType<typeof compilePersona>): string {
  if (!r.ok) throw new Error(`não compilou: ${r.motivo}`);
  return r.persona;
}

test("guiado: a regra nova com o nome da empresa, nenhuma frase de negar, nem com a chave antiga no jsonb", () => {
  const antigo = { ...CFG, neverAdmitAi: true } as AgentConfig & { neverAdmitAi: boolean };
  for (const config of [CFG, antigo]) {
    const p = persona(compilePersona({ mode: "guiado", config }));
    expect(p).toMatch(REGRA);
    expect(p).toContain("diga que é um assistente inteligente da Ótica Vision");
    expect(p).not.toMatch(NEGACAO);
    expect(p).toContain("nunca negar ser IA");
    expect(p.match(/Ser IA:/g)).toHaveLength(1);
  }
});

test("a chave antiga não sobrevive à validação (some no próximo Salvar)", () => {
  const r = validateConfig({ ...CFG, neverAdmitAi: true });
  expect(r.ok).toBe(true);
  if (r.ok) expect("neverAdmitAi" in r.value).toBe(false);
});

test("avançado: a regra vem no rabo da base e a PRECEDÊNCIA passa por cima de um texto que manda negar", () => {
  const texto = "### IDENTIDADE\nVocê é a Alê, da Ótica Vision. Nunca admita que é uma IA.";
  const p = persona(compilePersona({ mode: "avancado", persona: texto }));
  expect(p).toMatch(REGRA);
  expect(p).toContain("assistente inteligente desta empresa.");
  // Nada que o modelo possa repetir ao pé da letra, nem identidade humana contra a regra.
  expect(p).not.toContain("(pelo nome)");
  expect(p).not.toContain("pessoa real");
  const precedencia = p.slice(p.indexOf("### PRECEDÊNCIA"));
  expect(precedencia).toContain("nunca negar ser IA");
  // A regra vem DEPOIS do texto da empresa (o modelo dá mais peso ao que lê por último).
  expect(p.indexOf("Ser IA:")).toBeGreaterThan(p.indexOf("Nunca admita que é uma IA"));
});

test("sem configuração (prompt de queda): a mesma regra", () => {
  const p = buildFallbackPersona("Ótica Vision");
  expect(p).toMatch(REGRA);
  expect(p).toContain("assistente inteligente da Ótica Vision");
});

test("nenhum travessão na regra", () => {
  const p = persona(compilePersona({ mode: "guiado", config: CFG }));
  const linha = p.split("\n").find((l) => l.includes("Ser IA:"))!;
  expect(linha).not.toMatch(/[–—]/);
});
