// What `PUT /api/agenda/config` does: only the rules and the funnel column, and no turning the
// agenda on without a service in it (read from the database). The services have their own routes.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUT } from "@/app/api/agenda/config/route";
import { SEM_SERVICO_PARA_LIGAR } from "@/lib/agenda";

const banco = vi.hoisted(() => ({
  chamadas: [] as { fn: string; args: unknown }[],
  escritas: [] as unknown[],
  servicos: [] as unknown[],
  falha: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rota", async (original) => ({
  ...(await original<typeof import("@/lib/rota")>()),
  sessaoDaRota: async () => ({ mine: { id: "empresa" } }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from() {
      const q = {
        select: () => q,
        eq: () => q,
        limit: () => q,
        update: (v: unknown) => (banco.escritas.push(v), q),
        maybeSingle: async () => ({ data: null, error: null }),
        then: (ok: (r: unknown) => unknown) =>
          Promise.resolve({ data: banco.servicos, error: banco.falha ? { message: "caiu" } : null }).then(ok),
      };
      return q;
    },
    async rpc(fn: string, args: unknown) {
      banco.chamadas.push({ fn, args });
      return { data: null, error: null };
    },
  }),
}));

async function salvar(corpo: unknown) {
  const r = await PUT(new Request("http://app.test/api/agenda/config", { method: "PUT", body: JSON.stringify(corpo) }));
  return { status: r.status, corpo: (await r.json()) as { error?: string; config?: { ativa: boolean } } };
}

beforeEach(() => {
  banco.chamadas = [];
  banco.escritas = [];
  banco.servicos = [];
  banco.falha = false;
});

describe("saving the agenda settings", () => {
  it("writes only the rules and the funnel column, never a service", async () => {
    banco.servicos = [{ id: 1 }];
    const r = await salvar({ config: { ativa: true }, servicos: [{ id: null, nome: "Ignorado", duracaoMin: 30 }] });
    expect(r).toMatchObject({ status: 200, corpo: { config: { ativa: true } } });
    expect(banco.chamadas.map((c) => c.fn)).toEqual(["agenda_etapa_do_funil"]);
    expect(banco.escritas).toHaveLength(1);
    expect(Object.keys(banco.escritas[0] as object)).toEqual(["agenda_config"]);
  });

  it("turning it on with no service is refused, pointing at Serviços, before any write", async () => {
    expect(await salvar({ config: { ativa: true } })).toEqual({ status: 400, corpo: { error: SEM_SERVICO_PARA_LIGAR } });
    banco.falha = true;
    expect(await salvar({ config: { ativa: true } })).toEqual({ status: 503, corpo: { error: "agenda indisponível" } });
    expect(banco.escritas).toEqual([]);
    expect(banco.chamadas).toEqual([]);
  });

  it("off needs no service", async () => {
    expect((await salvar({ config: { ativa: false } })).status).toBe(200);
    expect(banco.escritas).toHaveLength(1);
  });
});
