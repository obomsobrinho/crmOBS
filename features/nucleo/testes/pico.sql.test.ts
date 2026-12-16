// The mandatory peak bump of phase 1: three companies at the same second, a fake brain of 3 s and a
// fake Evolution. It drives the core the way the routes do: each message wakes a run that waits for
// that conversation, and a "cron" picks up whatever is left.
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { receberEntrada, type CorpoDaEntrada } from "../server/entrada";
import { rodarNucleo } from "../server/rodar";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { falsos, type Falsos } from "./falsos";
import { um } from "./fila";

const CEREBRO_MS = 3_000;
const dormir = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const fone = (n: number) => `55119000${String(n).padStart(5, "0")}@s.whatsapp.net`;
const REPETIDO = fone(1);

type Empresa = { id: string; instancia: string };
type Saida = { quando: number; instancia: string; destino: string; texto: string };

describe.skipIf(!URL_DE_TESTE)("núcleo: bump de pico", () => {
  let pool: pg.Pool;
  let A: Empresa;
  let B: Empresa;
  let C: Empresa;
  let n = 0;

  beforeAll(() => {
    pool = novoPool(40);
  });
  afterAll(() => pool.end());

  async function empresa(nome: string): Promise<Empresa> {
    const id = await criarEmpresa(pool, nome);
    const r = await um<{ evolution_instance: string }>(
      pool,
      "update public.clients set nucleo_modo = 'real' where id = $1 returning evolution_instance",
      [id],
    );
    return { id, instancia: r.evolution_instance };
  }

  /** Clean queue, three fresh companies, and a world that runs like production. */
  async function mundo(extra: { antesDoCerebro?: (phone: string, clientId: string) => Promise<void> } = {}) {
    await pool.query(
      "truncate public.nucleo_saida, public.nucleo_passos, public.nucleo_acoes, public.nucleo_execucoes, public.nucleo_eventos, public.nucleo_conversas cascade",
    );
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    A = await empresa("A");
    B = await empresa("B");
    C = await empresa("C");
    const f: Falsos = falsos(pool);
    const saidas: Saida[] = [];
    f.portas.dormir = dormir;
    const enviar = f.portas.enviar;
    f.portas.enviar = async (instancia, destino, conteudo, digitando) => {
      const r = await enviar(instancia, destino, conteudo, digitando);
      saidas.push({ quando: Date.now(), instancia, destino, texto: "texto" in conteudo ? conteudo.texto : "" });
      return r;
    };
    f.cerebro(async (p) => {
      await extra.antesDoCerebro?.(p.phone, p.clientId);
      await dormir(CEREBRO_MS);
      return { mensagens: [`resposta ${p.clientId} ${p.phone} ${p.mensagem}`] };
    });
    const chamadas: Promise<unknown>[] = [];
    let ligado = true;
    const cron = (async () => {
      while (ligado) {
        const t = await um<{ t: boolean }>(pool, "select public.nucleo_tem_trabalho() t");
        if (t.t) chamadas.push(rodarNucleo(f.portas));
        await dormir(1_000);
      }
    })();
    const entrar = async (e: Empresa, from: string, texto: string, mais: Partial<CorpoDaEntrada> = {}) => {
      const r = await receberEntrada(f.portas.rpc, {
        instance: e.instancia,
        message_id: `P${++n}`,
        from,
        from_me: false,
        timestamp: Math.floor(Date.now() / 1000),
        type: "text",
        text: texto,
        push_name: "x",
        ...mais,
      });
      if (r.acordar) chamadas.push(rodarNucleo(f.portas, { esperar: r.acordar }));
      return r.status;
    };
    /** Waits until nothing is pending, then stops the cron. */
    const assentar = async (limiteMs = 60_000) => {
      const fim = Date.now() + limiteMs;
      for (;;) {
        const r = await um<{ n: string }>(
          pool,
          `select (select count(*) from public.nucleo_eventos where consumido_em is null and desistiu_em is null)
                + (select count(*) from public.nucleo_saida where estado in ('pendente','enviando')) n`,
        );
        if (Number(r.n) === 0 || Date.now() > fim) break;
        await dormir(500);
      }
      ligado = false;
      await cron;
    };
    return { f, saidas, chamadas, entrar, assentar };
  }

  const dez = async (m: Awaited<ReturnType<typeof mundo>>) => {
    for (let i = 1; i <= 10; i++) {
      await m.entrar(A, REPETIDO, `parte ${i}`);
      await dormir(300);
    }
  };
  const audioEDois = async (m: Awaited<ReturnType<typeof mundo>>) => {
    await m.entrar(C, fone(50), "", { type: "audio" });
    await m.entrar(C, fone(50), "texto um");
    await m.entrar(C, fone(50), "texto dois");
  };
  const primeiraDe = (saidas: Saida[], e: Empresa, desde: number) =>
    Math.min(...saidas.filter((s) => s.instancia === e.instancia).map((s) => s.quando)) - desde;

  it("três empresas no mesmo segundo", { timeout: 240_000 }, async () => {
    // Alone first, to have a reference for A and C.
    const sozinha = async (e: () => Empresa, o: (m: Awaited<ReturnType<typeof mundo>>) => Promise<void>) => {
      const m = await mundo();
      const t0 = Date.now();
      await o(m);
      await m.assentar();
      const t = primeiraDe(m.saidas, e(), t0);
      await Promise.all(m.chamadas);
      return t;
    };
    const aSozinha = await sozinha(() => A, dez);
    const cSozinha = await sozinha(() => C, audioEDois);

    // The peak.
    let matar = true;
    let soltar: () => void = () => {};
    const preso = new Promise<void>((ok) => (soltar = ok));
    const comecaram: string[] = [];
    const ASSUMIDA = fone(2);
    const MORTA = fone(3);
    const m = await mundo({
      antesDoCerebro: async (phone, clientId) => {
        comecaram.push(`${clientId} ${phone}`);
        // The first worker on this conversation dies in the middle of the round.
        if (phone === MORTA && matar) {
          matar = false;
          await preso;
        }
      },
    });
    const doB = Array.from({ length: 12 }, (_, i) => fone(i + 1));
    const t0 = Date.now();
    const assumir = (async () => {
      while (!comecaram.includes(`${B.id} ${ASSUMIDA}`)) await dormir(100);
      await m.entrar(B, ASSUMIDA, "deixa comigo", { from_me: true });
    })();
    const derrubar = (async () => {
      while (!comecaram.includes(`${B.id} ${MORTA}`)) await dormir(100);
      // A dead worker stops renewing: the lease runs out.
      await pool.query("update public.nucleo_conversas set trava_ate = now() - interval '1 second' where client_id = $1 and phone = $2", [B.id, MORTA]);
    })();
    await Promise.all([
      dez(m),
      audioEDois(m),
      ...doB.map((p) => m.entrar(B, p, `oi de ${p}`)),
      m.entrar(B, fone(5), "duas vezes", { message_id: "DUPLO" }),
      m.entrar(B, fone(5), "duas vezes", { message_id: "DUPLO" }),
    ]);
    await assumir;
    await derrubar;
    await m.assentar(90_000);
    soltar();
    await Promise.all(m.chamadas);

    const respostas = (e: Empresa, phone: string) => m.saidas.filter((s) => s.instancia === e.instancia && s.destino === phone);

    // A: the ten messages in one answer.
    expect(respostas(A, REPETIDO)).toHaveLength(1);
    for (let i = 1; i <= 10; i++) expect(respostas(A, REPETIDO)[0].texto).toContain(`parte ${i}`);
    // C: one answer with the audio and the two texts.
    expect(respostas(C, fone(50))).toHaveLength(1);
    expect(respostas(C, fone(50))[0].texto).toContain("quero marcar \n texto um \n texto dois");
    // B: everyone answered once, except the one a person took over.
    for (const p of doB) expect(respostas(B, p), p).toHaveLength(p === ASSUMIDA ? 0 : 1);
    // No answer in the wrong company or conversation, the repeated phone included.
    for (const s of m.saidas) {
      const dona = [A, B, C].find((e) => e.instancia === s.instancia)!;
      expect(s.texto.startsWith(`resposta ${dona.id} ${s.destino} `)).toBe(true);
    }
    expect(respostas(B, REPETIDO)[0].texto).not.toContain("parte");
    expect(m.saidas).toHaveLength(1 + 1 + 11);
    // The duplicate is one event.
    const duplo = await um<{ n: string }>(pool, "select count(*) n from public.nucleo_eventos where chave = 'DUPLO'");
    expect(Number(duplo.n)).toBe(1);
    // Nothing left and nothing doubled in the outbox.
    const resto = await um<{ eventos: string; dobradas: string; aceitas: string }>(
      pool,
      `select (select count(*) from public.nucleo_eventos where consumido_em is null) eventos,
              (select count(*) from (select client_id, phone, conteudo from public.nucleo_saida
                                      where estado <> 'descartada' group by 1,2,3 having count(*) > 1) d) dobradas,
              (select count(*) from public.nucleo_saida where estado = 'aceita') aceitas`,
    );
    expect(resto).toEqual({ eventos: "0", dobradas: "0", aceitas: "13" });
    // A and C do not wait for B.
    const tempos = { aSozinha, aNoPico: primeiraDe(m.saidas, A, t0), cSozinha, cNoPico: primeiraDe(m.saidas, C, t0), bUltima: Math.max(...m.saidas.filter((s) => s.instancia === B.instancia).map((s) => s.quando)) - t0 };
    console.log("tempos do pico (ms):", JSON.stringify(tempos));
    expect(Math.abs(tempos.aNoPico - tempos.aSozinha)).toBeLessThanOrEqual(1_000);
    expect(Math.abs(tempos.cNoPico - tempos.cSozinha)).toBeLessThanOrEqual(1_000);
  });
});
