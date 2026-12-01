import fs from "node:fs";
import { test, expect } from "@playwright/test";
import { liberadoParaOAgente, liberadosDaLigacao, quemPodeUsarValido } from "../lib/acesso-do-agente";
import { TABELAS_DO_CLIENTE } from "../lib/admin-purga";

// QUEM PODE USAR CADA DOCUMENTO E MÍDIA (01/12/2026, lib/acesso-do-agente.ts; plano
// docs/plano-agentes-por-campanha.md, seção 4.2). Regra pura; o SQL de
// `match_knowledge_chunks_do_agente` repete a mesma (conferido pelo texto da migração).

const PADRAO = "aaaaaaaa-0000-0000-0000-000000000001";
const CHALES = "aaaaaaaa-0000-0000-0000-000000000002";
const OUTRO = "aaaaaaaa-0000-0000-0000-000000000003";

test.describe("Acesso por agente (puro)", () => {
  test("tudo o que existia (todos_os_agentes true, nulo ou ausente) vale para qualquer agente", () => {
    for (const todos of [true, null, undefined]) {
      expect(liberadoParaOAgente({ todos, liberados: [] }, null)).toBe(true);
      expect(liberadoParaOAgente({ todos, liberados: [] }, CHALES)).toBe(true);
    }
  });

  test("só estes: o agente extra listado usa, outro agente não", () => {
    const item = { todos: false, liberados: [{ agenteId: CHALES, padrao: false }] };
    expect(liberadoParaOAgente(item, CHALES)).toBe(true);
    expect(liberadoParaOAgente(item, OUTRO)).toBe(false);
  });

  test("o padrão respeita a restrição: fora da lista, o padrão (agenteId null) não usa", () => {
    const soChales = { todos: false, liberados: [{ agenteId: CHALES, padrao: false }] };
    expect(liberadoParaOAgente(soChales, null)).toBe(false);
    const comPadrao = { todos: false, liberados: [{ agenteId: PADRAO, padrao: true }] };
    expect(liberadoParaOAgente(comPadrao, null)).toBe(true);
    expect(liberadoParaOAgente(comPadrao, CHALES)).toBe(false);
  });

  test("restrito sem ninguém na lista: nenhum agente usa", () => {
    expect(liberadoParaOAgente({ todos: false, liberados: [] }, null)).toBe(false);
    expect(liberadoParaOAgente({ todos: false, liberados: [] }, CHALES)).toBe(false);
  });

  test("a ligação do PostgREST vira a lista, com a marca de padrão do agente", () => {
    expect(
      liberadosDaLigacao([
        { agente_id: PADRAO, agentes: { padrao: true } },
        { agente_id: CHALES, agentes: { padrao: false } },
        { agente_id: OUTRO, agentes: null },
      ])
    ).toEqual([
      { agenteId: PADRAO, padrao: true },
      { agenteId: CHALES, padrao: false },
      { agenteId: OUTRO, padrao: false },
    ]);
    expect(liberadosDaLigacao(null)).toEqual([]);
  });

  test("o que a tela grava: todos, só estes da empresa; nenhum ou de fora é recusado", () => {
    const daEmpresa = [PADRAO, CHALES];
    expect(quemPodeUsarValido({ todos: true }, daEmpresa)).toEqual({ ok: true, valor: { todos: true } });
    expect(quemPodeUsarValido({ todos: false, agentes: [CHALES, CHALES] }, daEmpresa)).toEqual({
      ok: true,
      valor: { todos: false, agentes: [CHALES] },
    });
    expect(quemPodeUsarValido({ todos: false, agentes: [] }, daEmpresa)).toEqual({ ok: false, motivo: "nenhum" });
    expect(quemPodeUsarValido({ todos: false, agentes: [OUTRO] }, daEmpresa)).toEqual({ ok: false, motivo: "de_fora" });
  });

  test("as tabelas de ligação saem no Apagar de vez, antes do documento, da mídia e do agente", () => {
    const pos = (t: string) => TABELAS_DO_CLIENTE.indexOf(t as (typeof TABELAS_DO_CLIENTE)[number]);
    for (const t of ["knowledge_documento_agentes", "agent_midia_agentes"]) {
      expect(pos(t)).toBeGreaterThanOrEqual(0);
      expect(pos(t)).toBeLessThan(pos("knowledge_documents"));
      expect(pos(t)).toBeLessThan(pos("agent_midias"));
      expect(pos(t)).toBeLessThan(pos("agentes"));
    }
  });

  test("o SQL da busca do agente repete a regra: todos, ou a ligação do agente (nulo = o padrão)", () => {
    const sql = fs.readFileSync("supabase/migrations/20261201182118_acesso_por_agente.sql", "utf8");
    expect(sql).toContain("d.todos_os_agentes");
    expect(sql).toMatch(/coalesce\(\s*p_agente_id,\s*\(select a\.id from public\.agentes a where a\.client_id = p_client_id and a\.padrao\)/);
    // A função de hoje fica intacta: o turno só chama a nova com documento restrito.
    expect(sql).not.toMatch(/create or replace function public\.match_knowledge_chunks\(/i);
    expect(sql).toMatch(/default true/);
  });
});
