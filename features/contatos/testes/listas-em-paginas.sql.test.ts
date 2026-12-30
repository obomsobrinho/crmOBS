// Numbered pages of Contatos and of the owner's Clientes (docs/plano-financeiro-tabelas.md, 9.2 and
// 10.5): the new functions against the ones in production. It builds its own database beside the
// shared test one (the shared stubs have no tags, no RLS on these tables and none of these functions).
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { URL_DE_TESTE } from "../../nucleo/testes/banco";

const RAIZ = new URL("../../../", import.meta.url);
const ler = (c: string) => readFileSync(new URL(c, RAIZ), "utf8").replace(/\r\n/g, "\n");
const trecho = (arquivo: string, de: string, ate: string) => {
  const s = ler(`supabase/migrations/${arquivo}`);
  const i = s.indexOf(de);
  if (i < 0) throw new Error(`not found in ${arquivo}: ${de}`);
  return s.slice(i, s.indexOf(ate, i) + ate.length);
};

// The local server answers in Portuguese.
const NEGADO = /permission denied|permissão negada/;
const BANCO = "nucleo_teste_listas";
const AVISOS = "5500922220000";
const HOJE = "2026-12-30T03:00:00Z";
const FRIO = "2026-10-31T03:00:00Z";
const MES = "2026-12-01";
const FILTROS = ["todos", "conversa", "frio", "nunca", "incompleto"];
const BUSCAS = [null, "maria", "MÁRIA", "vip", "sorocaba", "@ex.com", "11 9", "5511987", "ninguem assim"];
const SITUACOES = [null, "active", "trialing", "desativado", "bloqueado", "vitalicio"];

const EXTRAS = `
alter table public.dados_cliente add column if not exists foto_path text;
alter table public.clients add column if not exists billing_plan text, add column if not exists ia_limite_tokens bigint,
  add column if not exists trial_ends_at timestamptz, add column if not exists grace_until timestamptz,
  add column if not exists vitalicio_desde timestamptz, add column if not exists bloqueado_em timestamptz,
  add column if not exists desativada_em timestamptz, add column if not exists avisos_falhando_desde timestamptz;
create table public.tags (id bigint generated always as identity primary key, client_id uuid not null, name text not null, color text);
create table public.conversation_tags (conversation_id bigint not null, tag_id bigint not null, client_id uuid not null, primary key (conversation_id, tag_id));
create table public.consumo_ia_mensal (client_id uuid not null, mes date not null, tokens_entrada bigint, tokens_cache bigint, tokens_saida bigint, primary key (client_id, mes));
create index on public.conversations (client_id, last_message_at desc nulls last, id desc);
create index on public.dados_cliente (client_id, id desc);
create index on public.agent_turns (client_id, created_at desc);
revoke all on public.user_clients from anon;
create function public.meus_tenants() returns setof uuid language sql stable security definer set search_path = '' as
  $$ select client_id from public.user_clients where user_id = auth.uid() $$;
do $$ declare t text; begin
  foreach t in array array['dados_cliente','conversations','tags','conversation_tags'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy doo on public.%I for select to authenticated using (client_id in (select public.meus_tenants()))', t);
  end loop;
end $$;
`;

type Linha = { id: number; k: string | null } & Record<string, unknown>;

describe.skipIf(!URL_DE_TESTE)("Contatos and Clientes: numbered pages", () => {
  let admin: pg.Client;
  let db: pg.Client;
  let empresa: string;
  let outra: string;
  let dono: string;
  let atendente: string;
  let deFora: string;
  /** Cursor walks and first pages of the functions in production, taken before the migration. */
  const antigas = new Map<string, unknown[]>();
  const antigasCentral = new Map<string, unknown[]>();

  async function como<T>(papel: string, usuario: string | null, fn: () => Promise<T>): Promise<T> {
    await db.query("begin");
    try {
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [usuario ?? ""]);
      await db.query(`set local role ${papel}`);
      return await fn();
    } finally {
      await db.query("rollback");
    }
  }
  const logado = <T>(u: string, fn: () => Promise<T>) => como("authenticated", u, fn);
  const servico = <T>(fn: () => Promise<T>) => como("service_role", null, fn);

  const args = (filtro: string, busca: string | null, cliente = empresa) => ({
    p_client: cliente,
    p_filtro: filtro,
    p_busca: busca,
    p_fora: [AVISOS],
    p_hoje: HOJE,
    p_frio_antes: FRIO,
  });
  /** A call by name, the way PostgREST does it. */
  async function rpc<T = Record<string, unknown>>(fn: string, a: Record<string, unknown>): Promise<T[]> {
    const nomes = Object.keys(a);
    const sql = `select * from public.${fn}(${nomes.map((n, i) => `${n} => $${i + 1}`).join(", ")})`;
    return (await db.query(sql, nomes.map((n) => a[n]))).rows as T[];
  }
  async function porCursor(filtro: string, busca: string | null) {
    const todas: Linha[] = [];
    for (let depois: Linha | undefined; ; ) {
      const p: Linha[] = await rpc<Linha>("clientes_pagina", {
        ...args(filtro, busca),
        // `-infinity` of a contact with no message comes back from node as a number.
        p_cursor_em: depois ? (typeof depois.k === "number" ? "-infinity" : depois.k) : null,
        p_cursor_id: depois?.id ?? null,
        p_limite: 10,
      });
      todas.push(...p);
      if (p.length < 10) return todas;
      depois = p[p.length - 1];
    }
  }
  async function centralPorCursor(situacao: string | null, busca: string | null) {
    const todas: { id: string; name: string }[] = [];
    for (let depois: { id: string; name: string } | undefined; ; ) {
      const p: { id: string; name: string }[] = await rpc("admin_empresas_pagina", {
        p_mes: MES,
        p_busca: busca,
        p_situacao: situacao,
        p_cursor_nome: depois?.name ?? null,
        p_cursor_id: depois?.id ?? null,
        p_limite: 10,
      });
      todas.push(...p);
      if (p.length < 10) return todas;
      depois = p[p.length - 1];
    }
  }

  async function semear(cliente: string, quantos: number) {
    await db.query(
      `insert into public.dados_cliente (client_id, telefone, nomewpp, display_name, email, birth_date, custom_fields)
       select $1, '55119' || lpad((80000000 + g)::text, 8, '0') || '@s.whatsapp.net',
         case when g % 3 = 0 then 'Maria ' || g else 'Contato ' || g end,
         case when g % 4 = 0 then 'Cliente ' || g end,
         case when g % 4 = 0 then 'c' || g || '@ex.com' end,
         case when g % 8 = 0 then date '1990-01-01' end,
         case when g % 7 = 0 then '{"Cidade":"Sorocaba"}'::jsonb else '{}'::jsonb end
       from generate_series(1, $2::int) g`,
      [cliente, quantos],
    );
    // Ties of the same instant, old ones, today's, empty conversations and contacts with none.
    await db.query(
      `insert into public.conversations (client_id, phone, last_message_at, assigned_user_id)
       select client_id, telefone,
         case when id % 11 = 0 then null
              else timestamptz '2026-12-30T12:00:00Z' - make_interval(days => ((id % 40) * 3)::int) end,
         case when id % 9 = 0 then gen_random_uuid() end
       from public.dados_cliente where client_id = $1 and id % 6 <> 0`,
      [cliente],
    );
    const tag = (await db.query("insert into public.tags (client_id, name, color) values ($1,'VIP','gray') returning id", [cliente])).rows[0].id;
    await db.query(
      "insert into public.conversation_tags select id, $2, client_id from public.conversations where client_id = $1 and id % 13 = 0",
      [cliente, tag],
    );
    await db.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1, $2, 'Maria dos avisos')", [
      cliente,
      `${AVISOS}@s.whatsapp.net`,
    ]);
  }

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: URL_DE_TESTE! });
    await admin.connect();
    await admin.query(`drop database if exists ${BANCO} with (force)`);
    await admin.query(`create database ${BANCO}`);
    const url = new URL(URL_DE_TESTE!);
    url.pathname = `/${BANCO}`;
    db = new pg.Client({ connectionString: url.toString() });
    await db.connect();
    await db.query(ler("scripts/sql-teste/preparo.sql"));
    await db.query(EXTRAS);

    // The functions as they are in production.
    const lista = "20261002132820_escala_rpcs_de_lista.sql";
    await db.query(trecho(lista, "create or replace function public.clientes_pagina", "$function$;"));
    await db.query(`revoke execute on function public.clientes_pagina(uuid, text, text, text[], timestamptz, timestamptz, timestamptz, bigint, integer) from public, anon`);
    await db.query(trecho("20261214135145_nucleo_avisos_falhando.sql", "create function public.admin_empresas_pagina", "\n$$;"));
    await db.query("revoke execute on function public.admin_empresas_pagina(date, text, text, uuid, integer, text, uuid) from public, anon, authenticated");

    const novaEmpresa = async (nome: string) =>
      (await db.query("insert into public.clients (name) values ($1) returning id", [nome])).rows[0].id as string;
    empresa = await novaEmpresa("Alfa");
    outra = await novaEmpresa("Beta");
    const usuario = async (cliente: string | null, papel = "dono") => {
      const id = randomUUID();
      await db.query("insert into auth.users (id) values ($1)", [id]);
      if (cliente) await db.query("insert into public.user_clients (user_id, client_id, role) values ($1,$2,$3)", [id, cliente, papel]);
      return id;
    };
    dono = await usuario(empresa);
    atendente = await usuario(empresa, "atendente");
    deFora = await usuario(outra);
    await semear(empresa, 3000);
    await semear(outra, 30);
    // Companies of every situation, with repeated names.
    await db.query(`insert into public.clients (name, subscription_status, vitalicio_desde, bloqueado_em, desativada_em)
      select 'Loja ' || (g % 20), case when g % 2 = 0 then 'active' else 'trialing' end,
        case when g % 5 = 0 then now() end, case when g % 7 = 0 then now() end, case when g % 11 = 0 then now() end
      from generate_series(1, 2000) g`);
    await db.query("analyze");

    for (const f of FILTROS) for (const b of BUSCAS) antigas.set(`${f}|${b}`, await logado(dono, () => porCursor(f, b)));
    for (const s of SITUACOES) antigasCentral.set(`${s}`, await servico(() => centralPorCursor(s, null)));

    // Who owes, by the ids: the real function is proved in features/financeiro/testes/servico-unico.
    await db.query(`create function public.financeiro_devedores(p_client_id uuid, p_atrasados boolean)
      returns text[] language sql stable set search_path = '' as $$
        select coalesce(array_agg(telefone), '{}') from public.dados_cliente
         where client_id = p_client_id and id % (case when p_atrasados then 50 else 10 end) = 0 $$`);
    await db.query(ler("supabase/migrations/20261230120000_listas_em_paginas.sql"));
    await db.query("analyze");
  }, 180_000);

  afterAll(async () => {
    await db?.end();
    await admin?.query(`drop database if exists ${BANCO} with (force)`);
    await admin?.end();
  });

  it.each(FILTROS)("contacts, filter %s: pages equal the old cursor order and the total", async (filtro) => {
    for (const busca of BUSCAS) {
      const antiga = antigas.get(`${filtro}|${busca}`) as Linha[];
      await logado(dono, async () => {
        const paginas: Linha[] = [];
        for (let n = 0; ; n++) {
          const p = await rpc<Linha>("clientes_pagina", { ...args(filtro, busca), p_limite: 10, p_pular: n * 10 });
          paginas.push(...p);
          // Long walks: the first 8 pages and the last one are enough.
          if (p.length < 10) break;
          if (n === 7 && antiga.length > 90) {
            const ultima = Math.floor((antiga.length - 1) / 10) * 10;
            expect(await rpc("clientes_pagina", { ...args(filtro, busca), p_limite: 10, p_pular: ultima })).toEqual(antiga.slice(ultima));
            break;
          }
        }
        expect(paginas, `${filtro} ${busca}`).toEqual(antiga.slice(0, paginas.length));
        if (antiga.length <= 90) expect(paginas.length).toBe(antiga.length);
        const [t] = await rpc<{ clientes_total: string }>("clientes_total", args(filtro, busca));
        expect(Number(t.clientes_total), `total ${filtro} ${busca}`).toBe(antiga.length);
      });
    }
  }, 120_000);

  it.each([["aberto", 10], ["atrasado", 50]] as const)("contacts, filter %s: only who owes, in the list order, with its total and count", async (filtro, passo) => {
    for (const busca of [null, "maria"]) {
      await logado(dono, async () => {
        const esperado = (antigas.get(`todos|${busca}`) as Linha[]).filter((l) => Number(l.id) % passo === 0);
        const paginas: Linha[] = [];
        for (let n = 0; ; n++) {
          const p = await rpc<Linha>("clientes_pagina", { ...args(filtro, busca), p_limite: 50, p_pular: n * 50 });
          paginas.push(...p);
          if (p.length < 50) break;
        }
        expect(paginas).toEqual(esperado);
        expect(esperado.length).toBeGreaterThan(5);
        const [t] = await rpc<{ clientes_total: string }>("clientes_total", args(filtro, busca));
        expect(Number(t.clientes_total)).toBe(esperado.length);
        if (busca) return;
        const soDatas = Object.fromEntries(Object.entries(args(filtro, null)).filter(([k]) => k !== "p_filtro" && k !== "p_busca"));
        const [c] = await rpc("clientes_contagens", soDatas);
        expect(Number(c[filtro])).toBe(esperado.length);
        expect(Number(c.todos)).toBe(3000);
      });
    }
    await logado(deFora, async () => expect(await rpc("clientes_pagina", args(filtro, null))).toEqual([]));
  }, 60_000);

  it("the old calls by name, cursor included, answer the same as before", async () => {
    await logado(dono, async () => {
      for (const [f, b] of [["todos", null], ["incompleto", null], ["todos", "maria"], ["nunca", null]] as const) {
        expect(await porCursor(f, b)).toEqual(antigas.get(`${f}|${b}`));
      }
    });
    await servico(async () => {
      for (const s of SITUACOES) expect(await centralPorCursor(s, null)).toEqual(antigasCentral.get(`${s}`));
    });
  }, 60_000);

  it("the totals without search equal the numbers of the filter menu rule, without the notices number", async () => {
    await logado(dono, async () => {
      const [t] = await rpc<{ clientes_total: string }>("clientes_total", args("todos", null));
      expect(Number(t.clientes_total)).toBe(3000);
      const [a] = await rpc<{ clientes_total: string }>("clientes_total", args("todos", "avisos"));
      expect(Number(a.clientes_total)).toBe(0);
    });
  });

  it("owner and attendant see the same, another tenant sees nothing, anonymous is refused", async () => {
    const vista = () => rpc("clientes_pagina", { ...args("todos", null), p_pular: 10 });
    const doDono = await logado(dono, vista);
    expect(doDono).toHaveLength(10);
    expect(await logado(atendente, vista)).toEqual(doDono);
    for (const busca of [null, "maria"]) {
      await logado(deFora, async () => {
        expect(await rpc("clientes_pagina", { ...args("todos", busca), p_pular: 0 })).toEqual([]);
        const [t] = await rpc<{ clientes_total: string }>("clientes_total", args("todos", busca));
        expect(Number(t.clientes_total)).toBe(0);
      });
    }
    await expect(como("anon", null, () => rpc("clientes_total", args("todos", null)))).rejects.toThrow(NEGADO);
    await expect(como("anon", null, vista)).rejects.toThrow(NEGADO);
  });

  it.each(SITUACOES)("central, situation %s: pages equal the old cursor order and the total", async (situacao) => {
    for (const busca of [null, "loja 1", "nada disso"]) {
      await servico(async () => {
        const cursor = await centralPorCursor(situacao, busca);
        const paginas: unknown[] = [];
        for (let n = 0; ; n++) {
          const p = await rpc("admin_empresas_pagina", { p_mes: MES, p_busca: busca, p_situacao: situacao, p_limite: 10, p_pular: n * 10 });
          paginas.push(...p);
          if (p.length < 10 || n === 5) break;
        }
        expect(paginas).toEqual(cursor.slice(0, paginas.length));
        const [t] = await rpc<{ admin_empresas_total: string }>("admin_empresas_total", { p_busca: busca, p_situacao: situacao });
        expect(Number(t.admin_empresas_total)).toBe(cursor.length);
      });
    }
  }, 60_000);

  it("the central functions are for service_role only, each function has one version", async () => {
    await expect(logado(dono, () => rpc("admin_empresas_total", {}))).rejects.toThrow(NEGADO);
    await expect(logado(dono, () => rpc("admin_empresas_pagina", { p_mes: MES, p_pular: 0 }))).rejects.toThrow(NEGADO);
    const { rows } = await db.query(
      `select proname, count(*)::int n, bool_or(prosecdef) definer, bool_and('search_path=""' = any (proconfig)) caminho
         from pg_proc where proname in ('clientes_pagina','clientes_total','admin_empresas_pagina','admin_empresas_total')
        group by 1 order by 1`,
    );
    expect(rows).toEqual(
      ["admin_empresas_pagina", "admin_empresas_total", "clientes_pagina", "clientes_total"].map((proname) => ({ proname, n: 1, definer: false, caminho: true })),
    );
  });
});
