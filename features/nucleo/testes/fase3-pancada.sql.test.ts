// Phase 3 bumps (T3-23): the consolidation job under failure, concurrency and peak.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { falsos, rpcDoPg, type Falsos } from "./falsos";
import { amadurecer, um } from "./fila";
import { receberEntrada } from "../server/entrada";
import { rodarConversas } from "../server/worker";
import { enviarPendentes } from "../server/enviar";

const FONE = "5511900000066@s.whatsapp.net";

describe.skipIf(!URL_DE_TESTE)("T3-23 phase 3 bumps", () => {
  let pool: pg.Pool;
  let f: Falsos;
  let a: string;

  beforeAll(() => {
    pool = novoPool();
    f = falsos(pool);
  });
  afterAll(() => pool.end());

  beforeEach(async () => {
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    a = await criarEmpresa(pool, "bump3");
    await pool.query("update public.clients set nucleo_modo = 'observa' where id = $1", [a]);
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Ana')", [a, FONE]);
    await pool.query("insert into public.conversations (client_id, phone) values ($1,$2)", [a, FONE]);
    await pool.query("insert into public.nucleo_conversas (client_id, phone) values ($1,$2)", [a, FONE]);
  });

  const mensagem = async (clientId: string, texto: string, idadeSegundos = 3600, phone = FONE) =>
    Number(
      (
        await um<{ id: string }>(
          pool,
          "insert into public.chat_messages (client_id, phone, user_message, created_at) values ($1,$2,$3, now() - make_interval(secs => $4)) returning id",
          [clientId, phone, texto, idadeSegundos],
        )
      ).id,
    );
  const contar = async (tabela: string, clientId = a) =>
    Number((await um<{ n: string }>(pool, `select count(*) n from public.${tabela} where client_id = $1`, [clientId])).n);
  const consolidadaAte = async () =>
    Number((await um<{ consolidada_ate: string }>(pool, "select consolidada_ate from public.nucleo_conversas where client_id = $1", [a])).consolidada_ate);
  const saidaValida = {
    memorias: [
      { texto: "prefere à tarde", categoria: "preferencia", quem_disse: "cliente", vale_ate: null, substitui: null },
    ],
    pendencias: [],
    resolver_pendencias: [],
    resumo: null,
  };

  it("bump 1: a worker killed mid-consolidation leaves nothing half written; the rerun writes once", async () => {
    const msgId = await mensagem(a, "prefiro sempre à tarde, pode remarcar");
    const rpc = rpcDoPg(pool);
    const cliente = await pool.connect();
    try {
      await cliente.query("begin");
      await cliente.query("select public.nucleo_consolidar_gravar($1,$2,'observa',0,$3,$4::jsonb,'[]'::jsonb,'{}',null,null,null,null,null,null,null,false)", [
        a,
        FONE,
        msgId,
        JSON.stringify(saidaValida.memorias),
      ]);
      await cliente.query("rollback");
    } finally {
      cliente.release();
    }
    expect(await contar("nucleo_memorias")).toBe(0);
    expect(await consolidadaAte()).toBe(0);
    f.modeloMemoria(async () => ({ cru: saidaValida }));
    const r = await f.portas.consolidar({ clientId: a, phone: FONE, modo: "observa" });
    expect(r.estado).toBe("feita");
    expect(await contar("nucleo_memorias")).toBe(1);
    expect(await consolidadaAte()).toBe(msgId);
    void rpc;
  });

  it("bump 2: two consolidations of the same phone at once write once", async () => {
    await mensagem(a, "prefiro sempre à tarde, pode remarcar");
    f.modeloMemoria(async () => ({ cru: saidaValida }));
    const [r1, r2] = await Promise.all([
      f.portas.consolidar({ clientId: a, phone: FONE, modo: "observa" }),
      f.portas.consolidar({ clientId: a, phone: FONE, modo: "observa" }),
    ]);
    expect([r1.estado, r2.estado].sort()).toEqual(["feita", "nada"]);
    expect(await contar("nucleo_memorias")).toBe(1);
  });

  it("bump 3: a customer message arriving while the job runs is consolidated next time", async () => {
    const primeira = await mensagem(a, "prefiro sempre à tarde, pode remarcar");
    let novaId = 0;
    f.modeloMemoria(async () => {
      novaId = await mensagem(a, "e amanhã de manhã está livre", 0);
      return { cru: saidaValida };
    });
    const r = await f.portas.consolidar({ clientId: a, phone: FONE, modo: "observa" });
    expect(r.estado).toBe("feita");
    expect(await consolidadaAte()).toBe(primeira);
    expect(novaId).toBeGreaterThan(primeira);
    f.modeloMemoria(async () => ({ cru: { memorias: [], pendencias: [], resolver_pendencias: [], resumo: null } }));
    await f.portas.consolidar({ clientId: a, phone: FONE, modo: "observa" });
    expect(await consolidadaAte()).toBe(novaId);
  });

  it("bump 4: a dead memory model never delays or blocks the reply of the next message", async () => {
    const inst = (await um<{ evolution_instance: string }>(pool, "select evolution_instance from public.clients where id = $1", [a])).evolution_instance;
    await pool.query("update public.clients set nucleo_modo = 'real' where id = $1", [a]);
    await receberEntrada(f.portas.rpc, {
      instance: inst,
      message_id: "bump4-1",
      from: FONE,
      from_me: false,
      timestamp: Math.floor(Date.now() / 1000),
      type: "text",
      text: "quero marcar amanhã",
      push_name: "Ana",
    });
    await amadurecer(pool, a);
    await mensagem(a, "prefiro sempre à tarde, pode remarcar", 120);
    await pool.query("update public.chat_messages set created_at = now() - interval '120 seconds' where client_id = $1", [a]);
    f.modeloMemoria(async () => {
      throw new Error("modelo de memória caiu");
    });
    await rodarConversas(f.portas, { orcamentoMs: 120_000 });
    expect(f.pedidos.some((p) => p.mensagem.includes("quero marcar"))).toBe(true);
    expect(await contar("nucleo_saida")).toBeGreaterThan(0);
    // The pending part holds the job (TD2); once sent, the next tick runs it and
    // the dead model only records the failure.
    await enviarPendentes(f.portas);
    await pool.query("update public.chat_messages set created_at = now() - interval '120 seconds' where client_id = $1", [a]);
    await rodarConversas(f.portas, { orcamentoMs: 120_000 });
    expect(await contar("nucleo_consolidacoes")).toBeGreaterThan(0);
  });

  it("bump 6: a memory of company A with the same phone never reaches company B's contexto (C21 I6)", async () => {
    const b = await criarEmpresa(pool, "bump3b");
    await pool.query("update public.clients set nucleo_modo = 'observa' where id = $1", [b]);
    await pool.query("insert into public.nucleo_conversas (client_id, phone) values ($1,$2)", [b, FONE]);
    await pool.query(
      "insert into public.nucleo_memorias (client_id, phone, texto, categoria, quem_disse) values ($1,$2,'prefiro sempre à tarde','preferencia','cliente')",
      [a, FONE],
    );
    const rpc = rpcDoPg(pool);
    const ctxB = (await rpc("nucleo_contexto_da_memoria", { p_client_id: b, p_phone: FONE, p_embedding: null })) as {
      memorias: { texto: string }[];
    };
    expect(ctxB.memorias).toEqual([]);
    const ctxA = (await rpc("nucleo_contexto_da_memoria", { p_client_id: a, p_phone: FONE, p_embedding: null })) as {
      memorias: { texto: string }[];
    };
    expect(ctxA.memorias.map((m) => m.texto)).toEqual(["prefiro sempre à tarde"]);
  });

  it("bump 5: 200 waiting conversations beside one consolidation: replies first, consolidation last", async () => {
    const fresco = falsos(pool);
    const ordem: string[] = [];
    const cerebroOriginal = fresco.portas.cerebro;
    fresco.portas.cerebro = async (p) => {
      ordem.push("cerebro");
      return cerebroOriginal(p);
    };
    fresco.modeloMemoria(async () => {
      ordem.push("consolidacao");
      return { cru: { memorias: [], pendencias: [], resolver_pendencias: [], resumo: null } };
    });
    const empresas: { clientId: string; instancia: string }[] = [];
    for (let e = 0; e < 40; e++) {
      const clientId = await criarEmpresa(pool, `bump5-${e}`);
      await pool.query("update public.clients set nucleo_modo = 'real' where id = $1", [clientId]);
      const instancia = (await um<{ evolution_instance: string }>(pool, "select evolution_instance from public.clients where id = $1", [clientId])).evolution_instance;
      empresas.push({ clientId, instancia });
      for (let k = 0; k < 5; k++) {
        await receberEntrada(fresco.portas.rpc, {
          instance: instancia,
          message_id: `bump5-${e}-${k}`,
          from: `5511900001${String(e).padStart(2, "0")}${k}@s.whatsapp.net`,
          from_me: false,
          timestamp: Math.floor(Date.now() / 1000),
          type: "text",
          text: "oi, quero uma informação",
          push_name: "Ana",
        });
      }
      await amadurecer(pool, clientId);
    }
    // One due consolidation (company a, quiet for 120 s) waits behind every reply.
    await mensagem(a, "prefiro sempre à tarde, pode remarcar", 120);
    await rodarConversas(fresco.portas, { orcamentoMs: 240_000 });
    expect(ordem.filter((o) => o === "cerebro")).toHaveLength(200);
    expect(ordem[ordem.length - 1]).toBe("consolidacao");
    expect(fresco.consolidacoes).toHaveLength(1);
  }, 240_000);
});
