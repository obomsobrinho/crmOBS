// Dry run of the promptfoo provider: fake model, fixture companies, no network and no database.
import { describe, expect, test, vi } from "vitest";
import { escritorioDeTeste, obsDeFixture } from "../casos-pagos/empresas";
import type { AmbienteDaRodada } from "../casos-pagos/rodar-um";
import { criarProvedor, type MetadadosDoCaso } from "./provedor";

vi.mock("server-only", () => ({}));

function ambienteSeco(): AmbienteDaRodada {
  return { obs: obsDeFixture(), escritorio: escritorioDeTeste(), seco: true, apiKey: "" };
}

async function chamar(vars: Record<string, string | number>) {
  const provedor = criarProvedor(ambienteSeco());
  return provedor("", { prompt: { raw: "", label: "" }, vars });
}

describe("promptfoo provider (provedor)", () => {
  // C14 grades only the fixed media-failure texts (casos.ts): it drives no motor, so it has no turns and
  // the output is "" by the no-turns rule. The "[" block format is asserted with C01 below, which does
  // drive the motor (and still costs 0 in dry mode).
  test("C14: pass, cost 0, no turns and empty output in dry mode", async () => {
    const r = await chamar({ caso: "C14" });
    const meta = r.metadata as MetadadosDoCaso;
    expect(meta.veredito).toBe("pass");
    expect(meta.caso).toBe("C14");
    expect(meta.rodada).toBe(1);
    expect(r.cost).toBe(0);
    expect(meta.turnos).toEqual([]);
    expect(r.output).toBe("");
    for (const t of meta.turnos) {
      expect(r.output).toContain(`[${t.id}]`);
      expect(typeof t.duracaoMs).toBe("number");
    }
  });

  test("a case with turns: output is one [id] block per turn and every turn has a numeric duracaoMs", async () => {
    const r = await chamar({ caso: "C01" });
    const meta = r.metadata as MetadadosDoCaso;
    expect(r.cost).toBe(0);
    expect(meta.turnos.length).toBeGreaterThan(0);
    expect(r.output).toMatch(/^\[/);
    expect(r.output).toBe(meta.turnos.map((t) => `[${t.id}] ${t.mensagens.join("\n")}`).join("\n\n"));
    for (const t of meta.turnos) {
      expect(r.output).toContain(`[${t.id}]`);
      expect(typeof t.duracaoMs).toBe("number");
    }
  });

  test("c19 in lowercase with rodada as a string: inconclusive and rodada 2", async () => {
    const r = await chamar({ caso: "c19", rodada: "2" });
    const meta = r.metadata as MetadadosDoCaso;
    expect(meta.veredito).toBe("inconclusive");
    expect(meta.caso).toBe("C19");
    expect(meta.rodada).toBe(2);
  });

  test("C99: error names the id and there is no metadata", async () => {
    const r = await chamar({ caso: "C99" });
    expect(r.error).toContain("C99");
    expect(r.metadata).toBeUndefined();
  });
});
