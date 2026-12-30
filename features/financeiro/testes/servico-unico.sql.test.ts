// docs/plano-financeiro-servico-unico.md, section 7, the risks that live in SQL: one service for the
// agenda and the charge, from booked to charged, payment methods and the contact timeline.
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { listaDeTabelasDoContato, TABELAS_MANTIDAS_DO_CONTATO } from "../../../lib/apagar-contato";
import { novoPool, URL_DE_TESTE } from "../../nucleo/testes/banco";
import { um } from "../../nucleo/testes/fila";
import { SERVICOS_NA_AGENDA_MAX } from "../../../lib/agenda";
import { ferramentas, FONE, type Empresa } from "./apoio";

const OUTRO = "5500922220000@s.whatsapp.net";

describe.skipIf(!URL_DE_TESTE)("Financeiro: one service, from the agenda to the charge", () => {
  let pool: pg.Pool;
  let f: ReturnType<typeof ferramentas>;
  let a: Empresa;
  let b: Empresa;
  let hoje: string;

  beforeAll(async () => {
    pool = novoPool();
    f = ferramentas(pool);
    hoje = await f.hoje();
  });
  afterAll(() => pool.end());
  beforeEach(async () => {
    a = await f.empresa("su-a");
    b = await f.empresa("su-b");
  });

  const linhas = async <T = Record<string, unknown>>(sql: string, args: unknown[] = []) => (await pool.query(sql, args)).rows as T[];
  const como = <T = Record<string, unknown>>(userId: string, sql: string, args: unknown[]) =>
    f.como(userId, async (c) => (await c.query(sql, args)).rows as T[]);
  const unica = (valor: number) => ({ p_parcelas: [{ vencimento: hoje, valor }] });

  const servico = async (e: Empresa, nome: string, preco: number | null = null, naAgenda = true) =>
    Number((await um<{ id: string }>(
      pool,
      "insert into public.agenda_servicos (client_id, nome, preco, na_agenda, duracao_min) values ($1,$2,$3,$4,$5) returning id",
      [e.id, nome, preco, naAgenda, naAgenda ? 30 : null],
    )).id);
  const ligarAgenda = (e: Empresa, ativa = true) =>
    pool.query("update public.clients set agenda_config = jsonb_build_object('ativa', $2::boolean) where id = $1", [e.id, ativa]);
  const daAgenda = (e: Empresa) =>
    linhas<{ nome: string }>("select nome from public.agenda_servicos where client_id = $1 and ativo and na_agenda order by nome", [e.id]);
  const salvarServico = (e: Empresa, id: number | null, nome: string, extra: Record<string, unknown> = {}) =>
    f.escrever<{ servicoId: number }>("financeiro_salvar_servico", e, { p_id: id, p_nome: nome, ...extra });
  const remover = (e: Empresa, id: number) => f.escrever("financeiro_remover_servico", e, { p_id: id });

  /** A confirmed appointment `horas` from now (negative = past), with its own contact and service. */
  async function marcar(e: Empresa, horas: number, x: { phone?: string; nome?: string; servicoId?: number | null; servicoNome?: string; status?: string } = {}) {
    const r = await um<{ id: string }>(
      pool,
      `insert into public.agendamentos (client_id, phone, nome, servico_id, servico_nome, inicio, fim, status, origem, cancelado_em, segurado_ate)
       values ($1,$2,$3,$4,$5, date_trunc('minute', now()) + make_interval(hours => $6),
         date_trunc('minute', now()) + make_interval(hours => $6, mins => 30), $7, 'ia', case when $7 = 'cancelado' then now() end,
         case when $7 = 'segurado' then now() + interval '1 hour' end)
       returning id`,
      [e.id, x.phone ?? e.fone, x.nome ?? "Ana", x.servicoId ?? null, x.servicoNome ?? "Corte", horas, x.status ?? "confirmado"],
    );
    return Number(r.id);
  }
  const resolver = (e: Empresa, agendamento: number, situacao: string | null, cobranca: number | null = null) =>
    f.escrever<{ cobrancaId?: number }>("financeiro_resolver_horario", e, {
      p_agendamento_id: agendamento,
      p_situacao: situacao,
      p_cobranca_id: cobranca,
    });
  const aConfirmar = async (e: Empresa, busca: string | null = null) => {
    const l = await como<{ id: string }>(e.atendente, "select * from public.financeiro_falta_lancar($1, p_busca => $2)", [e.id, busca]);
    const [t] = await como<{ n: number }>(e.atendente, "select public.financeiro_falta_lancar_total($1, p_busca => $2) n", [e.id, busca]);
    expect(t.n).toBe(l.length);
    return l.map((x) => Number(x.id));
  };
  const previstos = (e: Empresa, extra: { busca?: string; fora?: string[]; pular?: number; limite?: number } = {}) =>
    como<{ id: string; preco: string | null; inicio: Date }>(
      e.atendente,
      "select * from public.financeiro_previstos($1,$2,$3,$4,$5)",
      [e.id, extra.fora ?? [], extra.pular ?? 0, extra.limite ?? 10, extra.busca ?? null],
    );
  const totalPrevisto = async (e: Empresa, busca: string | null = null) =>
    (await como<{ quantidade: number; soma: string; sem_valor: number }>(e.atendente, "select * from public.financeiro_previstos_total($1, p_busca => $2)", [e.id, busca]))[0];

  it("a service of the agenda is found with its price; a typed one stays out of the agenda", async () => {
    await servico(a, "Avaliação", 20000);
    const semPreco = await servico(a, "Limpeza");
    await f.criar(a, {
      p_itens: [{ nome: "avaliacao", valor: 99900 }, { nome: "LIMPEZA", valor: 0 }, { nome: "limpeza", valor: 8000 }, { nome: "Contrato anual", valor: 5000 }],
      ...unica(112900),
    });
    await f.criar(a, { p_itens: [{ nome: "Limpeza", valor: 1 }], ...unica(1) });
    const tudo = await linhas("select nome, preco::int preco, na_agenda, duracao_min from public.agenda_servicos where client_id = $1 order by public.sem_acento(nome)", [a.id]);
    expect(tudo).toEqual([
      { nome: "Avaliação", preco: 20000, na_agenda: true, duracao_min: 30 },
      { nome: "Contrato anual", preco: 5000, na_agenda: false, duracao_min: null },
      { nome: "Limpeza", preco: 8000, na_agenda: true, duracao_min: 30 },
    ]);
    const busca = await como(a.atendente, "select nome, preco::int preco from public.financeiro_servicos_busca($1,'limp')", [a.id]);
    expect(busca).toEqual([{ nome: "Limpeza", preco: 8000 }]);
    expect((await daAgenda(a)).map((s) => s.nome)).toEqual(["Avaliação", "Limpeza"]);

    // The other way round, only with "Atende na agenda" on, which asks for a duration.
    const contrato = Number((await um<{ id: string }>(pool, "select id from public.agenda_servicos where client_id = $1 and nome = 'Contrato anual'", [a.id])).id);
    await expect(salvarServico(a, contrato, "Contrato anual", { p_na_agenda: true })).rejects.toThrow("duracao_invalida");
    await expect(salvarServico(a, contrato, "x".repeat(81), { p_na_agenda: true, p_duracao_min: 60 })).rejects.toThrow("nome_longo_da_agenda");
    await expect(salvarServico(a, contrato, "Contrato", { p_duracao_min: 481 })).rejects.toThrow("duracao_invalida");
    await salvarServico(a, contrato, "Contrato anual", { p_preco: 5000, p_na_agenda: true, p_duracao_min: 60 });
    expect((await daAgenda(a)).map((s) => s.nome)).toEqual(["Avaliação", "Contrato anual", "Limpeza"]);
    // Leaving the agenda keeps the duration and the service.
    await salvarServico(a, semPreco, "Limpeza", { p_preco: 8000, p_na_agenda: false });
    expect(await um(pool, "select ativo, na_agenda, duracao_min from public.agenda_servicos where id = $1", [semPreco])).toEqual({ ativo: true, na_agenda: false, duracao_min: 30 });
    // Without the switch in the request, it stays as it is.
    await salvarServico(a, semPreco, "Limpeza", { p_preco: null });
    expect(await um(pool, "select na_agenda, preco from public.agenda_servicos where id = $1", [semPreco])).toEqual({ na_agenda: false, preco: null });
  });

  it("'Novo servico': created once per key, repeated name refused, the settings list shows the fields", async () => {
    const chave = randomUUID();
    const novo = () => salvarServico(a, null, "Retorno", { p_chave: chave, p_preco: 700 });
    const [x, y] = await Promise.all([novo(), novo()]);
    expect(y).toEqual(x);
    await expect(salvarServico(a, null, "Outro", { p_chave: chave, p_preco: 700 })).rejects.toThrow("chave_reusada");
    await expect(salvarServico(a, null, "RETORNO")).rejects.toThrow("servico_repetido");
    await salvarServico(a, null, "Sessão", { p_na_agenda: true, p_duracao_min: 50 });
    const lista = await como(a.dono, "select nome, preco::int preco, na_agenda, duracao_min from public.financeiro_servicos_pagina($1)", [a.id]);
    expect(lista).toEqual([
      { nome: "Retorno", preco: 700, na_agenda: false, duracao_min: null },
      { nome: "Sessão", preco: null, na_agenda: true, duracao_min: 50 },
    ]);
    expect(await como(b.dono, "select * from public.financeiro_servicos_pagina($1)", [a.id])).toEqual([]);
  });

  it("what explains a service: saved, kept when absent, cleared when empty, limited, out of the history", async () => {
    const textos = async (id: number) => um(pool, "select descricao, inclui, combinar_antes from public.agenda_servicos where id = $1", [id]);
    const chave = randomUUID();
    const pedido = { p_chave: chave, p_preco: 900, p_descricao: " O que e ", p_inclui: "Um\nDois", p_combinar_antes: "Chegar antes" };
    const { servicoId: id } = await salvarServico(a, null, "Com texto", pedido);
    const cheio = { descricao: "O que e", inclui: "Um\nDois", combinar_antes: "Chegar antes" };
    expect(await textos(id)).toEqual(cheio);
    // The same send again, and the same key with another text.
    expect((await salvarServico(a, null, "Com texto", pedido)).servicoId).toBe(id);
    await expect(salvarServico(a, null, "Com texto", { ...pedido, p_descricao: "Outra" })).rejects.toThrow("chave_reusada");
    // The agenda and the switch send no text: it stays.
    await salvarServico(a, id, "Com texto", { p_preco: 900 });
    expect(await textos(id)).toEqual(cheio);
    await salvarServico(a, id, "Com texto", { p_preco: 900, p_inclui: "  " });
    expect(await textos(id)).toEqual({ ...cheio, inclui: null });
    await expect(salvarServico(a, id, "Com texto", { p_descricao: "x".repeat(301) })).rejects.toThrow("texto_longo");
    await expect(salvarServico(a, id, "Com texto", { p_inclui: "x".repeat(601) })).rejects.toThrow("texto_longo");
    await expect(salvarServico(a, id, "Com texto", { p_combinar_antes: "x".repeat(201) })).rejects.toThrow("texto_longo");
    const [linha] = await como(a.dono, "select descricao, inclui, combinar_antes from public.financeiro_servicos_pagina($1, 'com texto')", [a.id]);
    expect(linha).toEqual({ ...cheio, inclui: null });
    const eventos = await linhas<{ d: string }>("select detalhe::text d from public.financeiro_eventos where client_id = $1 and entidade = 'servico' and entidade_id = $2", [a.id, id]);
    expect(eventos.some((e) => /O que e|Chegar/.test(e.d))).toBe(false);
  });

  it("the money of a page of contacts and who owes: live charges only, one company, attendant too", async () => {
    const outro = "5500911119999@s.whatsapp.net";
    const abertos = (e: Empresa, quem: string) =>
      como(quem, "select phone, saldo::int saldo, atrasado::int atrasado, pago::int pago from public.financeiro_abertos($1, $2) order by phone", [e.id, [e.fone, outro]]);
    const devem = async (atrasados: boolean) => (await como<{ d: string[] }>(a.atendente, "select public.financeiro_devedores($1, $2) d", [a.id, atrasados]))[0].d;
    const antes = (await abertos(a, a.atendente))[0] as { saldo: number; atrasado: number; pago: number } | undefined;
    const c = await f.criar(a, { p_parcelas: [{ vencimento: hoje, valor: 3000 }] });
    const { rows: [ontem] } = await pool.query("select ($1::date - 1)::text d", [hoje]);
    const v = await f.criar(a, { p_parcelas: [{ vencimento: ontem.d, valor: 2000 }] });
    await f.receber(a, c.cobrancaId, 1000);
    expect(await abertos(a, a.atendente)).toEqual([
      { phone: a.fone, saldo: (antes?.saldo ?? 0) + 4000, atrasado: (antes?.atrasado ?? 0) + 2000, pago: (antes?.pago ?? 0) + 1000 },
    ]);
    expect(await devem(false)).toEqual([a.fone]);
    expect(await devem(true)).toEqual([a.fone]);
    expect(await como(b.dono, "select * from public.financeiro_abertos($1, $2)", [a.id, [a.fone]])).toEqual([]);
    expect(await como(b.dono, "select public.financeiro_devedores($1, false) d", [a.id])).toEqual([{ d: [] }]);
    await f.escrever("financeiro_cancelar_cobranca", a, { p_cobranca_id: v.cobrancaId, p_motivo: "teste" });
    expect((await abertos(a, a.atendente))[0]).toMatchObject({ saldo: (antes?.saldo ?? 0) + 2000, atrasado: antes?.atrasado ?? 0 });
  });

  it("the company with the agenda on cannot lose its last agenda service", async () => {
    const um1 = await servico(a, "Corte");
    await servico(a, "Digitado", null, false);
    await ligarAgenda(a);
    await expect(remover(a, um1)).rejects.toThrow("ultimo_servico_da_agenda");
    await expect(salvarServico(a, um1, "Corte", { p_na_agenda: false })).rejects.toThrow("ultimo_servico_da_agenda");
    const dois = await servico(a, "Barba");
    // Both removed at once: only one goes.
    const r = await Promise.allSettled([remover(a, um1), remover(a, dois)]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await daAgenda(a)).toHaveLength(1);
    await ligarAgenda(a, false);
    const resta = Number((await um<{ id: string }>(pool, "select id from public.agenda_servicos where client_id = $1 and ativo and na_agenda", [a.id])).id);
    await remover(a, resta);
    expect(await daAgenda(a)).toHaveLength(0);
  });

  it("a future appointment changes no card; canceled or moved it leaves Previstos", async () => {
    const corte = await servico(a, "Corte", 4000);
    await servico(a, "Barba", 1000);
    const resumo = async () =>
      (await como(a.dono, "select entrou, a_receber, atrasado from public.financeiro_resumo($1,$2::date,$2::date,$2::date,$2::date,$2::date,$2::date)", [a.id, hoje]))[0];
    const antes = await resumo();
    const x = await marcar(a, 30, { servicoId: corte });
    const y = await marcar(a, 40, { servicoNome: "BARBA", nome: "Beatriz", phone: OUTRO });
    const z = await marcar(a, 50, { servicoNome: "Sem preço" });
    await marcar(a, -30, { servicoId: corte });
    await marcar(b, 30);
    expect(await resumo()).toEqual(antes);
    expect((await previstos(a)).map((p) => [Number(p.id), p.preco && Number(p.preco)])).toEqual([[x, 4000], [y, 1000], [z, null]]);
    expect(await totalPrevisto(a)).toEqual({ quantidade: 3, soma: "5000", sem_valor: 1 });
    // The price is the current one.
    await pool.query("update public.agenda_servicos set preco = 4500 where id = $1", [corte]);
    expect((await totalPrevisto(a)).soma).toBe("5500");
    // Name search (the contact's name, else the one of the appointment), notices number and pages.
    expect((await previstos(a, { busca: "beatr" })).map((p) => Number(p.id))).toEqual([y]);
    expect((await previstos(a, { busca: "ana souza" })).map((p) => Number(p.id))).toEqual([x, z]);
    expect(await totalPrevisto(a, "beatr")).toEqual({ quantidade: 1, soma: "1000", sem_valor: 0 });
    expect((await previstos(a, { fora: ["5500911110000"] })).map((p) => Number(p.id))).toEqual([y]);
    expect((await previstos(a, { limite: 1 })).map((p) => Number(p.id))).toEqual([x]);
    expect((await previstos(a, { pular: 1 })).map((p) => Number(p.id))).toEqual([y, z]);
    expect(await previstos({ ...a, atendente: b.dono })).toEqual([]);

    await pool.query("update public.agendamentos set status = 'cancelado', cancelado_em = now() where id = $1", [x]);
    await pool.query("update public.agendamentos set inicio = inicio - interval '100 hours', fim = fim - interval '100 hours' where id = $1", [y]);
    expect((await previstos(a)).map((p) => Number(p.id))).toEqual([z]);
    expect(await aConfirmar(a)).toContain(y);
  });

  it("attended twice gives one charge; missed and undo; search in 'A confirmar'", async () => {
    const h = await marcar(a, -2);
    const outro = await marcar(a, -5, { phone: OUTRO, nome: "Beatriz" });
    expect(await aConfirmar(a)).toEqual([h, outro]);
    expect(await aConfirmar(a, "beat")).toEqual([outro]);
    expect(await aConfirmar(a, "souza")).toEqual([h]);
    await resolver(a, h, "faltou");
    expect(await aConfirmar(a)).toEqual([outro]);
    await resolver(a, h, null);
    expect(await aConfirmar(a)).toEqual([h, outro]);
    const cobrar = () => f.criar(a, { ...unica(100), p_agendamento_id: h });
    const r = await Promise.allSettled([cobrar(), cobrar()]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(String((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason.message)).toBe("horario_ja_lancado");
    expect(await aConfirmar(a)).toEqual([outro]);
  });

  it("moving an answered appointment drops the answer, so it is asked again at the new time", async () => {
    const h = await marcar(a, -5);
    const outro = await marcar(a, -8);
    await resolver(a, h, "faltou");
    await resolver(a, outro, "faltou");
    const respostas = () => linhas<{ agendamento_id: string }>("select agendamento_id from public.financeiro_horarios where client_id = $1 order by 1", [a.id]);
    // A change that does not move it keeps the answer.
    await pool.query("update public.agendamentos set inicio = inicio, resumo = 'x' where id = $1", [h]);
    expect(await respostas()).toHaveLength(2);
    await pool.query("update public.agendamentos set inicio = inicio + interval '2 days', fim = fim + interval '2 days' where id = $1", [h]);
    expect((await respostas()).map((x) => Number(x.agendamento_id))).toEqual([outro]);
    // Only the end changing (another duration) counts as moved too.
    await pool.query("update public.agendamentos set fim = fim + interval '10 minutes' where id = $1", [outro]);
    expect(await respostas()).toEqual([]);
    expect(await aConfirmar(a)).toEqual([outro]);
  });

  it("a stale 'Atendido' after 'Ja incluso' creates no second charge, in both orders", async () => {
    const pacote = await f.criar(a, unica(1000));
    const h = await marcar(a, -2);
    await resolver(a, h, "incluso", pacote.cobrancaId);
    const atendido = () => f.criar(a, { p_agendamento_id: h, ...unica(300) });
    await expect(atendido()).rejects.toThrow("horario_incluso");
    const vivas = async () => (await linhas("select 1 from public.financeiro_cobrancas where client_id = $1 and cancelada_em is null", [a.id])).length;
    expect(await vivas()).toBe(1);
    // The including charge canceled: the appointment may be charged.
    await f.escrever("financeiro_cancelar_cobranca", a, { p_cobranca_id: pacote.cobrancaId, p_motivo: "x" });
    await atendido();
    // The other order: already charged, "Ja incluso" is refused.
    const outro = await f.criar(a, unica(50));
    await expect(resolver(a, h, "incluso", outro.cobrancaId)).rejects.toThrow("horario_ja_lancado");
    // "Faltou" followed by "Atendido" stays as before.
    const h2 = await marcar(a, -3);
    await resolver(a, h2, "faltou");
    await f.criar(a, { p_agendamento_id: h2, ...unica(10) });
  });

  it("timeline: a canceled charge of an appointment keeps its own row; a corrected one does not", async () => {
    const h = await marcar(a, -10);
    const errada = await f.criar(a, { p_agendamento_id: h, ...unica(100) });
    const ler = async () =>
      (await tempo(a.atendente, a.id, FONE, null, 50)).map((x) => [x.tipo, Number(x.id), x.cobranca_id === null ? null : Number(x.cobranca_id), x.cancelada_em !== null]);
    await f.escrever("financeiro_cancelar_cobranca", a, { p_cobranca_id: errada.cobrancaId, p_motivo: "x" });
    expect(await ler()).toEqual([["cobranca", errada.cobrancaId, errada.cobrancaId, true], ["horario", h, null, false]]);
    expect(await aConfirmar(a)).toEqual([h]);
    const certa = await f.criar(a, { p_agendamento_id: h, ...unica(200) });
    expect(await ler()).toEqual([["cobranca", errada.cobrancaId, errada.cobrancaId, true], ["horario", h, certa.cobrancaId, false]]);
    const nova = await f.escrever<{ cobrancaId: number }>("financeiro_corrigir_cobranca", a, {
      p_cobranca_id: certa.cobrancaId, p_itens: [{ nome: "Certo", valor: 300 }], ...unica(300),
    });
    expect(await ler()).toEqual([["cobranca", errada.cobrancaId, errada.cobrancaId, true], ["horario", h, nova.cobrancaId, false]]);
  });

  it("the agenda holds 20 services at most, also when turned on from the Financeiro", async () => {
    for (let i = 1; i < SERVICOS_NA_AGENDA_MAX; i++) await servico(a, `S${i}`);
    const fora = await servico(a, "Fora", null, false);
    const vigesimo = await salvarServico(a, null, "Vigésimo", { p_na_agenda: true, p_duracao_min: 30 });
    await expect(salvarServico(a, fora, "Fora", { p_na_agenda: true, p_duracao_min: 30 })).rejects.toThrow("limite_da_agenda");
    await expect(salvarServico(a, null, "Novo", { p_na_agenda: true, p_duracao_min: 30 })).rejects.toThrow("limite_da_agenda");
    // Editing one that is already there, or saving outside the agenda, is not blocked.
    await salvarServico(a, vigesimo.servicoId, "Vigésimo novo");
    await salvarServico(a, null, "Novo fora");
    expect(await daAgenda(a)).toHaveLength(SERVICOS_NA_AGENDA_MAX);
  });

  it("'Ja incluso': only a live charge of the same contact; canceled brings it back; corrected moves it", async () => {
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Beatriz')", [a.id, OUTRO]);
    const pacote = await f.criar(a, unica(1000));
    const deOutro = await f.criar(a, { ...unica(1000), p_phone: OUTRO });
    const deFora = await f.criar(b, unica(1000));
    const h = await marcar(a, -2);
    await expect(resolver(a, h, "incluso")).rejects.toThrow("situacao_invalida");
    await expect(resolver(a, h, "faltou", pacote.cobrancaId)).rejects.toThrow("situacao_invalida");
    await expect(resolver(a, h, "incluso", deOutro.cobrancaId)).rejects.toThrow("nao_encontrado");
    await expect(resolver(a, h, "incluso", deFora.cobrancaId)).rejects.toThrow("nao_encontrado");
    // A future one is refused as missed, and accepted as part of a service (paginas.sql.test.ts).
    await expect(resolver(a, await marcar(a, 20), "faltou")).rejects.toThrow("horario_nao_cobravel");

    expect((await resolver(a, h, "incluso", pacote.cobrancaId)).cobrancaId).toBe(pacote.cobrancaId);
    expect(await aConfirmar(a)).toEqual([]);
    const vinculo = async () => (await linhas<{ c: number }>("select cobranca_id::int c from public.financeiro_horarios where agendamento_id = $1", [h]))[0]?.c;

    const nova = await f.escrever<{ cobrancaId: number }>("financeiro_corrigir_cobranca", a, {
      p_cobranca_id: pacote.cobrancaId,
      p_itens: [{ nome: "Pacote", valor: 2000 }],
      ...unica(2000),
    });
    expect(await vinculo()).toBe(nova.cobrancaId);
    expect(await aConfirmar(a)).toEqual([]);

    await f.escrever("financeiro_cancelar_cobranca", a, { p_cobranca_id: nova.cobrancaId, p_motivo: "x" });
    expect(await aConfirmar(a)).toEqual([h]);
    await expect(resolver(a, h, "incluso", nova.cobrancaId)).rejects.toThrow("nao_encontrado");
    await resolver(a, h, "faltou");
    expect(await vinculo()).toBeNull();
  });

  it("'Ja incluso' across the ninth digit; deleting the contact still passes", async () => {
    const com9 = "5511912345678@s.whatsapp.net";
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Caio')", [a.id, com9]);
    const c = await f.criar(a, { ...unica(1000), p_phone: com9 });
    const h = await marcar(a, -2, { phone: "551112345678@s.whatsapp.net" });
    await resolver(a, h, "incluso", c.cobrancaId);
    const mesmo = await marcar(a, -4, { phone: com9 });
    await resolver(a, mesmo, "incluso", c.cobrancaId);
    const r = (await f.rpc("apagar_contato_e_financeiro", {
      p_client_id: a.id,
      p_phone: com9,
      p_lista: listaDeTabelasDoContato(),
      p_mantidas: [...TABELAS_MANTIDAS_DO_CONTATO],
    })) as { apagou: boolean };
    expect(r.apagou).toBe(true);
  });

  const formas = (e: Empresa, prontas: string[], vezes = 24, extra: Record<string, unknown> = {}) =>
    f.escrever("financeiro_salvar_formas", e, { p_formas: prontas, p_vezes_maximo: vezes, ...extra });
  const forma = (e: Empresa, id: number | null, nome: string, ativa = true, extra: Record<string, unknown> = {}) =>
    f.escrever<{ formaId: number }>("financeiro_salvar_forma", e, { p_id: id, p_nome: nome, p_ativa: ativa, ...extra });

  it("a method turned off: refused when new, accepted in the retry, kept in the history", async () => {
    const convenio = (await forma(a, null, "Convênio")).formaId;
    const c = await f.criar(a, unica(10000));
    const pedido = { p_chave: randomUUID(), p_forma: "personalizada", p_forma_id: convenio };
    const r = await f.receber(a, c.cobrancaId, 1000, pedido);
    const pix = { p_chave: randomUUID() };
    await f.receber(a, c.cobrancaId, 500, pix);
    const naHora = { p_chave: randomUUID(), ...unica(300), p_pagamento: { valor: 300, forma: "personalizada", formaId: convenio } };
    const nova = await f.criar(a, naHora);

    await forma(a, convenio, "Convênio", false);
    await formas(a, ["dinheiro"]);
    expect(await f.receber(a, c.cobrancaId, 1000, pedido)).toEqual(r);
    await f.receber(a, c.cobrancaId, 500, pix);
    expect(await f.criar(a, naHora)).toEqual(nova);
    await expect(f.receber(a, c.cobrancaId, 1, { p_forma: "personalizada", p_forma_id: convenio })).rejects.toThrow("forma_desligada");
    await expect(f.receber(a, c.cobrancaId, 1)).rejects.toThrow("forma_desligada");
    await expect(f.criar(a, { ...unica(10), p_pagamento: { valor: 10, forma: "pix" } })).rejects.toThrow("forma_desligada");
    await expect(f.receber(a, c.cobrancaId, 1, { p_forma: "transferencia" })).rejects.toThrow("forma_invalida");
    await expect(f.receber(a, c.cobrancaId, 1, { p_forma: "personalizada" })).rejects.toThrow("forma_invalida");
    await expect(f.receber(a, c.cobrancaId, 1, { p_forma: "dinheiro", p_forma_id: convenio })).rejects.toThrow("forma_invalida");
    const doOutro = (await forma(b, null, "Permuta")).formaId;
    await expect(f.receber(a, c.cobrancaId, 1, { p_forma: "personalizada", p_forma_id: doOutro })).rejects.toThrow("forma_invalida");

    // Renaming does not rewrite the history; the totals show the current name.
    await forma(a, convenio, "Plano de saúde", false);
    const hist = await como(a.atendente, "select forma, forma_id::int, forma_nome, valor::int from public.financeiro_pagamentos_do_contato($1, p_cobranca_id => $2) order by id", [a.id, c.cobrancaId]);
    expect(hist).toEqual([
      { forma: "personalizada", forma_id: convenio, forma_nome: "Convênio", valor: 1000 },
      { forma: "pix", forma_id: null, forma_nome: null, valor: 500 },
    ]);
    const [{ formas: totais }] = await como<{ formas: unknown }>(a.dono, "select formas from public.financeiro_resumo($1,$2::date,$2::date,$2::date,$2::date,$2::date,$2::date)", [a.id, hoje]);
    expect(totais).toEqual([
      { forma: "personalizada", formaId: convenio, formaNome: "Plano de saúde", valor: 1300 },
      { forma: "pix", formaId: null, formaNome: null, valor: 500 },
    ]);
    const [{ r: lidas }] = await como<{ r: unknown }>(a.atendente, "select public.financeiro_formas_da_empresa($1) r", [a.id]);
    expect(lidas).toEqual({ formas: ["dinheiro"], vezesMaximo: 24, personalizadas: [{ id: convenio, nome: "Plano de saúde", ativa: false }] });
    const [{ r: defora }] = await como<{ r: { personalizadas: unknown[] } }>(b.dono, "select public.financeiro_formas_da_empresa($1) r", [a.id]);
    expect(defora.personalizadas).toEqual([]);
  });

  it("the installment limit of the card", async () => {
    const c = await f.criar(a, unica(10000));
    await formas(a, ["cartao_credito"], 3);
    const cartao = (vezes: number | null) => f.receber(a, c.cobrancaId, 100, { p_forma: "cartao_credito", p_vezes: vezes });
    await expect(cartao(4)).rejects.toThrow("vezes_invalidas");
    await cartao(3);
    await formas(a, ["cartao_credito"], 1);
    await expect(cartao(2)).rejects.toThrow("vezes_invalidas");
    await cartao(1);
    await expect(formas(a, ["cartao_credito"], 25)).rejects.toThrow("vezes_invalidas");
    await expect(formas(a, ["boleto"])).rejects.toThrow("forma_invalida");
  });

  it("at least one method stays on; names are not repeated nor taken from the ready ones", async () => {
    await expect(formas(a, [])).rejects.toThrow("ultima_forma");
    const k = randomUUID();
    const um1 = await forma(a, null, "Convênio", true, { p_chave: k });
    expect(await forma(a, null, "Convênio", true, { p_chave: k })).toEqual(um1);
    await expect(forma(a, null, "Permuta", true, { p_chave: k })).rejects.toThrow("chave_reusada");
    await expect(forma(a, null, "CONVENIO")).rejects.toThrow("forma_repetida");
    await expect(forma(a, null, "cartao de credito")).rejects.toThrow("forma_repetida");
    await expect(forma(a, null, " ")).rejects.toThrow("nome_de_forma_invalido");
    await expect(forma(a, null, "x".repeat(41))).rejects.toThrow("nome_de_forma_invalido");
    await expect(forma(b, um1.formaId, "Minha")).rejects.toThrow("nao_encontrado");
    await formas(a, []);
    await expect(forma(a, um1.formaId, "Convênio", false)).rejects.toThrow("ultima_forma");
    await formas(a, ["pix"]);
    await forma(a, um1.formaId, "Convênio", false);
    await expect(formas(a, [])).rejects.toThrow("ultima_forma");
  });

  interface Linha {
    tipo: string;
    id: string;
    em: Date;
    agendamento_id: string | null;
    cobranca_id: string | null;
    servico: string;
    origem: string | null;
    confirmado_em: Date | null;
    status: string | null;
    resposta: string | null;
    incluso_cobranca_id: string | null;
    preco: string | null;
    total: string | null;
    pago: string | null;
    saldo: string | null;
    atrasado: string | null;
    ultimo_pagamento: string | null;
    cancelada_em: Date | null;
  }
  const tempo = (userId: string, clientId: string, phone: string, cursor: Linha | null = null, limite = 10) =>
    como<Linha>(userId, "select *, ultimo_pagamento::text from public.financeiro_linha_do_tempo($1,$2,$3,$4,$5,$6)", [
      clientId, phone, cursor?.em ?? null, cursor?.tipo ?? null, cursor?.id ?? null, limite,
    ]);

  it("timeline: one row per appointment with its charge, replaced out, canceled muted", async () => {
    const corte = await servico(a, "Corte", 4000);
    const cobrado = await marcar(a, -10, { servicoId: corte });
    await pool.query("update public.agendamentos set confirmado_em = now() where id = $1", [cobrado]);
    const c = await f.criar(a, { p_agendamento_id: cobrado, p_parcelas: [{ vencimento: hoje, valor: 600 }, { vencimento: hoje, valor: 400 }] });
    await f.receber(a, c.cobrancaId, 600);
    const faltou = await marcar(a, -20);
    await resolver(a, faltou, "faltou");
    const incluso = await marcar(a, -30);
    await resolver(a, incluso, "incluso", c.cobrancaId);
    const futuro = await marcar(a, 40, { servicoId: corte });
    const cancelado = await marcar(a, 30, { status: "cancelado" });
    await marcar(a, 50, { status: "segurado" });
    const velha = await f.criar(a, unica(100));
    const nova = await f.escrever<{ cobrancaId: number }>("financeiro_corrigir_cobranca", a, {
      p_cobranca_id: velha.cobrancaId, p_itens: [{ nome: "Avulso", valor: 200 }], ...unica(200),
    });
    const morta = await f.criar(a, unica(300));
    await f.escrever("financeiro_cancelar_cobranca", a, { p_cobranca_id: morta.cobrancaId, p_motivo: "x" });
    await f.criar(b, unica(5000));

    const l = await tempo(a.atendente, a.id, FONE, null, 50);
    const resumo = l.map((x) => [x.tipo, Number(x.id)]);
    expect(resumo).toEqual([
      ["horario", futuro],
      ["horario", cancelado],
      ["cobranca", morta.cobrancaId],
      ["cobranca", nova.cobrancaId],
      ["horario", cobrado],
      ["horario", faltou],
      ["horario", incluso],
    ]);
    const por = (id: number) => l.find((x) => x.tipo === "horario" && Number(x.id) === id)!;
    expect(por(cobrado)).toMatchObject({
      agendamento_id: String(cobrado), cobranca_id: String(c.cobrancaId), total: "1000", pago: "600", saldo: "400",
      atrasado: "0", ultimo_pagamento: hoje, preco: "4000", origem: "ia", status: "confirmado", resposta: null,
    });
    expect(por(cobrado).confirmado_em).not.toBeNull();
    expect(por(faltou)).toMatchObject({ resposta: "faltou", cobranca_id: null, total: null });
    expect(por(incluso)).toMatchObject({ resposta: "incluso", incluso_cobranca_id: String(c.cobrancaId), cobranca_id: null });
    expect(por(futuro)).toMatchObject({ preco: "4000", total: null, resposta: null });
    expect(por(cancelado).status).toBe("cancelado");
    expect(l.find((x) => Number(x.cobranca_id) === morta.cobrancaId && x.tipo === "cobranca")!.cancelada_em).not.toBeNull();

    // The including charge canceled: the appointment has no answer again.
    await f.escrever("financeiro_cancelar_cobranca", a, { p_cobranca_id: nova.cobrancaId, p_motivo: "x" });
    const i2 = await marcar(a, -40);
    const k = await f.criar(a, unica(10));
    await resolver(a, i2, "incluso", k.cobrancaId);
    await f.escrever("financeiro_cancelar_cobranca", a, { p_cobranca_id: k.cobrancaId, p_motivo: "x" });
    expect((await tempo(a.dono, a.id, FONE, null, 50)).find((x) => Number(x.id) === i2 && x.tipo === "horario")).toMatchObject({ resposta: null, incluso_cobranca_id: null });
  });

  it("timeline: equal dates at the page borders never lose or repeat a row; only the company's members", async () => {
    // Canceled ones may share the instant; charges are given the same one.
    const h = await marcar(a, -10, { status: "cancelado" });
    for (let i = 0; i < 3; i++) await marcar(a, -10, { status: "cancelado" });
    for (let i = 0; i < 4; i++) await f.criar(a, unica(100));
    await pool.query(
      `update public.financeiro_cobrancas set created_at = (select inicio + interval '1 microsecond' * (financeiro_cobrancas.id % 3)
         from public.agendamentos where id = $2) where client_id = $1`,
      [a.id, h],
    );
    const inteira = (await tempo(a.atendente, a.id, FONE, null, 50)).map((x) => `${x.tipo}:${x.id}`);
    expect(inteira).toHaveLength(8);
    for (const limite of [1, 2, 3]) {
      const andada: string[] = [];
      let cursor: Linha | null = null;
      for (let i = 0; i < 10; i++) {
        const pagina: Linha[] = await tempo(a.atendente, a.id, FONE, cursor, limite);
        if (pagina.length === 0) break;
        andada.push(...pagina.map((x) => `${x.tipo}:${x.id}`));
        cursor = pagina[pagina.length - 1];
      }
      expect(andada).toEqual(inteira);
    }
    expect(await tempo(b.dono, a.id, FONE)).toEqual([]);
    expect(await tempo(b.atendente, b.id, FONE)).toEqual([]);
  });

  it("an appointment under the other ninth digit spelling sees its contact's charges and charges the contact", async () => {
    const contato = "5500987654321@s.whatsapp.net";
    const sem9 = "550087654321@s.whatsapp.net";
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Bia')", [a.id, contato]);
    const doContato = (userId: string, clientId: string, phone: string) =>
      como<{ id: string }>(userId, "select id from public.financeiro_cobrancas_do_contato($1,$2)", [clientId, phone]);
    const antiga = await f.criar(a, { p_phone: contato, ...unica(100) });
    expect((await doContato(a.atendente, a.id, sem9)).map((c) => Number(c.id))).toEqual([antiga.cobrancaId]);
    expect(await doContato(b.dono, a.id, sem9)).toEqual([]);

    // "Já incluso" with what that read offers, then "Atendido" as the route sends it (the contact's spelling).
    const incluso = await marcar(a, -30, { phone: sem9 });
    await resolver(a, incluso, "incluso", antiga.cobrancaId);
    const atendido = await marcar(a, -10, { phone: sem9 });
    const nova = await f.criar(a, { p_phone: contato, p_agendamento_id: atendido, ...unica(200) });
    expect(await um(pool, "select phone from public.financeiro_cobrancas where id = $1", [nova.cobrancaId])).toEqual({ phone: contato });
    const tempo = await como<{ tipo: string; id: string; cobranca_id: string | null }>(
      a.atendente, "select tipo, id, cobranca_id from public.financeiro_linha_do_tempo($1,$2)", [a.id, contato]);
    expect(tempo.filter((l) => l.tipo === "horario").map((l) => Number(l.id))).toEqual([atendido, incluso]);
    expect(tempo).toHaveLength(3);

    // The other spelling is a contact of its own: each one reads only its own.
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Outra')", [a.id, sem9]);
    expect(await doContato(a.dono, a.id, sem9)).toEqual([]);
  });

  it("the new tables and reads: no write from the browser, nothing for anon", async () => {
    const negado = /permission denied|permissão negada/;
    for (const sql of [
      "insert into public.financeiro_formas (client_id, nome) values ($1,'x')",
      "insert into public.financeiro_config (client_id, formas, vezes_maximo) values ($1,'{pix}',1)",
      "update public.agenda_servicos set preco = 1 where client_id = $1",
      "select public.financeiro_salvar_formas($1,$1,'x',gen_random_uuid(),'{pix}',1)",
    ]) {
      await expect(f.como(a.dono, (c) => c.query(sql, [a.id]))).rejects.toThrow(negado);
    }
    for (const sql of [
      "select * from public.financeiro_linha_do_tempo($1,'x')",
      "select * from public.financeiro_previstos($1)",
      "select public.financeiro_formas_da_empresa($1)",
    ]) {
      await expect(
        f.como(a.dono, async (c) => {
          await c.query("set local role anon");
          await c.query(sql, [a.id]);
        }),
      ).rejects.toThrow(negado);
    }
  });
});
