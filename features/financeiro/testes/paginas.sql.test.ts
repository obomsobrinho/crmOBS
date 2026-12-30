// Numbered pages of the Financeiro tables (page and total agree) and the appointments of a service
// (docs/plano-financeiro-tabelas.md, section 2).
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { novoPool, URL_DE_TESTE } from "../../nucleo/testes/banco";
import { um } from "../../nucleo/testes/fila";
import { somarDias } from "../../../lib/fuso";
import { ferramentas, FONE, type Empresa } from "./apoio";

const AVISOS = "5500922220000";

describe.skipIf(!URL_DE_TESTE)("Financeiro: numbered pages and the appointments of a service", () => {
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
    a = await f.empresa("pg-a");
    b = await f.empresa("pg-b");
  });

  const como = <T>(userId: string, sql: string, args: unknown[]) =>
    f.como(userId, async (c) => (await c.query(sql, args)).rows as T[]);
  const unica = (valor: number, vencimento = hoje) => ({ p_parcelas: [{ vencimento, valor }] });
  /** Hours from now: negative is past. */
  const marcar = async (e: Empresa, horas: number) => f.horario(e, -horas);
  const resolver = (e: Empresa, id: number, situacao: string | null, cobrancaId?: number) =>
    f.escrever("financeiro_resolver_horario", e, { p_agendamento_id: id, p_situacao: situacao, p_cobranca_id: cobrancaId });
  const respostas = async (e: Empresa) =>
    (await pool.query("select agendamento_id::int id, situacao from public.financeiro_horarios where client_id = $1 order by 1", [e.id])).rows;
  const mover = (id: number, intervalo: string) =>
    pool.query("update public.agendamentos set inicio = inicio + $2::interval, fim = fim + $2::interval where id = $1", [id, intervalo]);
  const previstos = async (e: Empresa) => ({
    ids: (await como<{ id: string }>(e.atendente, "select id from public.financeiro_previstos($1)", [e.id])).map((x) => Number(x.id)),
    quantidade: (await como<{ quantidade: number }>(e.atendente, "select quantidade from public.financeiro_previstos_total($1)", [e.id]))[0].quantidade,
  });
  const atendimentos = async (e: Empresa, cobrancaId: number) =>
    (await como<{ atendimentos: { id: number; proprio: boolean; status: string }[] }>(
      e.atendente, "select atendimentos from public.financeiro_cobrancas_do_contato($1, p_id => $2)", [e.id, cobrancaId],
    ))[0].atendimentos.map((x) => [x.id, x.proprio, x.status]);

  it("a future appointment may be 'Já incluso', never 'Faltou'", async () => {
    const c = await f.criar(a, unica(1000));
    const futuro = await marcar(a, 48);
    await expect(resolver(a, futuro, "faltou")).rejects.toThrow("horario_nao_cobravel");
    await resolver(a, futuro, "incluso", c.cobrancaId);
    expect(await respostas(a)).toEqual([{ id: futuro, situacao: "incluso" }]);
    const cancelado = await f.horario(a, -50, { status: "cancelado" });
    await expect(resolver(a, cancelado, "incluso", c.cobrancaId)).rejects.toThrow("horario_nao_cobravel");
  });

  it("moving keeps 'Já incluso' and drops 'Faltou'", async () => {
    const c = await f.criar(a, unica(1000));
    const incluso = await marcar(a, -5);
    const faltou = await marcar(a, -9);
    await resolver(a, incluso, "incluso", c.cobrancaId);
    await resolver(a, faltou, "faltou");
    await mover(incluso, "3 days");
    await mover(faltou, "3 days");
    expect(await respostas(a)).toEqual([{ id: incluso, situacao: "incluso" }]);
  });

  it("'Previstos' leaves the included ones out, list and total, and takes them back with the charge canceled", async () => {
    const c = await f.criar(a, unica(1000));
    const x = await marcar(a, 24);
    const y = await marcar(a, 48);
    expect(await previstos(a)).toEqual({ ids: [x, y], quantidade: 2 });
    await resolver(a, x, "incluso", c.cobrancaId);
    expect(await previstos(a)).toEqual({ ids: [y], quantidade: 1 });
    await f.escrever("financeiro_cancelar_cobranca", a, { p_cobranca_id: c.cobrancaId, p_motivo: "x" });
    expect(await previstos(a)).toEqual({ ids: [x, y], quantidade: 2 });
  });

  it("the appointments of a charge: its own and the included ones, soonest first, never a held one", async () => {
    const proprio = await marcar(a, -48);
    const c = await f.criar(a, { ...unica(1000), p_agendamento_id: proprio });
    const depois = await marcar(a, 48);
    const antes = await marcar(a, -72);
    await resolver(a, depois, "incluso", c.cobrancaId);
    await resolver(a, antes, "incluso", c.cobrancaId);
    await f.horario(a, -96, { status: "segurado" });
    expect(await atendimentos(a, c.cobrancaId)).toEqual([
      [antes, false, "confirmado"], [proprio, true, "confirmado"], [depois, false, "confirmado"],
    ]);
    await pool.query("update public.agendamentos set status = 'cancelado', cancelado_em = now() where id = $1", [depois]);
    expect((await atendimentos(a, c.cobrancaId)).map((x) => x[2])).toEqual(["confirmado", "confirmado", "cancelado"]);
    // A canceled charge keeps only the appointment it was made from.
    await f.escrever("financeiro_cancelar_cobranca", a, { p_cobranca_id: c.cobrancaId, p_motivo: "x" });
    expect(await atendimentos(a, c.cobrancaId)).toEqual([[proprio, true, "confirmado"]]);
    const linha = await como<{ id: string; resposta: string | null; incluso_descricao: string | null }>(
      a.atendente, "select id, resposta, incluso_descricao from public.financeiro_linha_do_tempo($1,$2) where tipo = 'horario'", [a.id, FONE]);
    expect(linha.every((l) => l.resposta === null && l.incluso_descricao === null)).toBe(true);
  });

  it("'Corrigir' carries a future included appointment to the new charge", async () => {
    const c = await f.criar(a, unica(1000));
    const futuro = await marcar(a, 48);
    await resolver(a, futuro, "incluso", c.cobrancaId);
    const nova = await f.escrever<{ cobrancaId: number }>("financeiro_corrigir_cobranca", a, {
      p_cobranca_id: c.cobrancaId, p_itens: [{ nome: "Pacote certo", valor: 900 }], p_parcelas: [{ vencimento: hoje, valor: 900 }],
    });
    expect(await atendimentos(a, nova.cobrancaId)).toEqual([[futuro, false, "confirmado"]]);
    expect(await atendimentos(a, c.cobrancaId)).toEqual([]);
    const [l] = await como<{ incluso_cobranca_id: string; incluso_descricao: string }>(
      a.atendente, "select incluso_cobranca_id, incluso_descricao from public.financeiro_linha_do_tempo($1,$2) where tipo = 'horario'", [a.id, FONE]);
    expect([Number(l.incluso_cobranca_id), l.incluso_descricao]).toEqual([nova.cobrancaId, "Pacote certo"]);
  });

  interface Tabela {
    sql: string;
    args: unknown[];
    total: string;
    totalArgs: unknown[];
  }

  /** Walks a table 3 rows at a time: the pages add up to the total, without a repeat, and past the end is empty. */
  async function conferir(userId: string, nome: string, t: Tabela) {
    const [{ n }] = await como<{ n: number }>(userId, t.total, t.totalArgs);
    const ids: number[] = [];
    for (let pular = 0; pular < n; pular += 3) {
      const linhas = await como<{ id: string }>(userId, t.sql, [...t.args, pular, 3]);
      expect(linhas, `${nome} from ${pular}`).toHaveLength(Math.min(3, n - pular));
      ids.push(...linhas.map((l) => Number(l.id)));
    }
    expect(new Set(ids).size, nome).toBe(n);
    for (const alem of [n, n + 3, 10000, 99999]) {
      expect(await como(userId, t.sql, [...t.args, alem, 3]), `${nome} past the end`).toEqual([]);
    }
    return n;
  }

  function tabelas(e: Empresa, busca: string | null, fora: string[]): Record<string, Tabela> {
    const de = somarDias(hoje, -5);
    const ate = somarDias(hoje, 5);
    const total = (lista: string, p: [string, string] | null = null) => ({
      total: "select public.financeiro_total($1,$2,$3,$4,$5,$6) n",
      totalArgs: [e.id, lista, busca, fora, p?.[0] ?? null, p?.[1] ?? null],
    });
    const parcelas = (filtro: string, p: [string, string] | null = null): Tabela => ({
      sql: "select id from public.financeiro_parcelas_pagina($1,$2,$3,$4, p_de => $5, p_ate => $6, p_pular => $7, p_limite => $8)",
      args: [e.id, filtro, busca, fora, p?.[0] ?? null, p?.[1] ?? null],
      ...total(filtro, p),
    });
    const despesas = (situacao: string, lista: string, p: [string, string] | null = null): Tabela => ({
      sql: "select id from public.financeiro_despesas_pagina($1,$2, p_de => $3, p_ate => $4, p_pular => $5, p_limite => $6)",
      args: [e.id, situacao, p?.[0] ?? null, p?.[1] ?? null],
      ...total(lista, p),
    });
    return {
      atrasadas: parcelas("atrasadas"),
      aberto: parcelas("aberto"),
      no_periodo: parcelas("no_periodo", [de, ate]),
      periodo_passado: parcelas("no_periodo", [somarDias(hoje, -7), somarDias(hoje, -2)]),
      recebidos: {
        sql: "select id from public.financeiro_recebidos_pagina($1,$2,$3,$4,$5, p_pular => $6, p_limite => $7)",
        args: [e.id, de, ate, busca, fora],
        ...total("recebidos", [de, ate]),
      },
      a_pagar: despesas("a_pagar", "a_pagar"),
      contas_no_periodo: despesas("no_periodo", "contas_no_periodo", [de, ate]),
      pagas: despesas("pagas", "pagas", [de, ate]),
      pagas_sempre: despesas("pagas", "pagas"),
      servicos: {
        sql: "select id from public.financeiro_servicos_pagina($1,$2, p_pular => $3, p_limite => $4)",
        args: [e.id, busca],
        ...total("servicos"),
      },
      falta_lancar: {
        sql: "select id from public.financeiro_falta_lancar($1,$2, p_busca => $3, p_pular => $4, p_limite => $5)",
        args: [e.id, fora, busca],
        total: "select public.financeiro_falta_lancar_total($1,$2,$3,null) n",
        totalArgs: [e.id, fora, busca],
      },
      previstos: {
        sql: "select id from public.financeiro_previstos($1,$2, p_busca => $3, p_pular => $4, p_limite => $5)",
        args: [e.id, fora, busca],
        total: "select quantidade n from public.financeiro_previstos_total($1,$2,$3)",
        totalArgs: [e.id, fora, busca],
      },
    };
  }

  async function semear(e: Empresa) {
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Time')", [e.id, AVISOS + "@s.whatsapp.net"]);
    for (let i = -8; i <= 8; i++) await f.criar(e, unica(100 + i + 8, somarDias(hoje, i)));
    const avisos = await f.criar(e, { ...unica(500, somarDias(hoje, -1)), p_phone: AVISOS + "@s.whatsapp.net", p_contato_nome: "Time" });
    await f.receber(e, avisos.cobrancaId, 1);
    const c = await f.criar(e, { ...unica(9000, hoje), p_referencia: "Ação 1" });
    for (let i = 0; i < 7; i++) await f.receber(e, c.cobrancaId, 10, { p_pago_em: somarDias(hoje, -i) });
    // Two bills per date: one stays open, the other is paid on one of the last five days.
    const conta = (descricao: string, dia: number) =>
      f.escrever<{ despesaId: number }>("financeiro_salvar_despesa", e, { p_descricao: descricao, p_valor: 10, p_vencimento: somarDias(hoje, dia) });
    for (let i = -8; i <= 8; i += 2) {
      await conta("aberta " + i, i);
      const paga = await conta("paga " + i, i);
      await f.escrever("financeiro_pagar_despesa", e, { p_id: paga.despesaId, p_pago_em: somarDias(hoje, -Math.abs(i) / 2) });
    }
    for (let i = 1; i <= 5; i++) {
      await pool.query("insert into public.agenda_servicos (client_id, nome, duracao_min) values ($1,$2,30)", [e.id, "Extra " + i]);
    }
    for (let i = 1; i <= 7; i++) await marcar(e, -i * 3);
    for (let i = 1; i <= 7; i++) await marcar(e, i * 24);
    await resolver(e, await marcar(e, -40), "faltou");
    await resolver(e, await marcar(e, 200), "incluso", c.cobrancaId);
    await resolver(e, await marcar(e, -50), "incluso", c.cobrancaId);
  }

  it("page and total agree for every table and filter, with search, notices number and pages past the end", async () => {
    await semear(a);
    await semear(b);
    const curtas: string[] = [];
    for (const [busca, fora] of [[null, []], [null, [AVISOS]], ["acao", []], ["ana souza", [AVISOS]], ["nada disso", []]] as const) {
      for (const [nome, t] of Object.entries(tabelas(a, busca, [...fora]))) {
        const n = await conferir(a.dono, `${nome} ${busca} ${fora.length}`, t);
        if (busca === null && n <= 3) curtas.push(nome);
      }
    }
    // Without a search every table had more than one page to walk.
    expect(curtas).toEqual([]);
    expect((await um<{ n: number }>(pool, "select public.financeiro_falta_lancar_total($1) n", [a.id])).n).toBeLessThanOrEqual(100);
  });

  it("the totals are of one company only, and the payables of the owner only", async () => {
    await semear(a);
    for (const [nome, t] of Object.entries(tabelas(a, null, []))) {
      expect((await como<{ n: number }>(b.dono, t.total, t.totalArgs))[0].n, nome).toBe(0);
      expect(await como(b.dono, t.sql, [...t.args, 0, 10]), nome).toEqual([]);
    }
    // The reads that carry the appointments of a service show another company nothing either.
    for (const sql of [
      "select * from public.financeiro_cobrancas_do_contato($1,$2)",
      "select * from public.financeiro_linha_do_tempo($1,$2)",
    ]) {
      expect((await como(a.dono, sql, [a.id, FONE])).length, sql).toBeGreaterThan(0);
      expect(await como(b.dono, sql, [a.id, FONE]), sql).toEqual([]);
    }
    const contas = tabelas(a, null, []).a_pagar;
    expect((await como<{ n: number }>(a.atendente, contas.total, contas.totalArgs))[0].n).toBe(0);
    await expect(
      f.como(a.dono, async (c) => {
        await c.query("set local role anon");
        await c.query("select public.financeiro_total($1,'aberto')", [a.id]);
      }),
    ).rejects.toThrow(/permission denied|permissão negada/);
  });
});
