// The path entrada -> worker -> outbox -> sender on the real SQL, with a fake brain and Evolution.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentError } from "@/lib/agent";
import { enviarPendentes, resolverDesconhecidas } from "../server/enviar";
import { receberEntrada, type CorpoDaEntrada } from "../server/entrada";
import { reconciliar } from "../server/reconciliar";
import { rodarNucleo } from "../server/rodar";
import { rodarConversas } from "../server/worker";
import { PEDE_DE_NOVO, textoDaMidiaQueFalhou } from "../regras/textos";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { falsos, type Falsos } from "./falsos";
import { amadurecer, um } from "./fila";

vi.mock("server-only", () => ({}));

const FONE = "5511900000001@s.whatsapp.net";
const AVISOS = "120363000000000000@g.us";

describe.skipIf(!URL_DE_TESTE)("núcleo: da entrada ao envio", () => {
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
    clientId = await criarEmpresa(pool, "worker");
    const r = await um<{ evolution_instance: string }>(
      pool,
      "update public.clients set nucleo_modo = 'real', notify_group_jid = $2 where id = $1 returning evolution_instance",
      [clientId, AVISOS],
    );
    instance = r.evolution_instance;
    f = falsos(pool);
  });

  const chegou = (texto: string, extra: Partial<CorpoDaEntrada> = {}) =>
    receberEntrada(f.portas.rpc, {
      instance,
      message_id: `M${++n}-${clientId}`,
      from: FONE,
      from_me: false,
      timestamp: Math.floor(Date.now() / 1000),
      type: "text",
      text: texto,
      push_name: "Ana",
      ...extra,
    });
  const rodada = async () => {
    await amadurecer(pool, clientId);
    await rodarConversas(f.portas);
    await enviarPendentes(f.portas);
  };
  const agoraJa = () => pool.query("update public.nucleo_eventos set disponivel_em = now() where client_id = $1", [clientId]);
  const contar = async (sql: string) => Number((await um<{ n: string }>(pool, sql, [clientId])).n);
  const pausada = async () =>
    (await um<{ a: string } | undefined>(pool, "select atendimento_ia a from public.dados_cliente where client_id = $1 and telefone = $2", [clientId, FONE]))?.a;

  it("C01 duas mensagens picadas viram um lote e uma resposta", async () => {
    await chegou("oi");
    await chegou("tudo bem?");
    await rodada();
    expect(f.pedidos.map((p) => p.mensagem)).toEqual(["oi \n tudo bem?"]);
    expect(f.enviadas.map((e) => e.texto)).toEqual(["resposta: oi \n tudo bem?"]);
    expect(await contar("select count(*) n from public.nucleo_execucoes where client_id = $1 and resultado = 'enviou'")).toBe(1);
    expect(await contar("select count(*) n from public.chat_messages where client_id = $1 and bot_message is not null")).toBe(1);
    expect(await contar("select count(*) n from public.nucleo_eventos where client_id = $1 and consumido_em is null")).toBe(0);
  });

  it("T2-05b enviar_midia adds the media part to the reply", async () => {
    f.cerebro(() => ({
      mensagens: ["veja a tabela"],
      midia: {
        url: "https://cdn.test/tabela.jpg", path: `${clientId}/tabela.jpg`, tipo: "image",
        mime: "image/jpeg", legenda: "Tabela de preços", nomeArquivo: "tabela.jpg",
      },
    }));
    await chegou("quanto custa?");
    await rodada();
    expect(f.enviadas.map((e) => e.texto)).toEqual(["veja a tabela", "https://cdn.test/tabela.jpg"]);
    const tipos = (await pool.query("select tipo from public.nucleo_saida where client_id = $1 order by parte", [clientId])).rows.map((r) => r.tipo);
    expect(tipos).toEqual(["texto", "midia"]);
  });

  it("T2-09 per-round counters in nucleo_passos sum to the nucleo_execucoes totals", async () => {
    let i = 0;
    f.cerebro(() => {
      i++;
      return { mensagens: [`r${i}`], modelo: "gpt-5.4-mini", tokens: { entrada: 100 * i, saida: 10 * i, cache: 5 * i } };
    });
    for (let k = 0; k < 3; k++) {
      await chegou(`m${k}`);
      await rodada();
    }
    const passos = await um<{ entrada: string; saida: string; cache: string; custo: string }>(
      pool,
      `select coalesce(sum((resumo->'tokens'->>'entrada')::numeric), 0) entrada,
              coalesce(sum((resumo->'tokens'->>'saida')::numeric), 0) saida,
              coalesce(sum((resumo->'tokens'->>'cache')::numeric), 0) cache,
              coalesce(sum((resumo->>'custoUsd')::numeric), 0) custo
         from public.nucleo_passos where client_id = $1 and tipo = 'modelo'`,
      [clientId],
    );
    const execs = await um<{ entrada: string; saida: string; cache: string; custo: string }>(
      pool,
      `select coalesce(sum(tokens_entrada), 0) entrada, coalesce(sum(tokens_saida), 0) saida,
              coalesce(sum(tokens_cache), 0) cache, coalesce(sum(custo_usd), 0) custo
         from public.nucleo_execucoes where client_id = $1`,
      [clientId],
    );
    expect(Number(passos.entrada)).toBe(Number(execs.entrada));
    expect(Number(passos.saida)).toBe(Number(execs.saida));
    expect(Number(passos.cache)).toBe(Number(execs.cache));
    expect(Number(passos.custo)).toBeCloseTo(Number(execs.custo), 10);
    expect(Number(execs.entrada)).toBe(600);
  });

  it("D10 parou de puxar writes the stop mark, and a new customer message clears it (T2-47)", async () => {
    f.cerebro(() => ({ mensagens: ["tudo bem, obrigado pelo retorno"], parouDePuxar: true }));
    await chegou("não preciso mais, obrigado");
    await rodada();
    const marca = async () =>
      (await um<{ parou_de_puxar_em: string | null }>(pool, "select parou_de_puxar_em from public.nucleo_conversas where client_id = $1", [clientId]))
        .parou_de_puxar_em;
    expect(await marca()).not.toBeNull();
    await chegou("só mais uma dúvida");
    expect(await marca()).toBeNull();
  });

  it("o mesmo webhook duas vezes é um evento só", async () => {
    const corpo = { instance, message_id: "IGUAL", from: FONE, from_me: false, timestamp: 1, type: "text" as const, text: "oi" };
    expect((await receberEntrada(f.portas.rpc, corpo)).status).toBe("recebida");
    expect((await receberEntrada(f.portas.rpc, corpo)).status).toBe("repetida");
    await rodada();
    expect(f.enviadas).toHaveLength(1);
  });

  it("empresa desligada, grupo e número de avisos são ignorados", async () => {
    expect((await chegou("x", { from: AVISOS })).status).toBe("ignorada");
    expect((await chegou("x", { from: "123-456@g.us" })).status).toBe("ignorada");
    await pool.query("update public.clients set nucleo_modo = 'desligado' where id = $1", [clientId]);
    expect((await chegou("x")).status).toBe("ignorada");
  });

  it("observa roda o turno sem enviar, sem gravar mensagem e lendo o histórico até a linha do n8n", async () => {
    await pool.query("update public.clients set nucleo_modo = 'observa' where id = $1", [clientId]);
    const longa = `eu diria isto ${"x".repeat(600)}`;
    f.cerebro(() => ({ mensagens: [longa], faria: ["insert agent_turns"] }));
    const linha = await um<{ id: string }>(
      pool,
      "insert into public.chat_messages (client_id, phone, user_message, message_type) values ($1,$2,'oi','text') returning id",
      [clientId, FONE],
    );
    await chegou("oi", { chat_message_id: Number(linha.id) });
    await rodada();
    expect(f.pedidos[0]).toMatchObject({ modo: "observa", historicoAte: Number(linha.id), mensagem: "oi" });
    expect(f.enviadas).toEqual([]);
    expect(await contar("select count(*) n from public.nucleo_saida where client_id = $1")).toBe(0);
    expect(await contar("select count(*) n from public.chat_messages where client_id = $1")).toBe(1);
    expect(await contar("select count(*) n from public.nucleo_execucoes where client_id = $1 and resultado = 'quieta' and motivo = 'observa'")).toBe(1);
    // T2-00: the whole text is kept for comparison, and the sender has nothing to read it from.
    const passo = await um<{ r: string[] }>(pool, "select resumo->'respostas' r from public.nucleo_passos where client_id = $1 and tipo = 'modelo'", [clientId]);
    expect(passo.r).toEqual([longa]);
    await enviarPendentes(f.portas);
    expect(f.enviadas).toEqual([]);
    // By design: a closed round with nothing pending clears both grouping columns.
    expect(await contar("select count(*) n from public.nucleo_conversas where client_id = $1 and primeira_em is null and pronta_em is null")).toBe(1);
    await pool.query("update public.chat_messages set bot_message = 'motor atual', created_at = now() where id = $1", [linha.id]);
    const lista = await um<{ atual: string[] }>(pool, "select atual from public.nucleo_admin_execucoes($1)", [clientId]);
    expect(lista.atual).toEqual(["motor atual"]);
  });

  it("mensagem digitada no celular pausa a IA e o eco do que o núcleo enviou não pausa", async () => {
    f.envio(() => ({ resultado: "aceita", whatsappId: "NOSSA" }));
    await chegou("oi");
    await rodada();
    await receberEntrada(f.portas.rpc, { instance, message_id: "NOSSA", from: FONE, from_me: true, timestamp: 2, type: "text", text: "resposta: oi" });
    expect(await pausada()).not.toBe("pause");
    await chegou("eu cuido daqui", { from_me: true });
    expect(await pausada()).toBe("pause");
    await chegou("obrigado");
    await rodada();
    expect(f.pedidos).toHaveLength(1);
    expect(await contar("select count(*) n from public.nucleo_execucoes where client_id = $1 and motivo = 'pessoa_atendendo'")).toBe(1);
  });

  it("D36: mídia que não veio pede de novo, e na segunda seguida pede para escrever", async () => {
    f.midia({ estado: "nao_obtida" });
    await chegou("", { type: "audio" });
    await rodada();
    await chegou("", { type: "audio" });
    await rodada();
    expect(f.pedidos).toEqual([]);
    expect(f.enviadas.map((e) => e.texto)).toEqual([PEDE_DE_NOVO, textoDaMidiaQueFalhou(2, "audio")]);
    // O4: the second failure in a row opens a request born of a failure.
    expect(await contar("select count(*) n from public.handoffs where client_id = $1 and origem = 'falha'")).toBe(1);
  });

  it("o áudio é transcrito uma vez, gravado na mensagem e vai no lote", async () => {
    await chegou("", { type: "audio" });
    await chegou("é para amanhã");
    await rodada();
    expect(f.pedidos[0].mensagem).toBe("quero marcar \n é para amanhã");
    const m = await um<{ user_message: string }>(
      pool,
      "select user_message from public.chat_messages where client_id = $1 and message_type = 'audio'",
      [clientId],
    );
    expect(m.user_message).toBe("quero marcar");
  });

  it("F5: falha de fora insiste, na 3ª abre um pedido e avisa; quando volta, responde", async () => {
    f.cerebro(() => {
      throw new AgentError("fora do ar", true);
    });
    await chegou("preciso de ajuda");
    for (let i = 0; i < 4; i++) {
      await agoraJa();
      await rodada();
    }
    expect(await contar("select count(*) n from public.handoffs where client_id = $1 and origem = 'falha'")).toBe(1);
    expect(f.avisos).toHaveLength(1);
    expect(f.avisos[0]).toContain("A IA não conseguiu responder");
    f.cerebro(() => ({ mensagens: ["voltei"] }));
    await agoraJa();
    await rodada();
    expect(f.enviadas.map((e) => e.texto)).toEqual(["voltei"]);
  });

  it("mensagem nova durante a espera leva a pendente junto, numa resposta só", async () => {
    f.cerebro(() => {
      throw new AgentError("fora do ar", true);
    });
    await chegou("primeira");
    await rodada();
    f.cerebro(() => ({ mensagens: ["agora sim"] }));
    await chegou("segunda");
    await rodada();
    expect(f.pedidos.at(-1)?.mensagem).toBe("primeira \n segunda");
    expect(f.enviadas.map((e) => e.texto)).toEqual(["agora sim"]);
  });

  it("orientar: executa a ordem, envia sem digitando e só então fecha o pedido", async () => {
    await chegou("tem desconto?");
    f.cerebro((p) => (p.retomada ? { mensagens: ["pode sim, 10%"] } : { mensagens: ["vou ver"], action: "pausar" }));
    await rodada();
    const h = await um<{ id: string }>(
      pool,
      "insert into public.handoffs (client_id, phone, summary) values ($1,$2,'desconto') returning id",
      [clientId, FONE],
    );
    await pool.query("select public.nucleo_orientacao($1,$2,'dê 10%',null)", [clientId, h.id]);
    await rodada();
    expect(f.pedidos.at(-1)).toMatchObject({ retomada: "dê 10%" });
    expect(f.enviadas.at(-1)?.texto).toBe("pode sim, 10%");
    expect(f.fechados).toEqual([{ handoffId: Number(h.id), instrucao: "dê 10%" }]);
  });

  it("orientar com a IA calada: o pedido fica aberto com o motivo", async () => {
    await chegou("oi");
    await rodada();
    const h = await um<{ id: string }>(
      pool,
      "insert into public.handoffs (client_id, phone, summary) values ($1,$2,'x') returning id",
      [clientId, FONE],
    );
    f.cerebro(() => ({ mensagens: [], motivoDoSilencio: "limite de IA do mês" }));
    await pool.query("select public.nucleo_orientacao($1,$2,'responda',null)", [clientId, h.id]);
    await rodada();
    const r = await um<{ closed_at: string | null; execucao_erro: string }>(
      pool,
      "select closed_at, execucao_erro from public.handoffs where id = $1",
      [h.id],
    );
    expect(r.closed_at).toBeNull();
    expect(r.execucao_erro).toBe("limite de IA do mês");
  });

  it("conversa marcada: a empresa recebe o aviso de hoje", async () => {
    f.cerebro(() => ({ mensagens: ["marcado!"], action: "agendar", resumo: "Corte", preferenciaHorario: "sexta às 10h" }));
    await chegou("pode ser sexta às 10h");
    await rodada();
    const aviso = f.enviadas.find((e) => e.destino === AVISOS);
    expect(aviso?.texto).toContain("Conversa marcada");
    expect(aviso?.texto).toContain("sexta às 10h");
    expect(aviso?.texto).toContain("https://app.test/inbox/");
  });

  it("cancelamento feito pela IA: a empresa é avisada, com a nota quando foi com menos de 24 horas", async () => {
    const cancelou = (chave: string, estado: string, resultado: object) => async (p: { rodadaId: string }) => {
      await f.portas.rpc("nucleo_anotar_acao", {
        p_client_id: clientId, p_phone: FONE, p_rodada_id: p.rodadaId, p_chave: chave, p_tipo: "cancelar",
        p_estado: estado, p_resultado: resultado, p_alvo: "1",
      });
      return { mensagens: ["cancelei, quer outro dia?"] };
    };
    const daqui = (horas: number) => new Date(Date.now() + horas * 3600_000).toISOString();
    const avisos = () => f.enviadas.filter((e) => e.destino === AVISOS).map((e) => e.texto);
    f.cerebro(cancelou("c1", "feita", { id: 1, servico: "Consulta", inicio: daqui(5) }));
    await chegou("isso, pode cancelar");
    await rodada();
    expect(avisos()).toHaveLength(1);
    expect(avisos()[0]).toContain("cancelou Consulta");
    expect(avisos()[0]).toContain("menos de 24 horas");
    f.cerebro(cancelou("c2", "feita", { id: 2, servico: "Consulta", inicio: daqui(72) }));
    await chegou("cancela a outra também");
    await rodada();
    expect(avisos()).toHaveLength(2);
    expect(avisos()[1]).not.toContain("menos de 24 horas");
    f.cerebro(cancelou("c3", "recusada", { motivo: "alvo" }));
    await chegou("e a de ontem");
    await rodada();
    expect(avisos()).toHaveLength(2);
  });

  it("envio sem resposta: achado na instância vira aceito, não achado nunca é reenviado", async () => {
    f.envio(() => ({ resultado: "desconhecida" }));
    await chegou("oi");
    await rodada();
    f.instancia([]);
    await resolverDesconhecidas(f.portas);
    await enviarPendentes(f.portas);
    expect(f.enviadas).toEqual([]);
    const s = await um<{ estado: string; tentativas: number }>(
      pool,
      "select estado, tentativas from public.nucleo_saida where client_id = $1",
      [clientId],
    );
    expect(s.estado).toBe("desconhecida");
  });

  it("D25: recusado é repetido e, ao desistir, a empresa é avisada", async () => {
    f.envio(() => ({ resultado: "recusada", erro: "400" }));
    await chegou("oi");
    await rodada();
    for (let i = 0; i < 4; i++) {
      await pool.query("update public.nucleo_saida set proxima_em = now() where client_id = $1 and estado = 'pendente'", [clientId]);
      await enviarPendentes(f.portas);
    }
    expect(f.avisos).toHaveLength(1);
    expect(f.avisos[0]).toContain("enviar a resposta");
  });

  it("T2-49a: a refused gate records its reason in the steps and sends nothing", async () => {
    // A first turn creates the contact and the AI answers.
    await chegou("oi");
    await rodada();
    // The contact writes while a reply paused the AI: that round consumes the message silently.
    await pool.query(
      "update public.dados_cliente set atendimento_ia = 'pause', ia_pausa_origem = 'respondeu' where client_id = $1 and telefone = $2",
      [clientId, FONE],
    );
    await chegou("quando vocês voltam?");
    await amadurecer(pool, clientId);
    await rodarConversas(f.portas);
    expect(
      await contar("select count(*) n from public.nucleo_execucoes where client_id = $1 and motivo = 'pessoa_atendendo'"),
    ).toBe(1);
    f.pedidos.length = 0;
    f.enviadas.length = 0;
    const respostas = await contar("select count(*) n from public.chat_messages where client_id = $1 and bot_message is not null");
    // The D5 timer comes due with the channel down: the gate refuses before the model.
    await pool.query("update public.nucleo_conversas set volta_da_ia_em = now() where client_id = $1", [clientId]);
    await pool.query("update public.clients set evolution_instance = null where id = $1", [clientId]);
    await f.portas.rpc("nucleo_relogio", {});
    await amadurecer(pool, clientId);
    await rodarConversas(f.portas);
    const passo = await um<{ resumo: { recusada?: boolean; motivo?: string } }>(
      pool,
      "select resumo from public.nucleo_passos where client_id = $1 and tipo = 'conferencia' order by id desc limit 1",
      [clientId],
    );
    expect(passo.resumo).toMatchObject({ recusada: true, motivo: "canal_desconectado" });
    const exec = await um<{ resultado: string; motivo: string }>(
      pool,
      "select resultado, motivo from public.nucleo_execucoes where client_id = $1 order by inicio desc limit 1",
      [clientId],
    );
    expect(exec).toEqual({ resultado: "quieta", motivo: "não puxou: canal_desconectado" });
    expect(f.pedidos).toEqual([]);
    expect(f.enviadas).toEqual([]);
    expect(await contar("select count(*) n from public.chat_messages where client_id = $1 and bot_message is not null")).toBe(respostas);
  });

  it("uma chamada do núcleo responde e envia", async () => {
    await chegou("oi");
    await amadurecer(pool, clientId);
    expect(await rodarNucleo(f.portas)).toEqual({ conversas: 1, partes: 1 });
  });

  it("parede entre empresas: o pedido e a conversa de uma não respondem pela outra", async () => {
    await chegou("oi");
    const outra = await criarEmpresa(pool, "outra");
    const h = await um<{ id: string }>(
      pool,
      "insert into public.handoffs (client_id, phone, summary) values ($1,$2,'x') returning id",
      [clientId, FONE],
    );
    const r = await um<{ r: string | null }>(pool, "select public.nucleo_orientacao($1,$2,'y',null) r", [outra, h.id]);
    expect(r.r).toBeNull();
    await rodada();
    expect(f.pedidos.map((p) => p.clientId)).toEqual([clientId]);
    const n = await um<{ n: string }>(pool, "select count(*) n from public.chat_messages where client_id = $1", [outra]);
    expect(Number(n.n)).toBe(0);
  });

  it("reconciliação recupera só a mensagem do cliente que não chegou", async () => {
    await pool.query("update public.clients set nucleo_real_desde = now() - interval '1 hour' where id = $1", [clientId]);
    const agora = Date.now() - 1_000;
    f.instancia([
      { id: "PERDIDA", fromMe: false, remoteJid: FONE, nome: "Ana", tipo: "text", texto: "alguém?", emMs: agora },
      { id: "NOSSA", fromMe: true, remoteJid: "5511900000002@s.whatsapp.net", nome: null, tipo: "text", texto: "oi", emMs: agora },
    ]);
    expect(await reconciliar(f.portas)).toBeGreaterThanOrEqual(1);
    expect(await reconciliar(f.portas)).toBe(0);
    await rodada();
    expect(f.enviadas.map((e) => e.texto)).toEqual(["resposta: alguém?"]);
  });

  it("T3-13 contexto step lists the summary, memory and pending ids the turn read", async () => {
    f.cerebro(() => ({
      mensagens: ["combinado"],
      memoriaLida: { resumoId: 9, memoriaIds: [3, 5], pendenciaIds: [4] },
    }));
    await chegou("prefiro à tarde");
    await rodada();
    const passos = await pool.query<{ resumo: { resumoId?: number; memoriaIds?: number[] } }>(
      "select resumo from public.nucleo_passos where client_id = $1 and tipo = 'contexto'",
      [clientId],
    );
    expect(passos.rows.some((p) => p.resumo.resumoId === 9 && p.resumo.memoriaIds?.join() === "3,5")).toBe(true);
  });
});
