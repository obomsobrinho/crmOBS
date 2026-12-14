// R8 (gate 5): two-company isolation for what phase 2 added (migrations 20261212190000,
// 20261212190641 and 20261213230500). The points already proven elsewhere stay there: the same
// slot booked by two companies at once (C21, fase2.sql.test.ts), the proposal read/consume wall
// (D31, same file), the action key wall (T2-20, same file), the cancel wall (same file) and the
// broken-notices mark wall (R1, same file). Here: the rest of the phase 2 functions.
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { rpcDoPg } from "./falsos";
import { um } from "./fila";

const FONE = "5511900000006@s.whatsapp.net";
type Json = Record<string, unknown> & { resultado?: Record<string, unknown> };

describe.skipIf(!URL_DE_TESTE)("núcleo fase 2: isolamento entre empresas (R8)", () => {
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
    a = await empresa("iso-a");
    b = await empresa("iso-b");
    servicoA = await servico(a);
    servicoB = await servico(b);
  });

  const daqui = (dias: number) => {
    const d = new Date(Date.now() + dias * 86_400_000);
    d.setUTCHours(13, 0, 0, 0);
    return d.toISOString();
  };
  const contar = async (sql: string, args: unknown[]) => Number((await um<{ n: string }>(pool, sql, args)).n);
  const pedir = (c: string, chave: string, o: { inicio?: string | null; atualizar?: number | null; resumo?: string } = {}) =>
    rpc("nucleo_chamar_pessoa", {
      p_client_id: c, p_phone: FONE, p_rodada_id: randomUUID(), p_chave: chave, p_resumo: o.resumo ?? "Horário pedido", p_origem: "ia",
      p_motivo: null, p_atualizar_id: o.atualizar ?? null, p_servico_id: o.inicio ? (c === a ? servicoA : servicoB) : null,
      p_inicio: o.inicio ?? null, p_agente_id: null, p_aviso: "pedido {id}",
    }) as Promise<Json & { resultado: { handoffId: number; segurado: boolean; aviso: string; novo: boolean } }>;

  it("R8 a held slot of A cannot be read, confirmed, released or moved by B, and does not block B", async () => {
    const inicio = daqui(2);
    const pa = await pedir(a, "ia1", { inicio, resumo: "Resumo da A" });
    expect(pa.resultado).toMatchObject({ segurado: true, novo: true });
    // B holds the same time in its own agenda (C21, already proven for bookings in fase2.sql.test.ts).
    const pb = await pedir(b, "ib1", { inicio, resumo: "Resumo da B" });
    expect(pb.resultado.segurado).toBe(true);

    // Reading A's held slot as B: nothing.
    expect(await rpc("nucleo_horario_segurado", { p_client_id: b, p_handoff_id: pa.resultado.handoffId })).toBeNull();
    const lido = await rpc("nucleo_horario_segurado", { p_client_id: a, p_handoff_id: pa.resultado.handoffId });
    expect(new Date(lido as string).toISOString()).toBe(inicio);

    // B cannot confirm or release A's hold.
    const conf = (await rpc("nucleo_confirmar_segurado", {
      p_client_id: b, p_handoff_id: pa.resultado.handoffId, p_rodada_id: randomUUID(), p_chave: "x1",
    })) as Json;
    expect(conf.estado).toBe("recusada");
    expect(await rpc("nucleo_liberar_segurado", { p_client_id: b, p_handoff_id: pa.resultado.handoffId })).toBeNull();
    expect(await contar("select count(*) n from public.agendamentos where client_id = $1 and status = 'segurado'", [a])).toBe(1);

    // A request update aimed at A's request from B opens B's own; A's summary does not move.
    const cruzado = await pedir(b, "ib2", { atualizar: pa.resultado.handoffId, resumo: "Resumo novo da B" });
    expect(cruzado.resultado).toMatchObject({ novo: true });
    expect(cruzado.resultado.handoffId).not.toBe(pa.resultado.handoffId);
    expect(await um<{ summary: string }>(pool, "select summary from public.handoffs where id = $1", [pa.resultado.handoffId])).toEqual({ summary: "Resumo da A" });

    // A confirms its own hold in place; B's hold at the same time stands.
    expect(((await rpc("nucleo_confirmar_segurado", {
      p_client_id: a, p_handoff_id: pa.resultado.handoffId, p_rodada_id: randomUUID(), p_chave: "x2",
    })) as Json).estado).toBe("feita");
    expect(await contar("select count(*) n from public.agendamentos where client_id = $1 and status = 'segurado'", [a])).toBe(0);
    expect(await contar("select count(*) n from public.agendamentos where client_id = $1 and status = 'segurado'", [b])).toBe(1);
    const appt = await um<{ id: string }>(pool, "select id from public.agendamentos where client_id = $1 and status = 'confirmado'", [a]);

    // B cannot move or confirm attendance of A's appointment.
    const rem = (await rpc("nucleo_remarcar", {
      p_client_id: b, p_phone: FONE, p_rodada_id: randomUUID(), p_chave: "x3", p_agendamento_id: Number(appt.id), p_inicio: daqui(4), p_proposta_id: null,
    })) as Json;
    expect(rem).toMatchObject({ estado: "recusada", resultado: { motivo: "alvo" } });
    const pres = (await rpc("nucleo_confirmar_presenca", {
      p_client_id: b, p_phone: FONE, p_rodada_id: randomUUID(), p_chave: "x4", p_agendamento_id: Number(appt.id),
    })) as Json;
    expect(pres.estado).toBe("recusada");
    expect(await contar("select count(*) n from public.agendamentos where id = $1 and status = 'confirmado'", [appt.id])).toBe(1);
  });

  it("R8 proposals, daily list, stop mark and accepted values stay per company", async () => {
    const opcao = (inicio: string, expira: string) => ({ servico: "Corte", servicoId: servicoA, inicio, expiraEm: expira });
    const acrescentar = (c: string, opcoes: unknown[]) =>
      rpc("nucleo_proposta_acrescentar", { p_client_id: c, p_phone: FONE, p_opcoes: opcoes, p_versao: 1 }) as Promise<{ id: number; opcoes: { inicio: string }[] } | null>;
    const ler = (c: string) => rpc("nucleo_proposta_ler", { p_client_id: c, p_phone: FONE });

    const pa = await acrescentar(a, [opcao(daqui(2), daqui(1))]);
    const pb = await acrescentar(b, [opcao(daqui(3), daqui(1))]);
    expect(pa?.id).not.toBe(pb?.id);
    expect((await ler(a) as { opcoes: { inicio: string }[] }).opcoes.map((o) => o.inicio)).toEqual([daqui(2)]);
    expect((await ler(b) as { opcoes: { inicio: string }[] }).opcoes.map((o) => o.inicio)).toEqual([daqui(3)]);

    // Expiring B's proposals does not expire A's; replacing B's does not touch A's.
    await pool.query("update public.nucleo_propostas set expira_em = now() - interval '1 second' where client_id = $1", [b]);
    expect(await rpc("nucleo_proposta_vencer", { p_client_id: b })).toBe(1);
    expect(await ler(a)).not.toBeNull();
    await rpc("nucleo_proposta_abrir", { p_client_id: b, p_phone: FONE, p_opcoes: [opcao(daqui(5), daqui(1))], p_versao: 2 });
    expect((await ler(a) as { opcoes: { inicio: string }[] }).opcoes.map((o) => o.inicio)).toEqual([daqui(2)]);

    // Daily list: A's open request is not in B's list, and the same day can be sent by both.
    await pedir(a, "dl1", { resumo: "Pedido da A" });
    const listaB = (await rpc("nucleo_lista_do_dia", { p_client_id: b })) as { pedidos: unknown[] };
    const listaA = (await rpc("nucleo_lista_do_dia", { p_client_id: a })) as { pedidos: unknown[] };
    expect(listaA.pedidos).toHaveLength(1);
    expect(listaB.pedidos).toHaveLength(0);
    const registrar = (c: string) => rpc("nucleo_lista_registrar", { p_client_id: c, p_dia: "2026-12-14", p_texto: "lista", p_motor: "t" });
    expect([await registrar(a), await registrar(b), await registrar(a)]).toEqual([true, true, false]);
    expect(await contar("select count(*) n from public.nucleo_lista_enviada where client_id = $1", [a])).toBe(1);
    expect(await contar("select count(*) n from public.nucleo_lista_enviada where client_id = $1", [b])).toBe(1);

    // The D10 stop mark written for B does not mark A.
    await pool.query("insert into public.nucleo_conversas (client_id, phone) values ($1,$2) on conflict do nothing", [a, FONE]);
    await pool.query("insert into public.nucleo_conversas (client_id, phone) values ($1,$2) on conflict do nothing", [b, FONE]);
    await rpc("nucleo_parou_de_puxar", { p_client_id: b, p_phone: FONE });
    expect(await contar("select count(*) n from public.nucleo_conversas where client_id = $1 and parou_de_puxar_em is not null", [b])).toBe(1);
    expect(await contar("select count(*) n from public.nucleo_conversas where client_id = $1 and parou_de_puxar_em is not null", [a])).toBe(0);

    // Accepted values of A are not readable as B's (and the media-failure count is per company).
    const exec = (await rpc("nucleo_iniciar_execucao", { p_client_id: a, p_phone: FONE, p_rodada_id: randomUUID(), p_motor: "t", p_modo: "real" })) as string;
    await pool.query(
      `insert into public.nucleo_saida (client_id, phone, execucao_id, rodada_id, parte, tipo, conteudo, destino, estado, valores)
       values ($1,$2,$3,$4,0,'texto','x','cliente','aceita','[{"valor":"R$ 40","origem":"pessoa","fonte":"pedido 1"}]'::jsonb)`,
      [a, FONE, exec, randomUUID()],
    );
    expect(await rpc("nucleo_valores_aceitos", { p_client_id: b, p_phone: FONE })).toEqual([]);
    expect(await rpc("nucleo_valores_aceitos", { p_client_id: a, p_phone: FONE })).toHaveLength(1);

    const rodadaA = randomUUID();
    await pool.query(
      `insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, dados, consumido_em, rodada_id)
       values ($1,$2,'mensagem','real',$3,'{"sem_midia":true}'::jsonb, now(), $4)`,
      [a, FONE, randomUUID(), rodadaA],
    );
    expect(await rpc("nucleo_falhas_de_midia", { p_client_id: a, p_phone: FONE, p_rodada_id: randomUUID() })).toBe(1);
    expect(await rpc("nucleo_falhas_de_midia", { p_client_id: b, p_phone: FONE, p_rodada_id: randomUUID() })).toBe(0);
  });

  it("R8 the clock expires only its own company's hold, the notices mark is per company and adiar needs the own token", async () => {
    const inicio = daqui(2);
    await pedir(a, "ca1", { inicio });
    const pb = await pedir(b, "cb1", { inicio });
    await pool.query("update public.agendamentos set segurado_ate = now() - interval '1 second' where client_id = $1", [a]);
    await rpc("nucleo_relogio", {});
    expect(await contar("select count(*) n from public.agendamentos where client_id = $1 and status = 'segurado'", [a])).toBe(0);
    expect(await contar("select count(*) n from public.agendamentos where client_id = $1 and status = 'segurado'", [b])).toBe(1);
    expect(await contar("select count(*) n from public.nucleo_eventos where client_id = $1 and tipo = 'pedido_venceu'", [a])).toBe(1);
    expect(await contar("select count(*) n from public.nucleo_eventos where client_id = $1 and tipo = 'pedido_venceu'", [b])).toBe(0);

    // The R1 mark functions touch only the named company; pedido_avisado cannot mark B's request told.
    const marca = async (c: string) =>
      (await um<{ avisos_falhando_desde: string | null }>(pool, "select avisos_falhando_desde from public.clients where id = $1", [c])).avisos_falhando_desde;
    await rpc("nucleo_marcar_avisos_falhando", { p_client_id: a });
    expect(await marca(a)).not.toBeNull();
    expect(await marca(b)).toBeNull();
    await rpc("nucleo_marcar_avisos_falhando", { p_client_id: b });
    await rpc("nucleo_limpar_avisos_falhando", { p_client_id: b });
    expect(await marca(b)).toBeNull();
    expect(await marca(a)).not.toBeNull();
    await rpc("nucleo_pedido_avisado", { p_client_id: a, p_handoff_id: pb.resultado.handoffId });
    expect(await marca(a)).toBeNull();
    expect(await contar("select count(*) n from public.handoffs where id = $1 and avisado_em is not null", [pb.resultado.handoffId])).toBe(0);

    // Adiar with B's scope and A's token moves nothing of A's.
    const token = randomUUID();
    await pool.query("insert into public.nucleo_conversas (client_id, phone) values ($1,$2) on conflict do nothing", [a, FONE]);
    await pool.query(
      "update public.nucleo_conversas set trava_token = $3, trava_ate = now() + interval '90 seconds', pronta_em = null where client_id = $1 and phone = $2",
      [a, FONE, token],
    );
    const ev = await um<{ id: string }>(
      pool, "insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, disponivel_em) values ($1,$2,'mensagem','real',$3, now()) returning id", [a, FONE, randomUUID()],
    );
    // The arrival trigger armed the grouping wait; reset it so only adiar can move it.
    await pool.query("update public.nucleo_conversas set trava_token = $3, pronta_em = null where client_id = $1 and phone = $2", [a, FONE, token]);
    await pool.query("update public.nucleo_eventos set disponivel_em = now() where id = $1", [ev.id]);
    const ate = new Date(Date.now() + 3_600_000).toISOString();
    await rpc("nucleo_adiar", { p_client_id: b, p_phone: FONE, p_token: token, p_eventos: [Number(ev.id)], p_ate: ate });
    const antes = await um<{ token: string | null; pronta: string | null }>(
      pool, "select trava_token token, pronta_em pronta from public.nucleo_conversas where client_id = $1", [a],
    );
    expect(antes.token).toBe(token);
    expect(antes.pronta).toBeNull();
    await rpc("nucleo_adiar", { p_client_id: a, p_phone: FONE, p_token: token, p_eventos: [Number(ev.id)], p_ate: ate });
    const depois = await um<{ token: string | null; disp: Date }>(
      pool,
      `select c.trava_token token, e.disponivel_em disp from public.nucleo_conversas c
         join public.nucleo_eventos e on e.id = $2 where c.client_id = $1`,
      [a, ev.id],
    );
    expect(depois.token).toBeNull();
    expect(depois.disp.getTime()).toBe(Date.parse(ate));
  });
});
