// The bumps of spec 17.2 that phase 1 covers, plus D29 and D30, through the worker and the sender.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarDados } from "../server/dados";
import { enviarPendentes, resolverDesconhecidas } from "../server/enviar";
import { receberEntrada } from "../server/entrada";
import { processarConversa, rodarConversas } from "../server/worker";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { falsos, type Falsos } from "./falsos";
import { amadurecer, um } from "./fila";

const FONE = "5511900000007@s.whatsapp.net";

describe.skipIf(!URL_DE_TESTE)("núcleo: pancadas da fase 1", () => {
  let pool: pg.Pool;
  let clientId: string;
  let instance: string;
  let f: Falsos;
  let n = 0;

  beforeAll(() => {
    pool = novoPool();
  });
  afterAll(() => pool.end());
  beforeEach(async () => {
    await pool.query(
      "truncate public.nucleo_saida, public.nucleo_passos, public.nucleo_acoes, public.nucleo_execucoes, public.nucleo_eventos, public.nucleo_conversas cascade",
    );
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    clientId = await criarEmpresa(pool, "pancada");
    instance = (
      await um<{ evolution_instance: string }>(
        pool,
        "update public.clients set nucleo_modo = 'real' where id = $1 returning evolution_instance",
        [clientId],
      )
    ).evolution_instance;
    f = falsos(pool);
  });

  const chegou = (texto: string) =>
    receberEntrada(f.portas.rpc, {
      instance,
      message_id: `K${++n}-${clientId}`,
      from: FONE,
      from_me: false,
      timestamp: Math.floor(Date.now() / 1000),
      type: "text",
      text: texto,
    });
  const trabalhar = async () => {
    await amadurecer(pool, clientId);
    await rodarConversas(f.portas);
  };
  const enviar = () => enviarPendentes(f.portas);
  /** Rounds until nothing is left. */
  const assentar = async () => {
    for (let i = 0; i < 6; i++) {
      await trabalhar();
      await enviar();
    }
  };
  const textos = () => f.enviadas.map((e) => e.texto);
  const pausar = () =>
    pool.query(
      "update public.dados_cliente set atendimento_ia = 'pause', ia_pausa_origem = 'botao' where client_id = $1 and telefone = $2",
      [clientId, FONE],
    );
  const pendentes = async () =>
    Number(
      (
        await um<{ n: string }>(
          pool,
          `select (select count(*) from public.nucleo_eventos where client_id = $1 and consumido_em is null and desistiu_em is null)
                + (select count(*) from public.nucleo_saida where client_id = $1 and estado in ('pendente','enviando')) n`,
          [clientId],
        )
      ).n,
    );

  it("mensagem enquanto a IA pensa: ela pensa de novo e responde tudo uma vez", async () => {
    let primeira = true;
    f.cerebro(async (p) => {
      if (primeira) {
        primeira = false;
        await chegou("e amanhã?");
      }
      return { mensagens: [`r: ${p.mensagem}`] };
    });
    await chegou("tem horário?");
    await assentar();
    expect(textos()).toEqual(["r: tem horário? \n e amanhã?"]);
  });

  it("D29: no máximo três recomeços, depois responde tudo junto", async () => {
    let i = 0;
    f.cerebro(async (p) => {
      if (i < 6) await chegou(`m${++i}`);
      return { mensagens: [`r: ${p.mensagem}`] };
    });
    await chegou("oi");
    for (let k = 0; k < 4; k++) await trabalhar();
    await enviar();
    expect(f.pedidos).toHaveLength(4);
    expect(textos()).toEqual(["r: oi \n m1 \n m2 \n m3"]);
  });

  it("D30: mensagem antes da primeira parte sair: nada vai e a resposta nova leva as duas", async () => {
    await chegou("um");
    await trabalhar();
    await chegou("dois");
    await enviar();
    expect(textos()).toEqual([]);
    await assentar();
    expect(textos()).toEqual(["resposta: um \n dois"]);
  });

  it("D30: mensagem depois da primeira parte: o resto sai e a nova ganha a resposta dela", async () => {
    f.cerebro((p) => ({ mensagens: p.mensagem === "um" ? ["parte A", "parte B"] : [`r: ${p.mensagem}`] }));
    let mandou = false;
    const original = f.portas.enviar;
    f.portas.enviar = async (...a) => {
      const r = await original(...a);
      if (!mandou) {
        mandou = true;
        await chegou("dois");
      }
      return r;
    };
    await chegou("um");
    await assentar();
    expect(textos()).toEqual(["parte A", "parte B", "r: dois"]);
  });

  it("T2-44 before sending, the recheck sees the AI turned off by hand (button): nothing goes out", async () => {
    await chegou("um");
    await trabalhar();
    await pausar();
    await enviar();
    expect(textos()).toEqual([]);
    expect(await pendentes()).toBe(0);
  });

  it("T2-44 turned off between two parts: the second does not go out", async () => {
    f.cerebro(() => ({ mensagens: ["parte A", "parte B"] }));
    const original = f.portas.enviar;
    f.portas.enviar = async (...a) => {
      const r = await original(...a);
      await pausar();
      return r;
    };
    await chegou("um");
    await assentar();
    expect(textos()).toEqual(["parte A"]);
    expect(await pendentes()).toBe(0);
  });

  it("worker morto depois de pegar a conversa: outro responde uma vez", async () => {
    await chegou("um");
    await amadurecer(pool, clientId);
    expect(await criarDados(f.portas.rpc).pegarConversa()).not.toBeNull();
    await rodarConversas(f.portas);
    expect(f.pedidos).toHaveLength(0);
    await pool.query("update public.nucleo_conversas set trava_ate = now() - interval '1 second' where client_id = $1", [clientId]);
    await assentar();
    expect(textos()).toEqual(["resposta: um"]);
  });

  it("worker morto depois de fechar a rodada: o envio acha as partes e manda", async () => {
    await chegou("um");
    await trabalhar();
    expect(textos()).toEqual([]);
    await enviar();
    expect(textos()).toEqual(["resposta: um"]);
  });

  it("morto no meio do envio: vira desconhecida e nunca é reenviada", async () => {
    await chegou("um");
    await trabalhar();
    expect(await criarDados(f.portas.rpc).pegarParte()).not.toBeNull();
    await pool.query("update public.nucleo_saida set enviando_em = now() - interval '2 minutes' where client_id = $1", [clientId]);
    await enviar();
    await resolverDesconhecidas(f.portas);
    await enviar();
    expect(textos()).toEqual([]);
    expect(await pendentes()).toBe(0);
  });

  it("sem tempo na chamada: solta a conversa sem contar falha e a próxima responde", async () => {
    await chegou("um");
    await amadurecer(pool, clientId);
    const pega = await criarDados(f.portas.rpc).pegarConversa();
    await processarConversa(f.portas, pega!, Date.now() - 269_000, 270_000);
    expect(f.pedidos).toHaveLength(0);
    const e = await um<{ tentativas: number }>(pool, "select tentativas from public.nucleo_eventos where client_id = $1", [clientId]);
    expect(e.tentativas).toBe(0);
    await assentar();
    expect(textos()).toEqual(["resposta: um"]);
  });
});
