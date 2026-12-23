import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { amadurecer, eventos, fechar, FONE, pegar, receber, texto, um } from "./fila";

describe.skipIf(!URL_DE_TESTE)("core queue SQL (spec 17.1)", () => {
  const pool = novoPool();
  afterAll(() => pool.end());
  // Claims are global: each test starts with an empty queue.
  beforeEach(() => pool.query("truncate public.nucleo_conversas, public.nucleo_eventos, public.nucleo_execucoes cascade"));

  const contar = async (sql: string, args: unknown[]) => Number((await um<{ n: string }>(pool, sql, args)).n);
  const mensagens = (id: string) => contar("select count(*) n from public.chat_messages where client_id = $1", [id]);
  const saida = async (id: string) =>
    (await pool.query("select id, parte, estado, destino, conteudo from public.nucleo_saida where client_id = $1 order by id", [id])).rows;
  const proxima = () => um<{ id: string; conteudo: string } | undefined>(pool, "select * from public.nucleo_pegar_parte()");
  const marcar = (id: string, r: string) =>
    um<{ estado: string; desistiu: boolean }>(pool, "select * from public.nucleo_marcar_parte($1,$2,$3)", [id, r, `w${id}`]);

  async function rodada(nome: string, partes: unknown[] = [texto("um"), texto("dois")]) {
    const id = await criarEmpresa(pool, nome);
    await receber(pool, id, "m1");
    await amadurecer(pool, id);
    const c = (await pegar(pool))!;
    expect(await fechar(pool, c, partes)).toBe("fechada");
    return { id, c };
  }

  it("10 messages at once: 10 rows, 10 events, one conversation", async () => {
    const id = await criarEmpresa(pool, "dez");
    await Promise.all(Array.from({ length: 10 }, (_, i) => receber(pool, id, `m${i}`)));
    expect(await mensagens(id)).toBe(10);
    expect(await contar("select versao n from public.nucleo_conversas where client_id = $1", [id])).toBe(10);
  });

  it("same webhook twice is one event and one row; the second call only attaches the media", async () => {
    const id = await criarEmpresa(pool, "dup");
    const [a, b] = await Promise.all([receber(pool, id, "x"), receber(pool, id, "x")]);
    expect([a.novo, b.novo].sort()).toEqual([false, true]);
    await receber(pool, id, "x", { media: `${id}/a.ogg` });
    expect(await mensagens(id)).toBe(1);
    expect((await um<{ media_url: string }>(pool, "select media_url from public.chat_messages where client_id=$1", [id])).media_url).toBe(`${id}/a.ogg`);
  });

  it("a sticker is saved and opens no turn; observa writes no chat row", async () => {
    const id = await criarEmpresa(pool, "figurinha");
    await receber(pool, id, "s", { abre: false });
    expect(await mensagens(id)).toBe(1);
    expect(await pegar(pool)).toBeUndefined();
    const obs = await criarEmpresa(pool, "observa");
    await receber(pool, obs, "o", { modo: "observa" });
    expect(await mensagens(obs)).toBe(0);
  });

  it("an expired lease returns the same round; the old token writes nothing", async () => {
    const id = await criarEmpresa(pool, "trava");
    await receber(pool, id, "m1");
    expect(await pegar(pool)).toBeUndefined(); // still grouping
    await amadurecer(pool, id);
    const velho = (await pegar(pool))!;
    expect(await pegar(pool)).toBeUndefined();
    await pool.query("update public.nucleo_conversas set trava_ate = now() - interval '1 second' where client_id=$1", [id]);
    const novo = (await pegar(pool))!;
    expect(novo.rodada_id).toBe(velho.rodada_id);
    expect(await fechar(pool, velho, [texto("tarde")])).toBe("perdeu_trava");
    expect(await saida(id)).toEqual([]);
    expect((await um<{ ok: boolean }>(pool, "select public.nucleo_renovar_trava($1,$2,$3) ok", [id, FONE, velho.trava_token])).ok).toBe(false);
  });

  it("O10: a dead worker's expired lease counts one failed attempt when the round is taken again", async () => {
    const id = await criarEmpresa(pool, "morta");
    const tentativas = () => contar("select coalesce(max(tentativas), 0) n from public.nucleo_eventos where client_id = $1", [id]);
    const vence = () =>
      pool.query("update public.nucleo_conversas set trava_ate = now() - interval '1 second' where client_id = $1", [id]);
    await receber(pool, id, "m1");
    await amadurecer(pool, id);
    const primeira = (await pegar(pool))!;
    // A normal claim does not count a failure.
    expect(await tentativas()).toBe(0);
    // The worker dies holding the lease: the retake counts one attempt, on the same round.
    await vence();
    const segunda = (await pegar(pool))!;
    expect(segunda.rodada_id).toBe(primeira.rodada_id);
    expect(await tentativas()).toBe(1);
    await vence();
    const terceira = (await pegar(pool))!;
    expect(await tentativas()).toBe(2);
    expect(await fechar(pool, terceira, [texto("oi")], await eventos(pool, terceira))).toBe("fechada");
  });

  it("D29: a new message means think again 3 times, then the reply goes", async () => {
    const id = await criarEmpresa(pool, "d29");
    await receber(pool, id, "m0");
    for (let i = 1; i <= 4; i++) {
      await amadurecer(pool, id);
      const c = (await pegar(pool))!;
      const lidos = await eventos(pool, c);
      await receber(pool, id, `m${i}`);
      expect(await fechar(pool, c, [texto("r")], lidos)).toBe(i <= 3 ? "repensar" : "fechada");
    }
    expect(await saida(id)).toHaveLength(1);
    expect(await contar("select count(*) n from public.nucleo_eventos where client_id=$1 and consumido_em is null", [id])).toBe(1);
  });

  it("a person who took over: no reply, only the notice", async () => {
    const id = await criarEmpresa(pool, "assumiu");
    await receber(pool, id, "m1");
    await amadurecer(pool, id);
    const c = (await pegar(pool))!;
    await pool.query("update public.dados_cliente set atendimento_ia='pause' where client_id=$1", [id]);
    expect(await fechar(pool, c, [texto("oi"), texto("aviso", { destino: "aviso" })])).toBe("pessoa");
    expect((await saida(id)).map((p) => p.destino)).toEqual(["aviso"]);
    expect(await eventos(pool, c)).toEqual([]);
  });

  it("fairness: 200 waiting of one company do not hold the other", async () => {
    const a = await criarEmpresa(pool, "cheia");
    const b = await criarEmpresa(pool, "uma");
    for (let i = 0; i < 200; i++) await receber(pool, a, `a${i}`, { fone: `550090000${i}` });
    await receber(pool, b, "b0");
    await amadurecer(pool, a);
    await amadurecer(pool, b);
    const pegas = [];
    for (let i = 0; i < 8; i++) pegas.push(await pegar(pool));
    expect(pegas.filter((p) => p?.client_id === a)).toHaveLength(5);
    expect(pegas.slice(0, 2).some((p) => p?.client_id === b)).toBe(true);
    expect(pegas.filter(Boolean)).toHaveLength(6);
  }, 30_000);

  it("parts go in order; a notice does not wait; accepted writes one row per part", async () => {
    const { id } = await rodada("ordem", [texto("um"), texto("dois"), texto("aviso", { destino: "aviso" })]);
    const um1 = (await proxima())!;
    expect(um1.conteudo).toBe("um");
    expect((await proxima())!.conteudo).toBe("aviso");
    expect(await proxima()).toBeUndefined();
    await marcar(um1.id, "aceita");
    const dois = (await proxima())!;
    expect(dois.conteudo).toBe("dois");
    await marcar(dois.id, "aceita");
    expect(await mensagens(id)).toBe(3); // the customer's and one per part; the notice writes none
    expect((await um<{ n: number }>(pool, "select public.nucleo_respostas_na_hora($1,$2) n", [id, FONE])).n).toBe(1);
  });

  it("D25: refused 3 times more, then given up and the rest dropped", async () => {
    const { id } = await rodada("recusa");
    for (let i = 0; i < 4; i++) {
      await pool.query("update public.nucleo_saida set proxima_em = now() where client_id=$1", [id]);
      const p = (await proxima())!;
      expect(p.conteudo).toBe("um");
      expect((await marcar(p.id, "recusada")).desistiu).toBe(i === 3);
    }
    expect((await saida(id)).map((p) => p.estado)).toEqual(["recusada", "descartada"]);
  });

  it("D24: a send that died becomes unknown, is never resent and holds the rest", async () => {
    const { id } = await rodada("morto");
    const p = (await proxima())!;
    await pool.query("update public.nucleo_saida set enviando_em = now() - interval '61 seconds' where id=$1", [p.id]);
    expect(await proxima()).toBeUndefined();
    expect((await saida(id))[0].estado).toBe("desconhecida");
    await marcar(p.id, "nao_achada");
    expect((await saida(id)).map((x) => x.estado)).toEqual(["desconhecida", "descartada"]);
    expect(await mensagens(id)).toBe(1);
  });

  it("D30: before the first part a new message makes it think again; after it, the parts go", async () => {
    const antes = await rodada("d30a");
    const p = (await proxima())!;
    await receber(pool, antes.id, "m2");
    const conferir = async (parte: string) => (await um<{ r: string }>(pool, "select public.nucleo_conferir_parte($1) r", [parte])).r;
    expect(await conferir(p.id)).toBe("repensar");
    expect((await saida(antes.id)).every((x) => x.estado === "descartada")).toBe(true);
    expect(await eventos(pool, antes.c)).toHaveLength(2);

    await pool.query("truncate public.nucleo_conversas, public.nucleo_eventos cascade");
    const depois = await rodada("d30b");
    const p1 = (await proxima())!;
    expect(await conferir(p1.id)).toBe("enviar");
    await marcar(p1.id, "aceita");
    await receber(pool, depois.id, "m2");
    const p2 = (await proxima())!;
    expect(await conferir(p2.id)).toBe("enviar");
    await pool.query("update public.dados_cliente set atendimento_ia='pause' where client_id=$1", [depois.id]);
    expect(await conferir(p2.id)).toBe("descartar");
  });

  describe("a person types on the company phone (12.4)", () => {
    const time = (id: string, chave: string, t: string, wa: string | null = chave) =>
      um<{ r: string }>(pool, "select public.nucleo_mensagem_do_time($1,$2,$3,$4,'manual',$5) r", [id, FONE, chave, t, wa]).then((x) => x.r);
    const contato = (id: string) =>
      um<{ atendimento_ia: string | null; ia_pausa_origem: string | null }>(
        pool, "select atendimento_ia, ia_pausa_origem from public.dados_cliente where client_id=$1", [id]);

    it("pauses as 'respondeu', never over 'botao'; reactivation clears the origin", async () => {
      const id = await criarEmpresa(pool, "time");
      await receber(pool, id, "m1");
      expect(await time(id, "t1", "Oi, sou eu")).toBe("pausou");
      expect(await time(id, "t1", "Oi, sou eu")).toBe("repetida");
      expect(await contato(id)).toEqual({ atendimento_ia: "pause", ia_pausa_origem: "respondeu" });
      expect(await time(id, "t2", "Atendimento finalizado")).toBe("reativou");
      expect(await contato(id)).toEqual({ atendimento_ia: "reativada", ia_pausa_origem: null });
      await pool.query("update public.dados_cliente set atendimento_ia='pause', ia_pausa_origem='botao' where client_id=$1", [id]);
      await time(id, "t3", "já vi");
      expect(await contato(id)).toEqual({ atendimento_ia: "pause", ia_pausa_origem: "botao" });
      expect(await mensagens(id)).toBe(3);
    });

    it("a person who writes first to somebody new pauses the AI for that contact", async () => {
      const id = await criarEmpresa(pool, "time-primeiro");
      expect(await time(id, "t1", "Oi, aqui é o dono")).toBe("pausou");
      expect(await contato(id)).toEqual({ atendimento_ia: "pause", ia_pausa_origem: "respondeu" });
      await receber(pool, id, "m1");
      expect(await contato(id)).toEqual({ atendimento_ia: "pause", ia_pausa_origem: "respondeu" });
    });

    it("our echo is not a person", async () => {
      const { id } = await rodada("eco");
      const p = (await proxima())!;
      expect(await time(id, "e1", "um", null)).toBe("eco");
      await marcar(p.id, "aceita");
      expect(await time(id, `w${p.id}`, "um")).toBe("eco");
      expect((await contato(id)).atendimento_ia).toBeNull();
    });
  });

  it("the team's answer enters as an event and does not close the request", async () => {
    const id = await criarEmpresa(pool, "orienta");
    const h = await um<{ id: string }>(pool, "insert into public.handoffs (client_id, phone) values ($1,$2) returning id", [id, FONE]);
    const ordem = () => um<{ r: string | null }>(pool, "select public.nucleo_orientacao($1,$2,'pode',null) r", [id, h.id]);
    expect((await ordem()).r).toBe(FONE);
    expect((await ordem()).r).toBeNull();
    const row = await um<{ closed_at: unknown; executando_em: unknown }>(pool, "select closed_at, executando_em from public.handoffs where id=$1", [h.id]);
    expect(row.closed_at).toBeNull();
    expect(row.executando_em).not.toBeNull();
    expect((await pegar(pool))!.client_id).toBe(id);
  });

  it("a new company is born on the core, with the moment stamped", async () => {
    const id = await criarEmpresa(pool, "nasce");
    const e = await um<{ nucleo_modo: string; d: unknown }>(pool, "select nucleo_modo, nucleo_real_desde d from public.clients where id=$1", [id]);
    expect(e.nucleo_modo).toBe("real");
    expect(e.d).not.toBeNull();
  });

  it("turning a company to real stamps the moment", async () => {
    const id = await criarEmpresa(pool, "real");
    await pool.query("update public.clients set nucleo_modo='observa', nucleo_real_desde=null where id=$1", [id]);
    await pool.query("update public.clients set nucleo_modo='real' where id=$1", [id]);
    expect((await um<{ d: unknown }>(pool, "select nucleo_real_desde d from public.clients where id=$1", [id])).d).not.toBeNull();
  });

  it("the browser role reaches nothing of the core", async () => {
    const c = await pool.connect();
    try {
      for (const sql of [
        "select * from public.nucleo_eventos",
        "select * from public.nucleo_saida",
        "select public.nucleo_tem_trabalho()",
        "select * from public.nucleo_pegar_conversa()",
      ]) {
        await c.query("set role authenticated");
        await expect(c.query(sql)).rejects.toMatchObject({ code: "42501" });
        await c.query("reset role");
      }
    } finally {
      await c.query("reset role");
      c.release();
    }
  });
});
