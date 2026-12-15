// T3-11: the consolidation job over the real SQL, with a fake model.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { falsos, type Falsos } from "./falsos";
import { um } from "./fila";

const FONE = "5511900000044@s.whatsapp.net";

describe.skipIf(!URL_DE_TESTE)("T3-11 consolidation job", () => {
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
    a = await criarEmpresa(pool, "job");
    await pool.query("update public.clients set nucleo_modo = 'observa' where id = $1", [a]);
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Ana')", [a, FONE]);
    await pool.query("insert into public.conversations (client_id, phone) values ($1,$2)", [a, FONE]);
    await pool.query("insert into public.nucleo_conversas (client_id, phone) values ($1,$2)", [a, FONE]);
  });

  const mensagem = async (texto: string, idadeSegundos = 3600) =>
    Number(
      (
        await um<{ id: string }>(
          pool,
          "insert into public.chat_messages (client_id, phone, user_message, created_at) values ($1,$2,$3, now() - make_interval(secs => $4)) returning id",
          [a, FONE, texto, idadeSegundos],
        )
      ).id,
    );
  const contar = async (tabela: string) =>
    Number((await um<{ n: string }>(pool, `select count(*) n from public.${tabela} where client_id = $1`, [a])).n);
  const consolidadaAte = async () =>
    Number((await um<{ consolidada_ate: string }>(pool, "select consolidada_ate from public.nucleo_conversas where client_id = $1", [a])).consolidada_ate);

  it("a valid answer is written (memory, pending, cost row) with modo observa", async () => {
    await mensagem("prefiro sempre à tarde, pode remarcar por favor");
    f.modeloMemoria(async () => ({
      cru: {
        memorias: [
          { texto: "prefere sempre à tarde", categoria: "preferencia", quem_disse: "cliente", vale_ate: null, substitui: null },
        ],
        pendencias: [{ quer: "remarcar a visita", ja_fez: "pediu", falta: "novo dia" }],
        resolver_pendencias: [],
        resumo: null,
      },
    }));
    const r = await f.portas.consolidar({ clientId: a, phone: FONE, modo: "observa" });
    expect(r.estado).toBe("feita");
    expect(await contar("nucleo_memorias")).toBe(1);
    expect(await contar("nucleo_pendencias")).toBe(1);
    const linha = await um<{ estado: string; tokens_entrada: number; custo_usd: string; modo: string }>(
      pool,
      "select estado, tokens_entrada, custo_usd, modo from public.nucleo_consolidacoes where client_id = $1",
      [a],
    );
    expect(linha.estado).toBe("feita");
    expect(linha.tokens_entrada).toBe(100);
    expect(linha.modo).toBe("observa");
    expect(await consolidadaAte()).toBeGreaterThan(0);
  });

  it("invalid JSON is retried by backoff: falhou row, watermark unmoved", async () => {
    const id = await mensagem("quero remarcar a visita para amanhã por favor");
    f.modeloMemoria(async () => ({ cru: { errado: true } }));
    const r = await f.portas.consolidar({ clientId: a, phone: FONE, modo: "observa" });
    expect(r.estado).toBe("falhou");
    expect(await consolidadaAte()).toBe(0);
    const linha = await um<{ estado: string; proxima_em: string }>(
      pool,
      "select estado, proxima_em from public.nucleo_consolidacoes where client_id = $1",
      [a],
    );
    expect(linha.estado).toBe("falhou");
    expect(Date.parse(linha.proxima_em)).toBeGreaterThan(Date.now());
    expect(id).toBeGreaterThan(0);
  });

  it("a timeout leaves the watermark", async () => {
    await mensagem("quero remarcar a visita para amanhã por favor");
    f.modeloMemoria(async () => {
      throw new Error("timeout");
    });
    const r = await f.portas.consolidar({ clientId: a, phone: FONE, modo: "observa" });
    expect(r.estado).toBe("falhou");
    expect(await consolidadaAte()).toBe(0);
    expect(await contar("nucleo_memorias")).toBe(0);
  });

  it("the filler batch is skipped with no call", async () => {
    const id = await mensagem("ok");
    let chamou = false;
    f.modeloMemoria(async () => {
      chamou = true;
      return { cru: { memorias: [], pendencias: [], resolver_pendencias: [], resumo: null } };
    });
    const r = await f.portas.consolidar({ clientId: a, phone: FONE, modo: "observa" });
    expect(r.estado).toBe("pulou");
    expect(chamou).toBe(false);
    expect(await consolidadaAte()).toBe(id);
    expect(await contar("nucleo_consolidacoes")).toBe(1);
  });

  it("a memory with a card number never reaches the database unmasked", async () => {
    await mensagem("meu cartão é 4111 1111 1111 1111 e prefiro à tarde");
    f.modeloMemoria(async () => ({
      cru: {
        memorias: [
          { texto: "cartão 4111 1111 1111 1111", categoria: "outro", quem_disse: "cliente", vale_ate: null, substitui: null },
        ],
        pendencias: [],
        resolver_pendencias: [],
        resumo: null,
      },
    }));
    await f.portas.consolidar({ clientId: a, phone: FONE, modo: "observa" });
    const textos = (
      await pool.query<{ texto: string }>("select texto from public.nucleo_memorias where client_id = $1", [a])
    ).rows.map((r) => r.texto);
    expect(textos.join(" ")).not.toContain("4111 1111");
  });

  it("the call receives masked text", async () => {
    await mensagem("minha senha é abc123, quero remarcar amanhã");
    let entrada = "";
    f.modeloMemoria(async (p) => {
      entrada = p.entrada;
      return { cru: { memorias: [], pendencias: [], resolver_pendencias: [], resumo: null } };
    });
    await f.portas.consolidar({ clientId: a, phone: FONE, modo: "observa" });
    expect(entrada).not.toContain("abc123");
    expect(entrada).toContain("[senha]");
  });
});
