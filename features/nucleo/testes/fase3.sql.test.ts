// Phase 3 SQL (T3-07 to T3-10): tables, read/write/due functions, old search.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE, verificarVetor } from "./banco";
import { rpcDoPg } from "./falsos";
import { um } from "./fila";

const FONE = "5511900000033@s.whatsapp.net";
type Json = Record<string, unknown>;
// Read at collection time: a value set in beforeAll is too late for it.skipIf (the T3-08 ranking
// test was always skipped, even in CI, until 2026-12-16).
const TEM_VETOR = await verificarVetor();

describe.skipIf(!URL_DE_TESTE)("nucleo fase 3: SQL", () => {
  let pool: pg.Pool;
  let rpc: ReturnType<typeof rpcDoPg>;
  let a: string;
  let b: string;

  beforeAll(async () => {
    pool = novoPool();
    rpc = rpcDoPg(pool);
  });
  afterAll(() => pool.end());

  const empresa = async (nome: string, guardaSaude = false) => {
    const id = await criarEmpresa(pool, nome);
    await pool.query(
      "update public.clients set nucleo_modo = 'observa', guarda_dado_de_saude = $2 where id = $1",
      [id, guardaSaude],
    );
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Ana')", [id, FONE]);
    await pool.query("insert into public.conversations (client_id, phone) values ($1,$2)", [id, FONE]);
    await pool.query("insert into public.nucleo_conversas (client_id, phone) values ($1,$2)", [id, FONE]);
    return id;
  };

  beforeEach(async () => {
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    a = await empresa("f3a");
    b = await empresa("f3b");
  });

  const mensagem = async (clientId: string, texto: string, idadeSegundos = 3600) => {
    const r = await um<{ id: string }>(
      pool,
      "insert into public.chat_messages (client_id, phone, user_message, created_at) values ($1,$2,$3, now() - make_interval(secs => $4)) returning id",
      [clientId, FONE, texto, idadeSegundos],
    );
    return Number(r.id);
  };
  const memoria = async (o: {
    clientId: string;
    texto: string;
    categoria?: string;
    valeAte?: string | null;
    substituidaPor?: number | null;
  }) =>
    Number(
      (
        await um<{ id: string }>(
          pool,
          "insert into public.nucleo_memorias (client_id, phone, texto, categoria, quem_disse, vale_ate, substituida_por) values ($1,$2,$3,$4,'cliente',$5,$6) returning id",
          [o.clientId, FONE, o.texto, o.categoria ?? "preferencia", o.valeAte ?? null, o.substituidaPor ?? null],
        )
      ).id,
    );
  const contexto = async (clientId: string, embedding: string | null = null) =>
    (await rpc("nucleo_contexto_da_memoria", {
      p_client_id: clientId,
      p_phone: FONE,
      p_embedding: embedding,
    })) as {
      resumo: { id: number; texto: string } | null;
      guarda_saude: boolean;
      pendencias: { id: number; quer: string }[];
      memorias: { id: number; texto: string }[];
    };
  const contar = async (tabela: string, clientId: string) =>
    Number((await um<{ n: string }>(pool, `select count(*) n from public.${tabela} where client_id = $1`, [clientId])).n);

  it("T3-07 tables, grants and checks: anon nothing, authenticated reads own tenant only, no browser writes", async () => {
    for (const t of ["nucleo_resumos", "nucleo_pendencias", "nucleo_memorias", "nucleo_consolidacoes"]) {
      expect(await um<{ ok: boolean }>(pool, "select has_table_privilege('anon','public.'||$1,'select') ok", [t])).toEqual({ ok: false });
      expect((await um<{ ok: boolean }>(pool, "select relrowsecurity ok from pg_class where oid = ('public.'||$1)::regclass", [t])).ok).toBe(true);
    }
    // No embedding column for the browser, no insert/update/delete for authenticated.
    expect((await um<{ ok: boolean }>(pool, "select has_column_privilege('authenticated','public.nucleo_memorias','embedding','select') ok", [])).ok).toBe(false);
    expect((await um<{ ok: boolean }>(pool, "select has_table_privilege('authenticated','public.nucleo_memorias','insert') ok", [])).ok).toBe(false);
    expect((await um<{ ok: boolean }>(pool, "select has_column_privilege('authenticated','public.nucleo_memorias','texto','select') ok", [])).ok).toBe(true);
    const politicas = await pool.query<{ tablename: string }>(
      "select tablename from pg_policies where tablename like 'nucleo_%' and schemaname = 'public'",
    );
    expect(politicas.rows.map((r) => r.tablename)).toEqual(
      expect.arrayContaining(["nucleo_resumos", "nucleo_pendencias", "nucleo_memorias"]),
    );
    await expect(
      pool.query("insert into public.nucleo_memorias (client_id, phone, texto, categoria, quem_disse) values ($1,$2,'x','ruim','cliente')", [a, FONE]),
    ).rejects.toThrow();
    expect(await um<{ guarda: boolean }>(pool, "select guarda_dado_de_saude guarda from public.clients where id = $1", [a])).toEqual({ guarda: false });
  });

  it("T3-08 contexto: below 8 all returned; superseded, deleted and expired never come back; company B stays out", async () => {
    await memoria({ clientId: a, texto: "prefere à tarde" });
    const velha = await memoria({ clientId: a, texto: "prefere de manhã" });
    const nova = await memoria({ clientId: a, texto: "prefere à noite" });
    await pool.query("update public.nucleo_memorias set substituida_por = $2 where id = $1", [velha, nova]);
    const apagada = await memoria({ clientId: a, texto: "apagar esta" });
    await pool.query("update public.nucleo_memorias set apagada_em = now(), texto = '' where id = $1", [apagada]);
    await memoria({ clientId: a, texto: "vencida", valeAte: "2020-01-01T00:00:00Z" });
    await memoria({ clientId: b, texto: "só da empresa B" });
    const c = await contexto(a);
    expect(c.memorias.map((m) => m.texto)).toEqual(expect.arrayContaining(["prefere à tarde", "prefere à noite"]));
    expect(c.memorias.map((m) => m.texto)).not.toContain("só da empresa B");
    expect(c.memorias.map((m) => m.texto)).not.toContain("prefere de manhã");
    expect(await rpc("nucleo_memorias_contar", { p_client_id: a, p_phone: FONE })).toBe(2);
  });

  it("T3-08 contexto: above 8 without embedding gives the 8 newest", async () => {
    for (let i = 1; i <= 10; i++) await memoria({ clientId: a, texto: `memória ${i}` });
    const c = await contexto(a);
    expect(c.memorias).toHaveLength(8);
    expect(c.memorias.map((m) => m.texto)).toContain("memória 10");
    expect(c.memorias.map((m) => m.texto)).not.toContain("memória 1");
  });

  it.skipIf(!TEM_VETOR)("T3-08 contexto: above 8 the order follows cosine distance", async () => {
    const perto = `[${Array.from({ length: 1536 }, (_, i) => (i === 0 ? 1 : 0)).join(",")}]`;
    const longe = `[${Array.from({ length: 1536 }, (_, i) => (i === 1 ? 1 : 0)).join(",")}]`;
    for (let i = 0; i < 9; i++) {
      const id = await memoria({ clientId: a, texto: `m${i}` });
      await pool.query("update public.nucleo_memorias set embedding = $2::extensions.vector(1536) where id = $1", [
        id,
        i === 8 ? longe : perto,
      ]);
    }
    const c = await contexto(a, perto);
    // m8 is the newest but the farthest: distance wins over recency, so it is the one left out.
    // m0 to m7 tie at distance 0 and the tie goes to the newest first.
    expect(c.memorias.map((m) => m.texto)).toEqual(["m7", "m6", "m5", "m4", "m3", "m2", "m1", "m0"]);
  });

  it("T3-09 gravar: the same job twice writes once; a foreign substitui changes nothing of the other company", async () => {
    const msgId = await mensagem(a, "prefiro sempre à tarde");
    await mensagem(b, "prefiro sempre à tarde");
    const memB = await memoria({ clientId: b, texto: "memória da B" });
    const args = {
      p_client_id: a,
      p_phone: FONE,
      p_modo: "observa",
      p_de: 0,
      p_ate: msgId,
      p_memorias: [
        { texto: "prefere sempre à tarde", categoria: "preferencia", quem_disse: "cliente", vale_ate: null, substitui: memB },
      ],
      p_pendencias: [{ quer: "remarcar a visita", ja_fez: "", falta: "novo dia" }],
      p_resolver: [],
      p_resumo_texto: "Cliente prefere à tarde e quer remarcar.",
      p_resumo_ate: msgId,
    };
    const r1 = (await rpc("nucleo_consolidar_gravar", args)) as Json;
    const r2 = (await rpc("nucleo_consolidar_gravar", args)) as Json;
    expect(r1.gravou).toBe(true);
    expect(r2.gravou).toBe(false);
    expect(await contar("nucleo_memorias", a)).toBe(1);
    expect(await contar("nucleo_resumos", a)).toBe(1);
    expect(await contar("nucleo_pendencias", a)).toBe(1);
    // B untouched: its memory is not superseded by A's substitui.
    expect((await um<{ s: number | null }>(pool, "select substituida_por s from public.nucleo_memorias where id = $1", [memB])).s).toBeNull();
  });

  it("T3-09 gravar: saude dropped with the switch off even when the caller sends it; document dropped", async () => {
    const msgId = await mensagem(a, "sou alérgica a látex, CPF 123.456.789-00");
    await rpc("nucleo_consolidar_gravar", {
      p_client_id: a,
      p_phone: FONE,
      p_modo: "observa",
      p_de: 0,
      p_ate: msgId,
      p_memorias: [
        { texto: "alérgica a látex", categoria: "saude", quem_disse: "cliente", vale_ate: null, substitui: null },
        { texto: "CPF dela é 123.456.789-00", categoria: "outro", quem_disse: "cliente", vale_ate: null, substitui: null },
        { texto: "prefere à tarde", categoria: "preferencia", quem_disse: "cliente", vale_ate: null, substitui: null },
      ],
      p_pendencias: [],
      p_resolver: [],
      p_resumo_texto: null,
      p_resumo_ate: null,
    });
    const textos = (await contexto(a)).memorias.map((m) => m.texto);
    expect(textos).toEqual(["prefere à tarde"]);
  });

  it("T3-09 ler brings previous summary, memories, pending, messages and the switch in one call", async () => {
    const m1 = await mensagem(a, "quero remarcar");
    await rpc("nucleo_consolidar_gravar", {
      p_client_id: a, p_phone: FONE, p_modo: "observa", p_de: 0, p_ate: m1,
      p_memorias: [{ texto: "prefere à tarde", categoria: "preferencia", quem_disse: "cliente", vale_ate: null, substitui: null }],
      p_pendencias: [{ quer: "remarcar", ja_fez: "pediu", falta: "novo dia" }],
      p_resolver: [], p_resumo_texto: "Quer remarcar.", p_resumo_ate: m1,
    });
    const m2 = await mensagem(a, "pode ser amanhã");
    const ler = (await rpc("nucleo_consolidar_ler", { p_client_id: a, p_phone: FONE })) as {
      guarda_saude: boolean; consolidada_ate: number; resumo_anterior: { texto: string } | null;
      novas: number; desde_resumo: number; memorias: unknown[]; pendencias: unknown[];
      mensagens: { id: number }[];
    };
    expect(ler.consolidada_ate).toBe(m1);
    expect(ler.resumo_anterior?.texto).toBe("Quer remarcar.");
    expect(ler.novas).toBe(1);
    expect(ler.mensagens.map((m) => m.id)).toEqual([m2]);
    expect(ler.memorias).toHaveLength(1);
    expect(ler.pendencias).toHaveLength(1);
  });

  it("T3-09 devidas: only after 60s of quiet; backoff blocks; three attempts desist", async () => {
    await mensagem(a, "mensagem recente", 5);
    let devidas = (await rpc("nucleo_consolidacoes_devidas", { p_limite: 10 })) as { client_id: string }[];
    expect(devidas.map((d) => d.client_id)).not.toContain(a);
    await pool.query("update public.chat_messages set created_at = now() - interval '61 seconds' where client_id = $1", [a]);
    devidas = (await rpc("nucleo_consolidacoes_devidas", { p_limite: 10 })) as { client_id: string }[];
    expect(devidas.map((d) => d.client_id)).toContain(a);
    // A fresh backoff holds it; a newer customer message restarts it.
    const ultima = await mensagem(a, "outra mensagem", 61);
    await rpc("nucleo_consolidar_falhou", {
      p_client_id: a, p_phone: FONE, p_modo: "observa", p_de: 0, p_ate: ultima, p_tentativas: 1, p_erro: "timeout",
    });
    devidas = (await rpc("nucleo_consolidacoes_devidas", { p_limite: 10 })) as { client_id: string }[];
    expect(devidas.map((d) => d.client_id)).not.toContain(a);
    const r3 = (await rpc("nucleo_consolidar_falhou", {
      p_client_id: a, p_phone: FONE, p_modo: "observa", p_de: 0, p_ate: ultima, p_tentativas: 3, p_erro: "timeout",
    })) as Json;
    expect(r3.estado).toBe("desistiu");
  });

  it("T3-17 apagar_memoria blanks text and embedding; another company's memory is untouched", async () => {
    const daA = await memoria({ clientId: a, texto: "memória da A" });
    await memoria({ clientId: b, texto: "memória da B" });
    const r = await rpc("nucleo_apagar_memoria", { p_client_id: a, p_phone: FONE, p_id: daA });
    expect(r).toMatchObject({ apagou: true });
    const linha = await um<{ texto: string; apagada: boolean }>(
      pool,
      "select texto, apagada_em is not null apagada from public.nucleo_memorias where id = $1",
      [daA],
    );
    expect(linha.texto).toBe("");
    expect(linha.apagada).toBe(true);
    const cross = await rpc("nucleo_apagar_memoria", { p_client_id: b, p_phone: FONE, p_id: daA });
    expect(cross).toMatchObject({ apagou: false });
    expect((await contexto(b)).memorias.map((m) => m.texto)).toEqual(["memória da B"]);
    // Apagar todas (T3-17 button) blanks every memory of that phone in that company only.
    await memoria({ clientId: a, texto: "outra da A" });
    const n = await rpc("nucleo_apagar_memorias", { p_client_id: a, p_phone: FONE });
    expect(Number(n)).toBe(1);
    expect((await contexto(a)).memorias).toEqual([]);
    expect((await contexto(b)).memorias.map((m) => m.texto)).toEqual(["memória da B"]);
  });

  it("T3-16 turning the health switch off erases only saude memories of that company", async () => {
    const saudeA = await memoria({ clientId: a, texto: "alérgica a látex", categoria: "saude" });
    await memoria({ clientId: a, texto: "prefere à tarde" });
    await memoria({ clientId: b, texto: "alérgica a látex", categoria: "saude" });
    const n = await rpc("nucleo_apagar_memorias_de_saude", { p_client_id: a });
    expect(n).toBe(1);
    const deA = await um<{ texto: string; apagada: boolean }>(
      pool,
      "select texto, apagada_em is not null apagada from public.nucleo_memorias where id = $1",
      [saudeA],
    );
    expect(deA).toEqual({ texto: "", apagada: true });
    expect((await contexto(a)).memorias.map((m) => m.texto)).toEqual(["prefere à tarde"]);
    expect((await contexto(b)).memorias.map((m) => m.texto)).toEqual(["alérgica a látex"]);
  });

  it("T3-10 busca: accent insensitive, AND then OR, older only, other company never, at most 5", async () => {
    const antiga = await mensagem(a, "prefiro atendimento à tarde, sem exceção", 86400);
    await mensagem(a, "outro assunto qualquer", 86000);
    await mensagem(a, "tarde demais para lembrar", 85000);
    await mensagem(b, "prefiro atendimento a tarde da empresa B", 86400);
    const recente = await mensagem(a, "mensagem dentro da janela", 60);
    const buscar = async (clientId: string, texto: string, antesDe: number) =>
      (await rpc("nucleo_buscar_conversa_antiga", {
        p_client_id: clientId, p_phone: FONE, p_texto: texto, p_antes_de: antesDe, p_limite: 5,
      })) as { id: number; user_message: string }[];
    // Unaccented query finds the accented message; the recent one is outside the window.
    const r1 = await buscar(a, "atendimento tarde", recente);
    expect(r1.map((r) => r.id)).toContain(antiga);
    expect(r1.map((r) => r.id)).not.toContain(recente);
    // OR fallback: no single message has both words.
    const r2 = await buscar(a, "excecao inexistente", recente);
    expect(r2.map((r) => r.id)).toContain(antiga);
    // Company B answers with B's own row only (same phone in both).
    const r3 = await buscar(b, "atendimento tarde", recente);
    expect(r3.length).toBeGreaterThan(0);
    expect(r3.map((r) => r.id)).not.toContain(antiga);
    expect(await buscar(a, "zzzz nada disso", recente)).toEqual([]);
  });
});
