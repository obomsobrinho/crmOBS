// Phase 3 isolation (plan section 8): every new table and function with the
// SAME phone in two companies. The detailed behavior stays in fase3.sql.test.ts;
// this file is the two-company wall per object, in one place.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { rpcDoPg } from "./falsos";
import { um } from "./fila";

const FONE = "5511900000088@s.whatsapp.net";

describe.skipIf(!URL_DE_TESTE)("isolamento fase 3: duas empresas, o mesmo telefone", () => {
  let pool: pg.Pool;
  let rpc: ReturnType<typeof rpcDoPg>;
  let a: string;
  let b: string;

  beforeAll(() => {
    pool = novoPool();
    rpc = rpcDoPg(pool);
  });
  afterAll(() => pool.end());

  const empresa = async (nome: string) => {
    const id = await criarEmpresa(pool, nome);
    await pool.query("update public.clients set nucleo_modo = 'observa' where id = $1", [id]);
    await pool.query("insert into public.nucleo_conversas (client_id, phone) values ($1,$2)", [id, FONE]);
    return id;
  };

  beforeEach(async () => {
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    a = await empresa("iso3a");
    b = await empresa("iso3b");
  });

  const memoria = async (clientId: string, texto: string, categoria = "preferencia") =>
    Number(
      (
        await um<{ id: string }>(
          pool,
          "insert into public.nucleo_memorias (client_id, phone, texto, categoria, quem_disse) values ($1,$2,$3,$4,'cliente') returning id",
          [clientId, FONE, texto, categoria],
        )
      ).id,
    );
  const mensagem = async (clientId: string, texto: string) =>
    Number(
      (
        await um<{ id: string }>(
          pool,
          "insert into public.chat_messages (client_id, phone, user_message, created_at) values ($1,$2,$3, now() - interval '2 hours') returning id",
          [clientId, FONE, texto],
        )
      ).id,
    );

  it("nucleo_contexto_da_memoria and nucleo_memorias_contar never cross companies", async () => {
    await memoria(a, "só da A");
    await memoria(b, "só da B");
    const ctxA = (await rpc("nucleo_contexto_da_memoria", { p_client_id: a, p_phone: FONE, p_embedding: null })) as {
      memorias: { texto: string }[];
    };
    const ctxB = (await rpc("nucleo_contexto_da_memoria", { p_client_id: b, p_phone: FONE, p_embedding: null })) as {
      memorias: { texto: string }[];
    };
    expect(ctxA.memorias.map((m) => m.texto)).toEqual(["só da A"]);
    expect(ctxB.memorias.map((m) => m.texto)).toEqual(["só da B"]);
    expect(await rpc("nucleo_memorias_contar", { p_client_id: a, p_phone: FONE })).toBe(1);
    expect(await rpc("nucleo_memorias_contar", { p_client_id: b, p_phone: FONE })).toBe(1);
  });

  it("nucleo_consolidar_ler reads only the caller company", async () => {
    await mensagem(a, "mensagem da A");
    await mensagem(b, "mensagem da B");
    const lerA = (await rpc("nucleo_consolidar_ler", { p_client_id: a, p_phone: FONE })) as {
      mensagens: { user_message: string }[];
    };
    expect(lerA.mensagens.map((m) => m.user_message)).toEqual(["mensagem da A"]);
  });

  it("nucleo_consolidar_gravar with a foreign substitui changes nothing of the other company", async () => {
    const memB = await memoria(b, "memória da B");
    const msgA = await mensagem(a, "prefiro à tarde");
    await rpc("nucleo_consolidar_gravar", {
      p_client_id: a,
      p_phone: FONE,
      p_modo: "observa",
      p_de: 0,
      p_ate: msgA,
      p_memorias: [
        { texto: "prefere à tarde", categoria: "preferencia", quem_disse: "cliente", vale_ate: null, substitui: memB, mensagem_id: null, dita_em: null, embedding: null },
      ],
      p_pendencias: [],
      p_resolver: [424242],
      p_resumo_texto: null,
      p_resumo_ate: null,
      p_teto: false,
    });
    const linhaB = await um<{ substituida: number | null; apagada: boolean; texto: string }>(
      pool,
      "select substituida_por substituida, apagada_em is not null apagada, texto from public.nucleo_memorias where id = $1",
      [memB],
    );
    expect(linhaB).toEqual({ substituida: null, apagada: false, texto: "memória da B" });
  });

  it("nucleo_consolidacoes_devidas lists each company for its own phone only", async () => {
    await mensagem(a, "mensagem antiga da A");
    await mensagem(b, "mensagem recente da B", );
    await pool.query("update public.chat_messages set created_at = now() where client_id = $1", [b]);
    const devidas = (await rpc("nucleo_consolidacoes_devidas", { p_limite: 50 })) as { client_id: string }[];
    expect(devidas.map((d) => d.client_id)).toContain(a);
    expect(devidas.map((d) => d.client_id)).not.toContain(b);
  });

  it("nucleo_buscar_conversa_antiga never returns the other company's identical message", async () => {
    const msgA = await mensagem(a, "prefiro atendimento a tarde");
    const msgB = await mensagem(b, "prefiro atendimento a tarde");
    const limite = Math.max(msgA, msgB) + 1000;
    const deA = (await rpc("nucleo_buscar_conversa_antiga", {
      p_client_id: a, p_phone: FONE, p_texto: "atendimento tarde", p_antes_de: limite, p_limite: 5,
    })) as { id: number }[];
    expect(deA.map((r) => r.id)).toEqual([msgA]);
  });

  it("nucleo_apagar_memoria and nucleo_apagar_memorias_de_saude stay inside the company", async () => {
    const memA = await memoria(a, "alérgica a látex", "saude");
    const memB = await memoria(b, "alérgica a látex", "saude");
    const cross = await rpc("nucleo_apagar_memoria", { p_client_id: b, p_phone: FONE, p_id: memA });
    expect(cross).toMatchObject({ apagou: false });
    expect(await rpc("nucleo_apagar_memorias_de_saude", { p_client_id: a })).toBe(1);
    const linhaB = await um<{ apagada: boolean }>(
      pool,
      "select apagada_em is not null apagada from public.nucleo_memorias where id = $1",
      [memB],
    );
    expect(linhaB.apagada).toBe(false);
  });

  it("RLS select policy is tenant-scoped through user_clients and auth.uid (grants proven in fase3.sql.test.ts)", async () => {
    // A plain pool connection is the table owner and bypasses RLS, so the
    // two-company read-through-RLS proof belongs to PostgREST; here the policy
    // shape plus the grant matrix (fase3.sql.test.ts T3-07) are what local
    // Postgres can prove.
    for (const tabela of ["nucleo_memorias", "nucleo_pendencias", "nucleo_resumos"]) {
      const politicas = await pool.query<{ qual: string; cmd: string }>(
        "select qual, cmd from pg_policies where tablename = $1",
        [tabela],
      );
      expect(politicas.rows).toHaveLength(1);
      expect(politicas.rows[0].cmd).toBe("SELECT");
      expect(politicas.rows[0].qual).toContain("auth.uid");
      expect(politicas.rows[0].qual).toContain("user_clients");
    }
    expect((await um<{ ok: boolean }>(pool, "select has_table_privilege('anon','public.nucleo_memorias','select') ok", [])).ok).toBe(false);
    expect((await um<{ ok: boolean }>(pool, "select has_table_privilege('authenticated','public.nucleo_memorias','delete') ok", [])).ok).toBe(false);
  });
});
