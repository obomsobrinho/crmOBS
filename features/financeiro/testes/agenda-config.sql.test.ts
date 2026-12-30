// The agenda settings route (PUT /api/agenda/config) over the real SQL: the whole list in one
// transaction (`agenda_salvar_servicos`).
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENDA_PADRAO, SERVICOS_NA_AGENDA_MAX } from "../../../lib/agenda";
import { novoPool, URL_DE_TESTE } from "../../nucleo/testes/banco";
import { PUT } from "@/app/api/agenda/config/route";
import { ferramentas, type Empresa } from "./apoio";
import { estado, sessao } from "./servidor-falso";
import { armazenamento, supabaseFalso } from "./supabase-falso";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/auth", () => ({ getMyClient: async () => sessao() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: estado.pessoa && { id: estado.pessoa.userId } }, error: null }) },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => estado.servico }));

type Linha = { id: number; nome: string; preco: number | null; na_agenda: boolean; ativo: boolean; ordem: number };
type Item = { id: number | null; nome: string; duracaoMin: number; preco?: number | null };

describe.skipIf(!URL_DE_TESTE)("agenda settings: the services are saved at once", () => {
  let pool: pg.Pool;
  let f: ReturnType<typeof ferramentas>;
  let e: Empresa;

  beforeAll(() => {
    pool = novoPool();
    f = ferramentas(pool);
    const falso = supabaseFalso(pool, { role: "service_role" }, armazenamento());
    // The funnel function lives in a migration the test database does not run.
    estado.servico = { ...falso, rpc: (fn: string, args: Record<string, unknown>) => (fn === "agenda_etapa_do_funil" ? { error: null } : falso.rpc(fn, args)) };
  });
  afterAll(() => pool.end());
  beforeEach(async () => {
    e = await f.empresa("agenda-config");
    estado.pessoa = { clientId: e.id, userId: e.dono, papel: "dono" };
  });

  const servico = async (nome: string, preco: number | null = null, naAgenda = true, ativo = true) =>
    Number(
      (
        await pool.query(
          "insert into public.agenda_servicos (client_id, nome, preco, na_agenda, duracao_min, ativo) values ($1,$2,$3,$4,$5,$6) returning id",
          [e.id, nome, preco, naAgenda, naAgenda ? 30 : null, ativo],
        )
      ).rows[0].id,
    );
  const banco = async () =>
    (await pool.query("select id::int, nome, preco::int, na_agenda, ativo, ordem from public.agenda_servicos where client_id = $1 order by id", [e.id]))
      .rows as Linha[];
  const item = (id: number | null, nome: string, extra: Partial<Item> = {}): Item => ({ id, nome, duracaoMin: 30, ...extra });
  async function salvar(servicos: Item[]) {
    const req = new Request("http://app.test/api/agenda/config", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ config: { ...AGENDA_PADRAO, ativa: true }, servicos }),
    });
    const r = await PUT(req);
    return { status: r.status, corpo: (await r.json()) as { error?: string; servicos?: Item[] } };
  }
  const MUDOU = "A lista de serviços mudou em outra tela. Recarregue a página e tente de novo.";

  it("keeps the order; no preco is untouched, null clears it; the ones left out leave the agenda", async () => {
    const corte = await servico("Corte", 4000);
    const barba = await servico("Barba", 3000);
    const sai = await servico("Sai", 100);
    const r = await salvar([item(barba, "Barba", { preco: null }), item(corte, "Corte"), item(null, "Novo", { preco: 50 })]);
    expect(r.status).toBe(200);
    expect(r.corpo.servicos?.map((s) => [s.nome, s.preco])).toEqual([["Barba", null], ["Corte", 4000], ["Novo", 50]]);
    expect((await banco()).find((s) => s.id === sai)).toMatchObject({ na_agenda: false, ativo: true, preco: 100 });
  });

  it("swaps two names and renames in a chain", async () => {
    const x = await servico("Xis", 1);
    const y = await servico("Ipsilon", 2);
    expect((await salvar([item(x, "Ipsilon"), item(y, "Xis")])).status).toBe(200);
    expect((await banco()).map((s) => [s.id, s.nome, s.preco])).toEqual([[x, "Ipsilon", 1], [y, "Xis", 2]]);
    expect((await salvar([item(x, "Zê"), item(y, "Ipsilon"), item(null, "Xis")])).status).toBe(200);
    expect((await banco()).map((s) => s.nome)).toEqual(["Zê", "Ipsilon", "Xis"]);
  });

  it("more than the limit is refused and nothing changes", async () => {
    const ids: Item[] = [];
    for (let i = 0; i < SERVICOS_NA_AGENDA_MAX; i++) ids.push(item(await servico(`S${i}`), `S${i}`));
    const antes = await banco();
    const r = await salvar([...ids, item(null, "A mais")]);
    expect(r).toMatchObject({ status: 409, corpo: { error: `A agenda aceita até ${SERVICOS_NA_AGENDA_MAX} serviços.` } });
    expect(await banco()).toEqual(antes);
    expect((await salvar(ids)).status).toBe(200);
    // The database keeps the same number on its own.
    await expect(f.rpc("agenda_salvar_servicos", { p_client_id: e.id, p_servicos: [...ids, item(null, "A mais")] })).rejects.toThrow("limite_da_agenda");
  });

  it("an id removed or taken out of the agenda meanwhile, of another company or unknown is refused, never revived", async () => {
    const corte = await servico("Corte");
    const removido = await servico("Removido", null, true, false);
    const saiu = await servico("Saiu da agenda", null, false);
    const outra = await f.empresa("agenda-config-outra");
    const alheio = Number(
      (await pool.query("insert into public.agenda_servicos (client_id, nome, duracao_min) values ($1,'Alheio',30) returning id", [outra.id])).rows[0].id,
    );
    const antes = await banco();
    for (const id of [removido, saiu, alheio, 999_999_999]) {
      expect(await salvar([item(corte, "Corte novo"), item(id, "Removido")])).toMatchObject({ status: 409, corpo: { error: MUDOU } });
    }
    expect(await banco()).toEqual(antes);
  });

  it("a new name turns on the one outside the agenda, or reuses the one leaving", async () => {
    const fora = await servico("Avaliação", 700, false);
    const sai = await servico("Corte", 4000);
    expect((await salvar([item(null, "avaliacao"), item(null, "Corte")])).status).toBe(200);
    expect((await banco()).map((s) => [s.id, s.preco, s.na_agenda])).toEqual([[fora, 700, true], [sai, 4000, true]]);
  });

  it("repeated names are refused and nothing is half saved", async () => {
    const corte = await servico("Corte");
    const barba = await servico("Barba");
    await servico("Fora", null, false);
    const antes = await banco();
    expect(await salvar([item(corte, "Igual"), item(barba, "igual")])).toMatchObject({ status: 409, corpo: { error: "já existe um serviço com este nome" } });
    expect(await salvar([item(corte, "Primeiro"), item(barba, "Fora")])).toMatchObject({
      status: 409,
      corpo: { error: "já existe um serviço com este nome fora da agenda: use outro nome, ou remova este e adicione um novo com esse nome" },
    });
    expect(await salvar([item(corte, "Barba")])).toMatchObject({ status: 409, corpo: { error: "já existe um serviço com este nome" } });
    expect(await banco()).toEqual(antes);
  });
});
