// What `PUT /api/agenda/config` does itself: validation, what it asks the database to save and how
// it answers a refusal. The saving rules are SQL (`agenda_salvar_servicos`), tested in
// features/financeiro/testes/agenda-config.sql.test.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUT } from "@/app/api/agenda/config/route";
import { SERVICOS_NA_AGENDA_MAX } from "@/lib/agenda";

const banco = vi.hoisted(() => ({ chamadas: [] as { fn: string; args: unknown }[], escritas: 0, recusa: null as string | null }));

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
        order: () => q,
        eq: () => q,
        update: () => (banco.escritas++, q),
        maybeSingle: async () => ({ data: null, error: null }),
        then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok),
      };
      return q;
    },
    async rpc(fn: string, args: unknown) {
      banco.chamadas.push({ fn, args });
      const recusa = fn === "agenda_salvar_servicos" ? banco.recusa : null;
      return { data: null, error: recusa ? { message: recusa } : null };
    },
  }),
}));

async function salvar(servicos: unknown[], ativa = true) {
  const r = await PUT(
    new Request("http://app.test/api/agenda/config", {
      method: "PUT",
      body: JSON.stringify({ config: { ativa }, servicos }),
    }),
  );
  return { status: r.status, corpo: (await r.json()) as { error?: string } };
}
const s = (id: number | null, nome: string, extra: Record<string, unknown> = {}) => ({ id, nome, duracaoMin: 30, ...extra });
const enviado = () => (banco.chamadas.find((c) => c.fn === "agenda_salvar_servicos")?.args as { p_servicos: unknown[] })?.p_servicos;

beforeEach(() => {
  banco.chamadas = [];
  banco.escritas = 0;
  banco.recusa = null;
});

describe("saving the agenda's services", () => {
  it("sends the whole list; an absent `preco` stays absent and null is sent", async () => {
    expect((await salvar([s(1, " Corte "), s(null, "Barba", { preco: null })])).status).toBe(200);
    // What travels is the JSON: an undefined key is not sent.
    expect(JSON.parse(JSON.stringify(enviado()))).toStrictEqual([s(1, "Corte"), s(null, "Barba", { preco: null })]);
    expect(banco.chamadas.map((c) => c.fn)).toEqual(["agenda_salvar_servicos", "agenda_etapa_do_funil"]);
  });

  it("refuses bad values, repeated names and a list over the limit before any write", async () => {
    for (const preco of [-1, 0, 1.5, "10"]) expect((await salvar([s(1, "Corte", { preco })])).status).toBe(400);
    expect((await salvar([s(1, "Corte"), s(null, "CORTE")])).status).toBe(409);
    const demais = Array.from({ length: SERVICOS_NA_AGENDA_MAX + 1 }, (_, i) => s(i + 1, `S${i}`));
    expect(await salvar(demais)).toEqual({ status: 409, corpo: { error: `A agenda aceita até ${SERVICOS_NA_AGENDA_MAX} serviços.` } });
    expect(banco.chamadas).toEqual([]);
    expect(banco.escritas).toBe(0);
  });

  it("a refused list changes nothing else and answers in Portuguese", async () => {
    for (const [codigo, status, frase] of [
      ["agenda_lista_mudou", 409, "A lista de serviços mudou em outra tela. Recarregue a página e tente de novo."],
      ["servico_repetido", 409, "já existe um serviço com este nome"],
      ["nome_fora_da_agenda", 409, "já existe um serviço com este nome fora da agenda: use outro nome, ou remova este e adicione um novo com esse nome"],
      ["qualquer outra falha", 503, "agenda indisponível"],
    ] as const) {
      banco.recusa = codigo;
      expect(await salvar([s(1, "Corte")])).toEqual({ status, corpo: { error: frase } });
    }
    expect(banco.escritas).toBe(0);
    expect(banco.chamadas.filter((c) => c.fn === "agenda_etapa_do_funil")).toEqual([]);
  });
});
