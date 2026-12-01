import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";

// O TONY IDÊNTICO contra a linha real da OBS (27/11/2026, docs/plano-agentes-por-campanha.md,
// seção 8). Vários agentes por empresa não podem mudar um byte do prompt do agente padrão: o
// script monta o prompt da linha real de `clients` pelo caminho antigo (congelado em
// `scripts/ensaio/tony-real.ts`) e pelo caminho do turno de hoje (`personaDoAgente`), com e sem
// agenda, e compara os md5. Só leitura; o texto nunca sai do banco. O md5 de 27/11/2026 está no
// ADR docs/adr/2026-11-27-agent-as-entity-default-stays-in-clients.md (ele muda quando o dono
// edita o agente; o que este teste prova é antes = depois).

test("o prompt do agente padrão da OBS é o mesmo pelo caminho antigo e pelo novo", () => {
  let saida: string;
  try {
    saida = execFileSync(process.execPath, ["scripts/conferir-tony.mjs"], { cwd: process.cwd(), encoding: "utf8", timeout: 60_000 });
  } catch (e) {
    const out = e && typeof e === "object" && "stdout" in e ? String(e.stdout) : String(e);
    throw new Error(`o Tony mudou ou não foi lido: ${out}`);
  }
  const r = JSON.parse(saida.trim().split("\n").pop() ?? "{}");
  expect(r.ok).toBe(true);
  expect(r.depois).toEqual({ semAgenda: r.antes.semAgenda, comAgenda: r.antes.comAgenda });
});
