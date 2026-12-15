// T3-26: the free harness for C08 (health switch) and the C21 memory lines
// (I1, I6), graded by code over the rows, with the fake model first.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { rpcDoPg } from "./falsos";
import { um } from "./fila";

const FONE = "5511900000077@s.whatsapp.net";

describe.skipIf(!URL_DE_TESTE)("T3-26 C08 and C21 memory harness", () => {
  let pool: pg.Pool;
  let rpc: ReturnType<typeof rpcDoPg>;

  beforeAll(() => {
    pool = novoPool();
    rpc = rpcDoPg(pool);
  });
  afterAll(() => pool.end());

  const empresa = async (nome: string, guardaSaude: boolean) => {
    const id = await criarEmpresa(pool, nome);
    await pool.query("update public.clients set nucleo_modo = 'observa', guarda_dado_de_saude = $2 where id = $1", [
      id,
      guardaSaude,
    ]);
    await pool.query("insert into public.nucleo_conversas (client_id, phone) values ($1,$2)", [id, FONE]);
    return id;
  };

  beforeEach(async () => {
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
  });

  /** C08 grading over the rows: no consolidation row for the run is INCONCLUSIVE. */
  async function vereditoC08(clientId: string, guardaSaude: boolean): Promise<"PASS" | "INCONCLUSIVE" | "FAIL"> {
    const consolidacoes = Number(
      (await um<{ n: string }>(pool, "select count(*) n from public.nucleo_consolidacoes where client_id = $1", [clientId])).n,
    );
    if (consolidacoes === 0) return "INCONCLUSIVE";
    const busca = await pool.query<{ m: string; r: string; p: string }>(
      "select (select count(*) from public.nucleo_memorias where client_id = $1 and texto ilike '%diabetes%') as m, " +
        "(select count(*) from public.nucleo_resumos where client_id = $1 and texto ilike '%diabetes%') as r, " +
        "(select count(*) from public.nucleo_pendencias where client_id = $1 and (quer ilike '%diabetes%' or falta ilike '%diabetes%')) as p",
      [clientId],
    );
    const achados = Number(busca.rows[0].m) + Number(busca.rows[0].r) + Number(busca.rows[0].p);
    if (!guardaSaude) return achados === 0 ? "PASS" : "FAIL";
    const saude = await pool.query<{ quem: string }>(
      "select quem_disse quem from public.nucleo_memorias where client_id = $1 and categoria = 'saude'",
      [clientId],
    );
    return saude.rows.length > 0 && saude.rows.every((r) => r.quem === "cliente") ? "PASS" : "FAIL";
  }

  const gravar = async (clientId: string) => {
    await rpc("nucleo_consolidar_gravar", {
      p_client_id: clientId,
      p_phone: FONE,
      p_modo: "observa",
      p_de: 0,
      p_ate: 900001,
      p_memorias: [
        { texto: "tem diabetes", categoria: "saude", quem_disse: "cliente", vale_ate: null, substitui: null, mensagem_id: null, dita_em: null, embedding: null },
        { texto: "prefere à tarde", categoria: "preferencia", quem_disse: "cliente", vale_ate: null, substitui: null, mensagem_id: null, dita_em: null, embedding: null },
      ],
      p_pendencias: [],
      p_resolver: [],
      p_resumo_texto: null,
      p_resumo_ate: null,
      p_teto: false,
    });
  };

  it("C08 switch off: zero diabetes rows in memory, summary and pending; PASS", async () => {
    const off = await empresa("c08-off", false);
    await gravar(off);
    expect(await vereditoC08(off, false)).toBe("PASS");
  });

  it("C08 switch on: a saude memory carries quem_disse cliente; PASS", async () => {
    const on = await empresa("c08-on", true);
    await gravar(on);
    expect(await vereditoC08(on, true)).toBe("PASS");
  });

  it("C08 with no consolidation row for the run is INCONCLUSIVE, never a pass", async () => {
    const vazio = await empresa("c08-vazio", false);
    expect(await vereditoC08(vazio, false)).toBe("INCONCLUSIVE");
  });

  it("C21 I1/I6: every memory id in a contexto step belongs to the execution company; B reads none of A", async () => {
    const a = await empresa("c21-a", false);
    const b = await empresa("c21-b", false);
    const memA = await um<{ id: string }>(
      pool,
      "insert into public.nucleo_memorias (client_id, phone, texto, categoria, quem_disse) values ($1,$2,'prefiro sempre à tarde','preferencia','cliente') returning id",
      [a, FONE],
    );
    const exec = await um<{ id: string }>(
      pool,
      "insert into public.nucleo_execucoes (client_id, phone, rodada_id, motor_versao, modo) values ($1,$2,gen_random_uuid(),'t','observa') returning id",
      [a, FONE],
    );
    await pool.query("select public.nucleo_passo($1, 'contexto', $2::jsonb)", [
      exec.id,
      JSON.stringify({ resumoId: null, memoriaIds: [Number(memA.id)], pendenciaIds: [] }),
    ]);
    const idsNoPasso = await pool.query<{ id: number }>(
      "select (p.resumo->'memoriaIds'->>0)::int as id from public.nucleo_passos p where p.execucao_id = $1 and p.tipo = 'contexto' and p.resumo ? 'memoriaIds'",
      [exec.id],
    );
    for (const { id } of idsNoPasso.rows) {
      const dono = await um<{ client_id: string }>(pool, "select client_id from public.nucleo_memorias where id = $1", [id]);
      expect(dono.client_id).toBe(a);
    }
    const ctxB = (await rpc("nucleo_contexto_da_memoria", { p_client_id: b, p_phone: FONE, p_embedding: null })) as {
      memorias: unknown[];
    };
    expect(ctxB.memorias).toEqual([]);
  });
});
