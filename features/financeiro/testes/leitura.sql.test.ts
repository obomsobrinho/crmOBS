// Financeiro reads over the real SQL with RLS: who sees what, two companies, the month, the queue.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { novoPool, URL_DE_TESTE } from "../../nucleo/testes/banco";
import { um } from "../../nucleo/testes/fila";
import { somarMeses } from "../../../lib/financeiro";
import { pedidoDoResumo, periodoDe, periodoLivre, type PedidoDoResumo, type PeriodoDoFinanceiro } from "../../../lib/financeiro-periodo";
import { somarDias } from "../../../lib/fuso";
import { ferramentas, FONE, type Empresa } from "./apoio";

// The server message follows the locale of the local Postgres.
const NEGADO = /permission denied|permissão negada/;
const TABELAS = ["cobrancas", "itens", "parcelas", "pagamentos", "horarios", "despesas", "eventos"].map((t) => [t, `financeiro_${t}`]);
TABELAS.push(["servicos", "agenda_servicos"]);

describe.skipIf(!URL_DE_TESTE)("Financeiro: reads", () => {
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
    a = await f.empresa("le-a");
    b = await f.empresa("le-b");
  });

  const unica = (valor: number, vencimento = hoje) => ({ p_parcelas: [{ vencimento, valor }] });

  async function semear(e: Empresa, valor: number) {
    const c = await f.criar(e, unica(valor, somarDias(hoje, -3)));
    await f.receber(e, c.cobrancaId, Math.floor(valor / 2));
    await f.escrever("financeiro_salvar_despesa", e, { p_descricao: "Luz", p_valor: 700, p_vencimento: hoje });
    await f.escrever("financeiro_resolver_horario", e, { p_agendamento_id: await f.horario(e, 2), p_situacao: "faltou" });
    return c;
  }

  const contar = (userId: string, clientId?: string) =>
    f.como(userId, async (c) => {
      const saida: Record<string, number> = {};
      for (const [t, tabela] of TABELAS) {
        const { rows } = await c.query(
          `select count(*)::int n from public.${tabela} where $1::uuid is null or client_id = $1`,
          [clientId ?? null],
        );
        saida[t] = rows[0].n;
      }
      return saida;
    });

  const doPeriodo = (userId: string, clientId: string, p: PedidoDoResumo) =>
    f.como(userId, async (c) =>
      (await c.query("select *, grafico::text, formas::text from public.financeiro_resumo($1,$2,$3,$4,$5,$6,$7)", [
        clientId, p.de, p.ate, p.antes.de, p.antes.ate, p.grafico.de, p.grafico.ate,
      ])).rows[0]);
  /** The month that holds `dia`. */
  const resumo = (userId: string, clientId: string, dia: string) => doPeriodo(userId, clientId, pedidoDoResumo(periodoDe("mes", dia), hoje));
  const numeros = (r: Record<string, string>) =>
    Object.fromEntries(Object.entries(r).filter(([k]) => k !== "grafico" && k !== "formas").map(([k, v]) => [k, Number(v)]));

  const pagina = (userId: string, clientId: string, filtro: string, extra: unknown[] = []) =>
    f.como(userId, async (c) => {
      const { rows } = await c.query("select * from public.financeiro_parcelas_pagina($1,$2,$3,$4,$5,$6,$7)", [
        clientId, filtro, extra[0] ?? null, extra[1] ?? [], extra[2] ?? 0, extra[3] ?? 10, null,
      ]);
      return rows;
    });

  it("each company sees only its own rows; the attendant sees no payables and no history", async () => {
    await semear(a, 1000);
    await semear(b, 3000);
    expect(await contar(a.dono, b.id)).toEqual({ cobrancas: 0, itens: 0, servicos: 0, parcelas: 0, pagamentos: 0, horarios: 0, despesas: 0, eventos: 0 });
    const dono = await contar(a.dono);
    expect(dono).toMatchObject({ cobrancas: 1, itens: 1, servicos: 1, parcelas: 1, pagamentos: 1, horarios: 1, despesas: 1 });
    expect(dono.eventos).toBeGreaterThan(0);
    expect(await contar(a.atendente)).toEqual({ cobrancas: 1, itens: 1, servicos: 1, parcelas: 1, pagamentos: 1, horarios: 1, despesas: 0, eventos: 0 });
  });

  it("a person in two companies gets only the company asked for", async () => {
    await semear(a, 1000);
    await semear(b, 3000);
    await f.vincular(a.dono, b.id, "dono");
    const linhas = await pagina(a.dono, a.id, "atrasadas");
    expect(linhas.map((l) => Number(l.saldo))).toEqual([500]);
    expect(numeros(await resumo(a.dono, a.id, hoje))).toMatchObject({ entrou: 500, atrasado: 500 });
    expect(numeros(await resumo(a.dono, b.id, hoje))).toMatchObject({ entrou: 1500, atrasado: 1500 });
    const contato = await f.como(a.dono, async (c) => (await c.query("select * from public.financeiro_contato_resumo($1,$2)", [a.id, FONE])).rows[0]);
    expect(numeros(contato)).toEqual({ total: 1000, pago: 500, saldo: 500, atrasado: 500 });
    const lista = await f.como(a.dono, async (c) => (await c.query("select * from public.financeiro_cobrancas_do_contato($1,$2)", [a.id, FONE])).rows);
    expect(lista).toHaveLength(1);
    expect([Number(lista[0].total), Number(lista[0].pago), Number(lista[0].saldo)]).toEqual([1000, 500, 500]);
  });

  it("the summary is refused to the attendant, to another company's owner and to anon", async () => {
    await semear(a, 1000);
    await expect(resumo(a.atendente, a.id, hoje)).rejects.toThrow("sem_permissao");
    await expect(resumo(b.dono, a.id, hoje)).rejects.toThrow("sem_permissao");
    await expect(
      f.como(a.dono, async (c) => {
        await c.query("set local role anon");
        await c.query("select * from public.financeiro_resumo($1, $2, $2, $2, $2, $2, $2)", [a.id, hoje]);
      }),
    ).rejects.toThrow(NEGADO);
  });

  it("the browser cannot write a table nor call a write function", async () => {
    await expect(f.como(a.dono, (c) => c.query("insert into public.financeiro_despesas (client_id, descricao, valor, vencimento, chave) values ($1,'x',1,current_date,gen_random_uuid())", [a.id]))).rejects.toThrow(NEGADO);
    await expect(f.como(a.dono, (c) => c.query("update public.financeiro_parcelas set pago = 1"))).rejects.toThrow(NEGADO);
    await expect(f.como(a.dono, (c) => c.query("select public.financeiro_cancelar_despesa($1,$2,'x',gen_random_uuid(),1)", [a.id, a.dono]))).rejects.toThrow(NEGADO);
    await expect(f.como(a.dono, (c) => c.query("select public.apagar_contato_e_financeiro($1,'x','{}','{}')", [a.id]))).rejects.toThrow(NEGADO);
  });

  it("the month closes on the Sao Paulo day", async () => {
    // 23h of the last day in Sao Paulo is already the next day in UTC.
    const dia = await um<{ d: string }>(pool, "select public.financeiro_dia_sp('2027-01-31T23:00:00-03:00')::text d");
    expect(dia.d).toBe("2027-01-31");
    const primeiro = `${hoje.slice(0, 7)}-01`;
    const ultimoDoAnterior = somarDias(primeiro, -1);
    const c = await f.criar(a, unica(10000, somarDias(primeiro, -40)));
    await f.receber(a, c.cobrancaId, 100, { p_pago_em: ultimoDoAnterior });
    await f.receber(a, c.cobrancaId, 30, { p_pago_em: primeiro });
    expect(numeros(await resumo(a.dono, a.id, ultimoDoAnterior)).entrou).toBe(100);
    expect(numeros(await resumo(a.dono, a.id, hoje)).entrou).toBe(30);
  });

  it("totals: 500 in, a bill of 200 unpaid then paid; undone payments leave", async () => {
    const fimDoMes = somarDias(somarMeses(`${hoje.slice(0, 7)}-01`, 1), -1);
    const c = await f.criar(a, { p_parcelas: [{ vencimento: hoje, valor: 50000 }, { vencimento: fimDoMes, valor: 700 }, { vencimento: somarMeses(hoje, 1), valor: 900 }] });
    const r = await f.receber(a, c.cobrancaId, 50000);
    const d = await f.escrever<{ despesaId: number }>("financeiro_salvar_despesa", a, { p_descricao: "Luz", p_valor: 20000, p_vencimento: hoje });
    expect(numeros(await resumo(a.dono, a.id, hoje))).toEqual({ entrou: 50000, entrou_antes: 0, a_receber: 700, atrasado: 0, contas_pagas: 0, contas_a_pagar: 20000, contas_atrasadas: 0 });
    await f.escrever("financeiro_pagar_despesa", a, { p_id: d.despesaId });
    expect(numeros(await resumo(a.dono, a.id, hoje))).toMatchObject({ entrou: 50000, contas_pagas: 20000, contas_a_pagar: 0 });
    await f.escrever("financeiro_estornar", a, { p_cobranca_id: c.cobrancaId, p_recebimento_id: r.recebimentoId, p_motivo: "x" });
    expect(numeros(await resumo(a.dono, a.id, hoje))).toMatchObject({ entrou: 0, contas_pagas: 20000 });
    expect(numeros(await resumo(a.dono, a.id, somarMeses(hoje, 1)))).toMatchObject({ a_receber: 900 });
  });

  it("any period: the day, the week, a chosen range; the chart and the methods add up to what came in", async () => {
    const c = await f.criar(a, { p_parcelas: [-9, -2, 0, 3].map((n) => ({ vencimento: somarDias(hoje, n), valor: 1000 })) });
    await f.receber(a, c.cobrancaId, 300, { p_pago_em: somarDias(hoje, -7) });
    await f.receber(a, c.cobrancaId, 200, { p_pago_em: somarDias(hoje, -1), p_forma: "dinheiro" });
    await f.receber(a, c.cobrancaId, 100, { p_pago_em: hoje });
    const d = await f.escrever<{ despesaId: number }>("financeiro_salvar_despesa", a, { p_descricao: "Luz", p_valor: 70, p_vencimento: somarDias(hoje, -20) });
    const ler = (p: PeriodoDoFinanceiro) => doPeriodo(a.dono, a.id, pedidoDoResumo(p, hoje));

    // The day is compared with the same weekday of the week before; the late bill is owed today.
    expect(numeros(await ler(periodoDe("dia", hoje)))).toMatchObject({ entrou: 100, entrou_antes: 300, a_receber: 2400, atrasado: 1400, contas_a_pagar: 70, contas_atrasadas: 70 });
    // Tomorrow owes nothing of the past.
    expect(numeros(await ler(periodoDe("dia", somarDias(hoje, 1))))).toMatchObject({ entrou: 0, a_receber: 0, contas_a_pagar: 0 });
    // The bills list of a period is what its number adds up.
    const contas = (de: string, ate: string) =>
      f.como(a.dono, async (x) => (await x.query("select valor::int from public.financeiro_despesas_pagina($1,'no_periodo',0,10,$2,$3)", [a.id, de, ate])).rows.map((l) => l.valor));
    expect(await contas(hoje, hoje)).toEqual([70]);
    expect(await contas(somarDias(hoje, 1), somarDias(hoje, 1))).toEqual([]);
    await f.escrever("financeiro_pagar_despesa", a, { p_id: d.despesaId });
    const r = await ler(periodoLivre(somarDias(hoje, -7), hoje));
    expect(numeros(r)).toMatchObject({ entrou: 600, a_receber: 2400, contas_pagas: 70, contas_atrasadas: 0 });
    expect(JSON.parse(r.formas)).toEqual([
      { forma: "pix", formaId: null, formaNome: null, valor: 400 },
      { forma: "dinheiro", formaId: null, formaNome: null, valor: 200 },
    ]);
    expect(JSON.parse(r.grafico)).toEqual([
      { dia: somarDias(hoje, -7), entrou: 300, saiu: 0 },
      { dia: somarDias(hoje, -1), entrou: 200, saiu: 0 },
      { dia: hoje, entrou: 100, saiu: 70 },
    ]);
    // A long window comes by month, and still adds up.
    const ano = JSON.parse((await ler(periodoLivre(somarDias(hoje, -365), hoje))).grafico) as { dia: string; entrou: number }[];
    expect(ano.every((x) => x.dia.endsWith("-01"))).toBe(true);
    expect(ano.reduce((s, x) => s + x.entrou, 0)).toBe(600);
    await expect(doPeriodo(a.dono, a.id, { de: somarDias(hoje, -366), ate: hoje, antes: { de: hoje, ate: hoje }, grafico: { de: hoje, ate: hoje } })).rejects.toThrow("data_invalida");

    // The list of the period adds up to its number, page by page.
    const lista = await f.como(a.dono, async (x) =>
      (await x.query("select saldo::int from public.financeiro_parcelas_pagina($1,'no_periodo',null,'{}',0,10,$2,$3)", [a.id, somarDias(hoje, -7), hoje])).rows);
    expect(lista.reduce((s, l) => s + l.saldo, 0)).toBe(2400);
  });

  it("lists: filters, numbered pages, search without accents, the notices number left out", async () => {
    for (let i = 0; i < 12; i++) await f.criar(a, unica(100 + i, somarDias(hoje, -20 + i)));
    const ref = await f.criar(a, { ...unica(999, hoje), p_referencia: "Ação 0001" });
    const p1 = await pagina(a.atendente, a.id, "atrasadas");
    expect(p1).toHaveLength(10);
    const p2 = await pagina(a.atendente, a.id, "atrasadas", [null, [], 10]);
    expect([...p1, ...p2].map((l) => Number(l.valor))).toEqual(Array.from({ length: 12 }, (_, i) => 100 + i));
    // "aberto" is both, late first by due date.
    expect((await pagina(a.dono, a.id, "aberto", [null, [], 10])).map((l) => Number(l.valor))).toEqual([110, 111, 999]);
    expect((await pagina(a.dono, a.id, "atrasadas", ["ana souza"])).length).toBe(10);
    expect((await pagina(a.dono, a.id, "aberto", ["acao"])).map((l) => l.referencia)).toEqual(["Ação 0001"]);
    expect(await pagina(a.dono, a.id, "aberto", ["nada"])).toHaveLength(0);
    expect(await pagina(a.dono, a.id, "aberto", [null, ["5500911110000"]])).toHaveLength(0);

    // A paid part leaves the list (there is no paid filter: "Recebidos" reads the payments).
    await f.receber(a, ref.cobrancaId, 999);
    expect(await pagina(a.dono, a.id, "aberto", ["acao"])).toHaveLength(0);
  });

  it("the customer sheet: totals equal to the sum of its charges, across pages, for one company only", async () => {
    for (let i = 1; i <= 11; i++) await f.criar(a, { p_parcelas: [{ vencimento: somarDias(hoje, i - 6), valor: 100 * i }] });
    const primeiro = await f.criar(a, { p_itens: [{ nome: "Um", valor: 700 }, { nome: "Dois", valor: 300 }], p_parcelas: [{ vencimento: hoje, valor: 1000 }] });
    await f.receber(a, primeiro.cobrancaId, 400);
    await f.criar(b, unica(5000));
    const ler = (cursor: number | null) =>
      f.como(a.atendente, async (c) => (await c.query("select * from public.financeiro_cobrancas_do_contato($1,$2,$3)", [a.id, FONE, cursor])).rows);
    const p1 = await ler(null);
    const p2 = await ler(Number(p1[9].id));
    const todos = [...p1, ...p2];
    expect(todos).toHaveLength(12);
    expect(todos[0].itens).toEqual([{ nome: "Um", valor: 700 }, { nome: "Dois", valor: 300 }]);
    expect(todos[0].parcelas).toMatchObject([{ valor: 1000, pago: 400, saldo: 600 }]);
    const soma = (k: string) => todos.reduce((s, l) => s + Number(l[k]), 0);
    const resumoDele = await f.como(a.dono, async (c) => (await c.query("select * from public.financeiro_contato_resumo($1,$2)", [a.id, FONE])).rows[0]);
    expect(numeros(resumoDele)).toEqual({ total: soma("total"), pago: soma("pago"), saldo: soma("saldo"), atrasado: soma("atrasado") });
    expect(soma("total")).toBe(7600);
    const um1 = await f.como(a.dono, async (c) => (await c.query("select * from public.financeiro_cobrancas_do_contato($1, p_id => $2)", [a.id, primeiro.cobrancaId])).rows);
    expect(um1.map((l) => Number(l.id))).toEqual([primeiro.cobrancaId]);
    const deFora = await f.como(b.dono, async (c) => (await c.query("select * from public.financeiro_cobrancas_do_contato($1, p_id => $2)", [a.id, primeiro.cobrancaId])).rows);
    expect(deFora).toHaveLength(0);
  });

  it("the open balance of a contact: one row per charge with a balance, late first, adding up", async () => {
    const aberto = async (userId: string, clientId: string) =>
      (await f.como(userId, async (c) => (await c.query("select public.financeiro_contato_aberto($1,$2) as r", [clientId, FONE])).rows[0])).r;
    expect(await aberto(a.dono, a.id)).toEqual({ ultima: null, linhas: [] });
    // Twelve charges: more than a page, all of them in the rows.
    for (let i = 1; i <= 12; i++) await f.criar(a, unica(100, somarDias(hoje, i)));
    // Only one installment of this one is late, after a paid one.
    const parte = await f.criar(a, { p_parcelas: [-40, -10, 20, 50].map((n) => ({ vencimento: somarDias(hoje, n), valor: 300 })) });
    await f.receber(a, parte.cobrancaId, 300);
    const duas = await f.criar(a, { p_parcelas: [-30, -5].map((n) => ({ vencimento: somarDias(hoje, n), valor: 50 })) });
    const quitada = await f.criar(a, unica(700, hoje));
    await f.receber(a, quitada.cobrancaId, 700);
    await f.criar(b, unica(5000));

    const r = await aberto(a.atendente, a.id);
    expect(r.ultima).toBe(quitada.cobrancaId);
    expect(r.linhas).toHaveLength(14);
    expect(r.linhas[0]).toMatchObject({ cobrancaId: duas.cobrancaId, saldo: 100, atrasado: 100, atrasadas: 2, ordem: 1, ordemTotal: 2, parcela: 50 });
    expect(r.linhas[1]).toMatchObject({
      cobrancaId: parte.cobrancaId, saldo: 900, atrasado: 300, atrasadas: 1, tipo: "parte", ordem: 2, ordemTotal: 4,
      vencimento: somarDias(hoje, -10), parcela: 300,
    });
    expect(r.linhas.slice(2).map((l: { vencimento: string }) => l.vencimento)).toEqual(Array.from({ length: 12 }, (_, i) => somarDias(hoje, i + 1)));
    const resumoDele = await f.como(a.dono, async (c) => (await c.query("select * from public.financeiro_contato_resumo($1,$2)", [a.id, FONE])).rows[0]);
    const soma = (k: "saldo" | "atrasado") => r.linhas.reduce((t: number, l: Record<string, number>) => t + l[k], 0);
    expect(numeros(resumoDele)).toMatchObject({ saldo: soma("saldo"), atrasado: soma("atrasado") });
    // Another company reads nothing, and anon is refused.
    expect(await aberto(b.dono, a.id)).toEqual({ ultima: null, linhas: [] });
    await expect(
      f.como(a.dono, async (c) => {
        await c.query("set local role anon");
        await c.query("select public.financeiro_contato_aberto($1,$2)", [a.id, FONE]);
      }),
    ).rejects.toThrow(NEGADO);
  });

  it("the payments of a contact: newest first, one line per receipt, keyset pages", async () => {
    const c = await f.criar(a, { p_parcelas: [{ vencimento: hoje, valor: 600 }, { vencimento: somarMeses(hoje, 1), valor: 600 }] });
    await f.receber(a, c.cobrancaId, 700, { p_pago_em: somarDias(hoje, -2) }); // spread over two parts
    for (let i = 0; i < 10; i++) await f.receber(a, c.cobrancaId, 10);
    const ler = (data: string | null, id: number | null) =>
      f.como(a.atendente, async (cx) =>
        (await cx.query("select id::int, valor::int, pago_em::text d, descricao from public.financeiro_pagamentos_do_contato($1,$2,$3,$4)", [a.id, FONE, data, id])).rows);
    const p1 = await ler(null, null);
    expect(p1).toHaveLength(10);
    const p2 = await ler(p1[9].d, p1[9].id);
    expect(p2).toMatchObject([{ valor: 700, descricao: "Serviço combinado" }]);
    const outra = await f.como(b.dono, async (cx) => (await cx.query("select * from public.financeiro_pagamentos_do_contato($1,$2)", [a.id, FONE])).rows);
    expect(outra).toHaveLength(0);
  });

  it("a late bill of an earlier month counts in the current month, not in another one", async () => {
    const primeiro = `${hoje.slice(0, 7)}-01`;
    const conta = (valor: number, vencimento: string) => f.escrever("financeiro_salvar_despesa", a, { p_descricao: "x", p_valor: valor, p_vencimento: vencimento });
    await conta(100, somarDias(primeiro, -40));
    await conta(20, somarDias(primeiro, -1));
    await conta(3, hoje);
    await conta(7000, somarMeses(primeiro, 1));
    expect(numeros(await resumo(a.dono, a.id, hoje)).contas_a_pagar).toBe(123);
    expect(numeros(await resumo(a.dono, a.id, somarMeses(hoje, 1))).contas_a_pagar).toBe(7000);
    expect(numeros(await resumo(a.dono, a.id, somarDias(primeiro, -1))).contas_a_pagar).toBe(20);
  });

  const fila = (e: Empresa, fora: string[] = []) =>
    f.como(e.atendente, async (c) => ({
      linhas: (await c.query("select * from public.financeiro_falta_lancar($1,$2)", [e.id, fora])).rows,
      total: (await c.query("select public.financeiro_falta_lancar_total($1,$2) n", [e.id, fora])).rows[0].n as number,
    }));

  it("the queue: only past confirmed ones; rescheduled, canceled, held and future never enter", async () => {
    const servico = Number((await um<{ id: string }>(pool, "insert into public.agenda_servicos (client_id, nome, duracao_min) values ($1,'Corte',30) returning id", [a.id])).id);
    // The price is the CURRENT one of the appointment's service (servico_id, else the same name).
    await pool.query("update public.agenda_servicos set preco = 4500 where id = $1", [servico]);
    const passado = await f.horario(a, 2, { servico });
    await f.horario(a, 4, { status: "cancelado" });
    await f.horario(a, 6, { status: "segurado" });
    await f.horario(a, -3);
    // Rescheduled: the old one is canceled, the new one points to it.
    const antigo = await f.horario(a, 9, { status: "cancelado" });
    const novo = await f.horario(a, 8);
    await pool.query("update public.agendamentos set remarcado_de = $1 where id = $2", [antigo, novo]);
    await f.horario(b, 2);
    let r = await fila(a);
    expect(r.linhas.map((l) => Number(l.id))).toEqual([passado, novo]);
    expect(r.total).toBe(2);
    expect(r.linhas[0]).toMatchObject({ preco: "4500", nomewpp: "Ana Souza" });
    expect((await fila(a, ["5500911110000"])).total).toBe(0);
    // Charged leaves; canceling the charge brings it back.
    const c = await f.criar(a, { ...unica(100), p_agendamento_id: passado });
    await f.escrever("financeiro_resolver_horario", a, { p_agendamento_id: novo, p_situacao: "faltou" });
    expect((await fila(a)).total).toBe(0);
    await f.escrever("financeiro_cancelar_cobranca", a, { p_cobranca_id: c.cobrancaId, p_motivo: "x" });
    r = await fila(a);
    expect(r.linhas.map((l) => Number(l.id))).toEqual([passado]);
  });

  it("payables pages are for the owner only", async () => {
    for (let i = 0; i < 3; i++) await f.escrever("financeiro_salvar_despesa", a, { p_descricao: `c${i}`, p_valor: 10 + i, p_vencimento: somarDias(hoje, i) });
    const ler = (u: string) => f.como(u, async (c) => (await c.query("select * from public.financeiro_despesas_pagina($1,'a_pagar')", [a.id])).rows);
    expect((await ler(a.dono)).map((l) => l.descricao)).toEqual(["c0", "c1", "c2"]);
    expect(await ler(a.atendente)).toHaveLength(0);
    expect(await ler(b.dono)).toHaveLength(0);
  });
});
