// What the live agent reads of the agenda (docs/plano-financeiro-servico-unico.md, section 2): the
// same three fields as before, only services of the agenda, never a price.
import { describe, expect, it } from "vitest";
import { lerAgendaDoTenant } from "./agenda-leitura";
import type { Supa } from "@/lib/supabase/tipos";

function falso(linhas: Record<string, unknown>[]) {
  const pedidos: { tabela: string; colunas?: string; filtros: [string, unknown][] }[] = [];
  const supabase = {
    from(tabela: string) {
      const pedido: (typeof pedidos)[number] = { tabela, filtros: [] };
      pedidos.push(pedido);
      const q = {
        select: (colunas: string) => ((pedido.colunas = colunas), q),
        eq: (c: string, v: unknown) => (pedido.filtros.push([c, v]), q),
        order: () => q,
        limit: () => Promise.resolve({ data: linhas, error: null }),
        maybeSingle: () => Promise.resolve({ data: { agenda_config: { ativa: true } }, error: null }),
      };
      return q;
    },
  };
  // eslint-disable-next-line no-restricted-syntax -- a test double of the two calls the reading makes
  return { supabase: supabase as unknown as Supa, pedidos };
}

describe("lerAgendaDoTenant", () => {
  it("asks only for the agenda's active services, without the price", async () => {
    const { supabase, pedidos } = falso([{ id: 1, nome: "Corte", duracao_min: 30 }]);
    const agenda = await lerAgendaDoTenant(supabase, "empresa");
    const servicos = pedidos.find((p) => p.tabela === "agenda_servicos")!;
    expect(servicos.colunas).toBe("id, nome, duracao_min");
    expect(servicos.filtros).toEqual([["client_id", "empresa"], ["ativo", true], ["na_agenda", true]]);
    expect(agenda!.servicos).toEqual([{ id: 1, nome: "Corte", duracaoMin: 30 }]);
  });

  it("never invents a duration", async () => {
    const { supabase } = falso([{ id: 1, nome: "Sem duração", duracao_min: null }]);
    expect((await lerAgendaDoTenant(supabase, "empresa"))!.servicos).toEqual([]);
  });
});
