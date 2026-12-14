// Phase 2 SQL: events and timers, proposals, write tools, held slot, clock and daily list.
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { rpcDoPg } from "./falsos";
import { receber, um } from "./fila";
import { VOLTA_DA_IA_MS } from "../regras/constantes";

const FONE = "5511900000002@s.whatsapp.net";
type Json = Record<string, unknown> & { resultado?: Record<string, unknown> };

describe.skipIf(!URL_DE_TESTE)("núcleo fase 2: SQL", () => {
  let pool: pg.Pool;
  let rpc: ReturnType<typeof rpcDoPg>;
  let a: string;
  let b: string;
  let servicoA: number;
  let servicoB: number;

  beforeAll(() => {
    pool = novoPool();
    rpc = rpcDoPg(pool);
  });
  afterAll(() => pool.end());

  const empresa = async (nome: string) => {
    const id = await criarEmpresa(pool, nome);
    await pool.query("update public.clients set nucleo_modo = 'real', notify_group_jid = '120363000000000001@g.us' where id = $1", [id]);
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Ana')", [id, FONE]);
    await pool.query("insert into public.conversations (client_id, phone) values ($1,$2)", [id, FONE]);
    return id;
  };
  const servico = async (c: string) =>
    Number((await um<{ id: string }>(pool, "insert into public.agenda_servicos (client_id, nome, duracao_min) values ($1,'Corte',30) returning id", [c])).id);

  beforeEach(async () => {
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    a = await empresa("a");
    b = await empresa("b");
    servicoA = await servico(a);
    servicoB = await servico(b);
  });

  const daqui = (dias: number, hora = 13) => {
    const d = new Date(Date.now() + dias * 86_400_000);
    d.setUTCHours(hora, 0, 0, 0);
    return d.toISOString();
  };
  const contar = async (sql: string, args: unknown[]) => Number((await um<{ n: string }>(pool, sql, args)).n);
  const marcar = (c: string, chave: string, inicio: string, s = c === a ? servicoA : servicoB, proposta: number | null = null) =>
    rpc("nucleo_marcar", {
      p_client_id: c, p_phone: FONE, p_rodada_id: randomUUID(), p_chave: chave, p_servico_id: s, p_inicio: inicio, p_resumo: "x", p_proposta_id: proposta,
    }) as Promise<Json>;
  const pedir = (c: string, chave: string, o: { inicio?: string | null; atualizar?: number | null; origem?: string } = {}) =>
    rpc("nucleo_chamar_pessoa", {
      p_client_id: c, p_phone: FONE, p_rodada_id: randomUUID(), p_chave: chave, p_resumo: "Horário pedido", p_origem: o.origem ?? "ia",
      p_motivo: null, p_atualizar_id: o.atualizar ?? null, p_servico_id: o.inicio ? (c === a ? servicoA : servicoB) : null,
      p_inicio: o.inicio ?? null, p_agente_id: null, p_aviso: "pedido {id}",
    }) as Promise<Json & { resultado: { handoffId: number; segurado: boolean; aviso: string; novo: boolean } }>;
  const evento = (c: string, tipo: string) =>
    pool.query("insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave) values ($1,$2,$3,'real',$4)", [c, FONE, tipo, randomUUID()]);

  // R2 (D5): the SQL trigger and `VOLTA_DA_IA_MS` are one number. The trigger starts the
  // ten minutes from the contact's message when the pause came from a reply.
  it("R2 the D5 return is exactly VOLTA_DA_IA_MS after the contact's message", async () => {
    // The pause born of a reply already exists when the contact writes again.
    await pool.query(
      `insert into public.dados_cliente (client_id, telefone, atendimento_ia, ia_pausa_origem)
       values ($1, $2, 'pause', 'respondeu')
       on conflict (client_id, telefone) do update
         set atendimento_ia = 'pause', ia_pausa_origem = 'respondeu'`,
      [a, FONE],
    );
    const r = await receber(pool, a, "d5", { fone: FONE });
    const { volta, criado } = await um<{ volta: Date; criado: Date }>(
      pool,
      `select c.volta_da_ia_em volta, e.criado_em criado
         from public.nucleo_conversas c
         join public.nucleo_eventos e on e.client_id = c.client_id and e.phone = c.phone
        where c.client_id = $1 and e.id = $2`,
      [a, r.evento_id],
    );
    expect(volta.getTime() - criado.getTime()).toBe(VOLTA_DA_IA_MS);

    // The button pause never starts a timer (only the pause born of a reply).
    await pool.query("update public.dados_cliente set ia_pausa_origem = 'botao' where client_id = $1", [a]);
    const b2 = await receber(pool, a, "d5-botao", { fone: FONE });
    expect(b2.novo).toBe(true);
    const semVolta = await um<{ volta: string | null }>(
      pool,
      "select volta_da_ia_em volta from public.nucleo_conversas where client_id = $1 and phone = $2",
      [a, FONE],
    );
    expect(semVolta.volta).toBeNull();
  });

  it("T2-54 a notice to the company goes out while a customer part is unknown", async () => {
    const exec = (await rpc("nucleo_iniciar_execucao", { p_client_id: a, p_phone: FONE, p_rodada_id: randomUUID(), p_motor: "t", p_modo: "real" })) as string;
    for (const [parte, destino, estado] of [[0, "cliente", "desconhecida"], [1, "aviso", "pendente"]] as const) {
      await pool.query(
        `insert into public.nucleo_saida (client_id, phone, execucao_id, rodada_id, parte, tipo, conteudo, destino, estado)
         values ($1,$2,$3,$4,$5,'texto','x',$6,$7)`,
        [a, FONE, exec, randomUUID(), parte, destino, estado],
      );
    }
    // The claim is global: take every claimable part and keep this company's.
    const pegas: string[] = [];
    for (;;) {
      const x = (await pool.query("select client_id, destino from public.nucleo_pegar_parte(60)")).rows[0];
      if (!x) break;
      if (x.client_id === a) pegas.push(x.destino);
    }
    expect(pegas).toEqual(["aviso"]);
  });

  // R1 (O6, T2-57, case C16): a notice that gives up marks the company; the next accepted
  // notice clears the mark, and the other company is never touched.
  it("R1 a broken notices number is marked and the next accepted notice clears it", async () => {
    const mark = async (c: string) =>
      (await um<{ avisos_falhando_desde: string | null }>(pool, "select avisos_falhando_desde from public.clients where id = $1", [c]))
        .avisos_falhando_desde;
    const parte = async (c: string, estado: string, tentativas = 0) => {
      const exec = (await rpc("nucleo_iniciar_execucao", {
        p_client_id: c, p_phone: FONE, p_rodada_id: randomUUID(), p_motor: "t", p_modo: "real",
      })) as string;
      return Number(
        (await um<{ id: string }>(
          pool,
          `insert into public.nucleo_saida (client_id, phone, execucao_id, rodada_id, parte, tipo, conteudo, destino, estado, tentativas)
           values ($1,$2,$3,$4,0,'texto','aviso','aviso',$5,$6) returning id`,
          [c, FONE, exec, randomUUID(), estado, tentativas],
        )).id,
      );
    };
    const marcarParte = async (id: number, resultado: string) => {
      const linhas = (await rpc("nucleo_marcar_parte", {
        p_parte_id: id,
        p_resultado: resultado,
        p_whatsapp_id: null,
        p_erro: "HTTP 400",
      })) as { estado: string; desistiu: boolean }[];
      return linhas[0];
    };

    expect(await mark(a)).toBeNull();
    expect(await mark(b)).toBeNull();

    // The last retry is refused (a 4xx, the number does not exist): the company is marked.
    const recusada = await marcarParte(await parte(a, "enviando", 3), "recusada");
    expect(recusada).toEqual({ estado: "recusada", desistiu: true });
    expect(await mark(a)).not.toBeNull();
    expect(await mark(b)).toBeNull();

    // The next notice accepted by WhatsApp clears it.
    const aceita = await marcarParte(await parte(a, "enviando"), "aceita");
    expect(aceita).toEqual({ estado: "aceita", desistiu: false });
    expect(await mark(a)).toBeNull();

    // WhatsApp says the notices number was not found: marked again.
    expect(await marcarParte(await parte(a, "desconhecida"), "nao_achada")).toEqual({ estado: "desconhecida", desistiu: false });
    expect(await mark(a)).not.toBeNull();

    // The immediate notice of the core (`avisar` -> `nucleo_pedido_avisado`) clears it too.
    const pedido = await pedir(a, "r1", {});
    await rpc("nucleo_pedido_avisado", { p_client_id: a, p_handoff_id: pedido.resultado.handoffId });
    expect(await mark(a)).toBeNull();
  });

  it("T2-41 accepts each new event type and refuses any other", async () => {
    for (const t of ["lembrete", "retomada", "volta_da_ia", "pedido_venceu"]) await evento(a, t);
    await expect(evento(a, "outro")).rejects.toThrow();
  });

  it("T2-13 T2-27 values must be a list, origins are three, old rows stay NULL", async () => {
    await pool.query("insert into public.handoffs (client_id, phone) values ($1,$2)", [a, FONE]);
    expect(await contar("select count(*) n from public.handoffs where client_id = $1 and origem is null", [a])).toBe(1);
    for (const o of ["cliente", "falha", "ia"]) {
      await pool.query("insert into public.handoffs (client_id, phone, origem) values ($1,$2,$3)", [a, FONE, o]);
    }
    await expect(pool.query("insert into public.handoffs (client_id, phone, origem) values ($1,$2,'x')", [a, FONE])).rejects.toThrow();
  });

  it("T2-17 the new tables are closed to anon and authenticated", async () => {
    for (const tabela of ["nucleo_propostas", "nucleo_lista_enviada"]) {
      const r = await um<Record<string, boolean>>(
        pool,
        `select has_table_privilege('anon', 'public.${tabela}', 'select') anon,
                has_table_privilege('authenticated', 'public.${tabela}', 'select') auth,
                relrowsecurity rls from pg_class where oid = 'public.${tabela}'::regclass`,
      );
      expect(r).toEqual({ anon: false, auth: false, rls: true });
    }
  });

  const opcao = (inicio: string, expira = daqui(1)) => ({ servico: "Corte", servicoId: servicoA, inicio, expiraEm: expira });
  type Proposta = { id: number; opcoes: { id: number; versaoDaConversa: number; inicio: string }[] } | null;
  const acrescentar = (c: string, opcoes: unknown[], versao: number) =>
    rpc("nucleo_proposta_acrescentar", { p_client_id: c, p_phone: FONE, p_opcoes: opcoes, p_versao: versao }) as Promise<Proposta>;
  const ler = (c: string) => rpc("nucleo_proposta_ler", { p_client_id: c, p_phone: FONE }) as Promise<Proposta>;
  const consumir = (c: string, id: number) => rpc("nucleo_proposta_consumir", { p_client_id: c, p_proposta_id: id });

  it("D12 opcoes acumulam, a repeated slot keeps its id and first version", async () => {
    await acrescentar(a, [opcao(daqui(2))], 1);
    const p = await acrescentar(a, [opcao(daqui(2)), opcao(daqui(3))], 4);
    expect(p!.opcoes.map((o) => [o.id, o.versaoDaConversa])).toEqual([[1, 1], [2, 4]]);
  });

  it("D31 proposta vence, is consumed once and never crosses companies", async () => {
    const p = await acrescentar(a, [opcao(daqui(2))], 1);
    expect(await ler(b)).toBeNull();
    expect(await consumir(b, p!.id)).toBe(false);
    expect(await consumir(a, p!.id)).toBe(true);
    expect(await consumir(a, p!.id)).toBe(false);
    await acrescentar(a, [opcao(daqui(2), daqui(-1))], 2);
    expect(await ler(a)).toBeNull();
    expect(await rpc("nucleo_proposta_vencer", { p_client_id: a })).toBe(1);
  });

  it("the same key books once; a recusada is not feita (T2-20)", async () => {
    const inicio = daqui(2);
    const primeiro = await marcar(a, "k1", inicio);
    const repetido = await marcar(a, "k1", inicio);
    expect([primeiro.estado, repetido.estado, repetido.repetida]).toEqual(["feita", "feita", true]);
    expect(await contar("select count(*) n from public.agendamentos where client_id = $1", [a])).toBe(1);
    expect((await marcar(a, "k2", inicio)).resultado).toMatchObject({ motivo: "ocupado" });
    expect(await rpc("nucleo_acao_feita", { p_client_id: a, p_chave: "k2" })).toBeNull();
    expect(await rpc("nucleo_acao_feita", { p_client_id: a, p_chave: "nada" })).toBeNull();
    expect(await rpc("nucleo_acao_feita", { p_client_id: a, p_chave: "k1" })).toMatchObject({ tipo: "marcar" });
    expect(await rpc("nucleo_acao_feita", { p_client_id: b, p_chave: "k1" })).toBeNull();
  });

  it("concurrent double booking books once, and another company is free (C21)", async () => {
    const inicio = daqui(2);
    const r = await Promise.all([marcar(a, "c1", inicio), marcar(a, "c2", inicio), marcar(b, "c1", inicio)]);
    expect(r.map((x) => x.estado).filter((e) => e === "feita")).toHaveLength(2);
    expect(r[2].estado).toBe("feita");
    // The service of another company is refused.
    expect((await marcar(a, "c3", daqui(3), servicoB)).resultado).toMatchObject({ motivo: "servico" });
  });

  it("T2-21 a rollback leaves no booking and no action row", async () => {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("select public.nucleo_marcar($1,$2,$3,'rb',$4,$5)", [a, FONE, randomUUID(), servicoA, daqui(2)]);
      await c.query("rollback");
    } finally {
      c.release();
    }
    expect(await contar("select count(*) n from public.nucleo_acoes where client_id = $1", [a])).toBe(0);
    expect(await contar("select count(*) n from public.agendamentos where client_id = $1", [a])).toBe(0);
  });

  it("T2-29 a duplicate delivery (C22) does not double the request or its notice", async () => {
    const primeiro = await pedir(a, "dup", {});
    const repetido = await pedir(a, "dup", {});
    expect([primeiro.resultado.novo, repetido.estado, repetido.repetida]).toEqual([true, "feita", true]);
    expect(repetido.resultado.handoffId).toBe(primeiro.resultado.handoffId);
    expect(await contar("select count(*) n from public.handoffs where client_id = $1", [a])).toBe(1);
    expect(await contar("select count(*) n from public.nucleo_acoes where client_id = $1 and tipo = 'abrir_pedido'", [a])).toBe(1);
  });

  it("reschedule keeps the old one on refusal, cancel needs the contact's own slot", async () => {
    const um1 = await marcar(a, "r1", daqui(2));
    await marcar(a, "r2", daqui(3));
    const id = Number(um1.alvo_id);
    const remarcar = (chave: string, inicio: string) =>
      rpc("nucleo_remarcar", {
        p_client_id: a, p_phone: FONE, p_rodada_id: randomUUID(), p_chave: chave, p_agendamento_id: id, p_inicio: inicio, p_proposta_id: null,
      }) as Promise<Json>;
    expect((await remarcar("m1", daqui(3))).estado).toBe("recusada");
    expect(await contar("select count(*) n from public.agendamentos where id = $1 and status = 'confirmado'", [id])).toBe(1);
    expect((await remarcar("m2", daqui(4))).estado).toBe("feita");
    const cancelar = (c: string, chave: string, alvo: number) =>
      rpc("nucleo_cancelar", { p_client_id: c, p_phone: FONE, p_rodada_id: randomUUID(), p_chave: chave, p_agendamento_id: alvo }) as Promise<Json>;
    expect((await cancelar(b, "x1", id)).estado).toBe("recusada");
  });

  it("T2-07 only a reminded appointment is confirmed", async () => {
    const m = await marcar(a, "p1", daqui(2));
    const confirmar = (chave: string) =>
      rpc("nucleo_confirmar_presenca", {
        p_client_id: a, p_phone: FONE, p_rodada_id: randomUUID(), p_chave: chave, p_agendamento_id: Number(m.alvo_id),
      }) as Promise<Json>;
    expect((await confirmar("q1")).estado).toBe("recusada");
    await pool.query("update public.agendamentos set lembrete_enviado_em = now() where id = $1", [m.alvo_id]);
    expect((await confirmar("q2")).estado).toBe("feita");
  });

  it("D11 horario segurado: held, confirmed in place or released, per company", async () => {
    const inicio = daqui(2);
    const p = await pedir(a, "h1", { inicio });
    expect(p.resultado).toMatchObject({ segurado: true, novo: true, aviso: `pedido ${p.resultado.handoffId}` });
    expect((await marcar(a, "h2", inicio)).estado).toBe("recusada");
    expect((await pedir(a, "h3", { inicio })).resultado.segurado).toBe(false);
    expect((await pedir(b, "h1", { inicio })).resultado.segurado).toBe(true);
    const antes = await um<{ id: string }>(pool, "select id from public.agendamentos where client_id = $1 and status = 'segurado'", [a]);
    const ok = (await rpc("nucleo_confirmar_segurado", {
      p_client_id: a, p_handoff_id: p.resultado.handoffId, p_rodada_id: randomUUID(), p_chave: "h4",
    })) as Json;
    expect([ok.estado, ok.alvo_id]).toEqual(["feita", antes.id]);
    const outro = await pedir(a, "h5", { inicio: daqui(5) });
    await rpc("nucleo_liberar_segurado", { p_client_id: a, p_handoff_id: outro.resultado.handoffId });
    expect((await marcar(a, "h6", daqui(5))).estado).toBe("feita");
  });

  it("two clock ticks give one pedido_venceu event and free the slot (T2-37a)", async () => {
    const p = await pedir(a, "v1", { inicio: daqui(2) });
    await pool.query("update public.agendamentos set segurado_ate = now() - interval '1 second' where client_id = $1", [a]);
    expect(await um(pool, "select public.nucleo_tem_trabalho() t")).toEqual({ t: true });
    await rpc("nucleo_relogio", {});
    await rpc("nucleo_relogio", {});
    expect(await contar("select count(*) n from public.nucleo_eventos where client_id = $1 and tipo = 'pedido_venceu'", [a])).toBe(1);
    expect(await contar("select count(*) n from public.agendamentos where client_id = $1", [a])).toBe(0);
    expect(await contar("select count(*) n from public.handoffs where id = $1 and closed_at is null", [p.resultado.handoffId])).toBe(1);
  });

  const pausar = (origem: "respondeu" | "botao") =>
    pool.query("update public.dados_cliente set atendimento_ia = 'pause', ia_pausa_origem = $3 where client_id = $1 and telefone = $2", [a, FONE, origem]);
  const chegou = () =>
    rpc("nucleo_receber", {
      p_client_id: a, p_phone: FONE, p_modo: "real", p_chave: randomUUID(), p_dados: {}, p_abre_turno: true, p_texto: "oi?", p_nome: "Ana",
      p_tipo_da_mensagem: "text", p_whatsapp_id: null, p_chat_message_id: null, p_media_path: null,
    });
  const timer = async () =>
    (await um<{ s: number | null }>(pool, "select extract(epoch from volta_da_ia_em - now())::int s from public.nucleo_conversas where client_id = $1", [a])).s;
  const vencer = () => pool.query("update public.nucleo_conversas set volta_da_ia_em = now() where client_id = $1 and volta_da_ia_em is not null", [a]);
  const ativa = async () =>
    (await um<{ a: string | null }>(pool, "select atendimento_ia a from public.dados_cliente where client_id = $1", [a])).a;

  it("D5 volta em 10 minutos, a team reply cancels, the button never returns", async () => {
    await pausar("respondeu");
    await chegou();
    expect(await timer()).toBeGreaterThan(590);
    await rpc("nucleo_mensagem_do_time", {
      p_client_id: a, p_phone: FONE, p_chave: randomUUID(), p_texto: "já vejo", p_tipo_da_mensagem: "text", p_whatsapp_id: null, p_media_path: null,
    });
    expect(await timer()).toBeNull();
    await chegou();
    await vencer();
    await rpc("nucleo_relogio", {});
    expect(await ativa()).toBe("ativa");
    const ev = await um<{ dados: { texto: string } }>(pool, "select dados from public.nucleo_eventos where client_id = $1 and tipo = 'volta_da_ia'", [a]);
    expect(ev.dados.texto).toBe("oi?");
    await pausar("botao");
    await chegou();
    expect(await timer()).toBeNull();
    expect(await ativa()).toBe("pause");
  });

  it("D5 resposta do time cancela a volta da IA", async () => {
    const voltaECriado = () =>
      um<{ volta: Date | null; criado: Date }>(
        pool,
        `select c.volta_da_ia_em volta,
                (select max(e.criado_em) from public.nucleo_eventos e
                  where e.client_id = c.client_id and e.phone = c.phone and e.tipo = 'mensagem') criado
           from public.nucleo_conversas c where c.client_id = $1 and c.phone = $2`,
        [a, FONE],
      );
    await pausar("respondeu");

    // The customer writes: the timer starts, exactly VOLTA_DA_IA_MS after that message.
    await chegou();
    const primeira = await voltaECriado();
    expect(primeira.volta).not.toBeNull();
    expect(primeira.volta!.getTime() - primeira.criado.getTime()).toBe(VOLTA_DA_IA_MS);

    // A team message after the customer's cancels it.
    await rpc("nucleo_mensagem_do_time", {
      p_client_id: a, p_phone: FONE, p_chave: randomUUID(), p_texto: "já vejo", p_tipo_da_mensagem: "text", p_whatsapp_id: null, p_media_path: null,
    });
    expect((await voltaECriado()).volta).toBeNull();

    // The next customer message starts it again.
    await chegou();
    const segunda = await voltaECriado();
    expect(segunda.volta).not.toBeNull();
    expect(segunda.volta!.getTime() - segunda.criado.getTime()).toBe(VOLTA_DA_IA_MS);
  });

  it("D10 parou de puxar: the contact's new message clears the stop mark (T2-46)", async () => {
    await chegou();
    await pool.query("update public.nucleo_conversas set parou_de_puxar_em = now() where client_id = $1", [a]);
    await chegou();
    expect(await contar("select count(*) n from public.nucleo_conversas where client_id = $1 and parou_de_puxar_em is null", [a])).toBe(1);
  });

  it("D3 lista do dia: two ticks send once, closed or empty day sends nothing, origin falha appears (D23)", async () => {
    const horas = (open: boolean) =>
      Object.fromEntries(["dom", "seg", "ter", "qua", "qui", "sex", "sab"].map((d) => [d, { open, from: "00:00", to: "23:59" }]));
    const config = (open: boolean) => pool.query("update public.clients set agent_config = $2 where id = $1", [a, { hours: horas(open) }]);
    const devida = () => rpc("nucleo_lista_devida", { p_client_id: a });
    await config(true);
    expect(await devida()).toBe(false);
    await pedir(a, "l1", { origem: "falha" });
    expect(await devida()).toBe(true);
    await config(false);
    expect(await devida()).toBe(false);
    await config(true);
    const lista = (await rpc("nucleo_lista_do_dia", { p_client_id: a })) as { pedidos: unknown[] };
    expect(lista.pedidos).toHaveLength(1);
    const registrar = () => rpc("nucleo_lista_registrar", { p_client_id: a, p_dia: "2026-12-14", p_texto: "lista", p_motor: "t" });
    expect([await registrar(), await registrar()]).toEqual([true, false]);
    expect(await contar("select count(*) n from public.nucleo_saida where client_id = $1 and destino = 'aviso'", [a])).toBe(1);
  });

  it("an accepted notice part marks the request as notified (T2-28)", async () => {
    const p = await pedir(a, "n1");
    await rpc("nucleo_lista_registrar", { p_client_id: a, p_dia: "2026-12-15", p_texto: "aviso", p_motor: "t" });
    await pool.query("update public.nucleo_saida set handoff_id = $2 where client_id = $1", [a, p.resultado.handoffId]);
    await pool.query("update public.nucleo_saida set estado = 'aceita' where client_id = $1", [a]);
    expect(await contar("select count(*) n from public.handoffs where id = $1 and avisado_em is not null", [p.resultado.handoffId])).toBe(1);
  });
});
