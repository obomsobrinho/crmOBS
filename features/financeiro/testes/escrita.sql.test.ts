// Every Financeiro write function over the real SQL (docs/plano-financeiro.md, sections 4 and 5).
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { novoPool, URL_DE_TESTE } from "../../nucleo/testes/banco";
import { um } from "../../nucleo/testes/fila";
import {
  distribuirDesconto,
  distribuirPagamento,
  planoDeParcelas,
  somarMeses,
  valorDoExito,
  type ParcelaAberta,
} from "../../../lib/financeiro";
import { somarDias } from "../../../lib/fuso";
import { listaDeTabelasDoContato, TABELAS_MANTIDAS_DO_CONTATO } from "../../../lib/apagar-contato";
import { ferramentas, type Empresa } from "./apoio";

describe.skipIf(!URL_DE_TESTE)("Financeiro: writes", () => {
  let pool: pg.Pool;
  let f: ReturnType<typeof ferramentas>;
  let e: Empresa;
  let hoje: string;

  beforeAll(async () => {
    pool = novoPool();
    f = ferramentas(pool);
    hoje = await f.hoje();
  });
  afterAll(() => pool.end());
  beforeEach(async () => {
    e = await f.empresa("fin");
  });

  const linhas = (total: number[], de = hoje) =>
    total.map((valor, i) => ({ vencimento: somarMeses(de, i), valor }));
  const abertas = async (id: number) => (await f.parcelas(id)).map((p) => ({ ...p, tipo: p.tipo as ParcelaAberta["tipo"] }));
  const cabecalho = (id: number) =>
    um<{ descricao: string; valor_bruto: string; desconto: string }>(
      pool, "select descricao, valor_bruto, desconto from public.financeiro_cobrancas where id = $1", [id]);
  const eventos = async (acao: string) =>
    Number((await um<{ n: string }>(pool, "select count(*) n from public.financeiro_eventos where client_id = $1 and acao = $2", [e.id, acao])).n);
  const cobrancas = async () =>
    Number((await um<{ n: string }>(pool, "select count(*) n from public.financeiro_cobrancas where client_id = $1", [e.id])).n);

  it("R$ 1.200 with 300 down is four charges, 1 de 4 to 4 de 4; receive 300 then 100", async () => {
    const plano = planoDeParcelas({ total: 120000, entrada: 30000, vencimentoDaEntrada: hoje, vezes: 4, primeiroVencimento: somarMeses(hoje, 1) })!;
    const c = await f.criar(e, { p_parcelas: plano, p_referencia: "proc 1" });
    await f.receber(e, c.cobrancaId, 30000);
    await f.receber(e, c.cobrancaId, 10000);
    const ps = await f.parcelas(c.cobrancaId);
    expect(ps.map((p) => [p.numero, p.tipo, p.valor])).toEqual([1, 2, 3, 4].map((n) => [n, "parte", 30000]));
    expect(ps.map((p) => p.saldo)).toEqual([0, 20000, 30000, 30000]);
    expect(ps[0]).toMatchObject({ pago: 30000, busca: "Ana Souza proc 1" });
    const linhas = (await pool.query("select ordem, ordem_total, total::int from public.financeiro_parcelas_pagina($1,'a_vencer') order by ordem", [e.id])).rows;
    expect(linhas).toEqual([2, 3, 4].map((ordem) => ({ ordem, ordem_total: 4, total: 120000 })));
    expect(await f.invariante(e.id)).toBe(true);
    expect(await eventos("receber")).toBe(2);
    const det = await um<{ t: string }>(pool, "select string_agg(detalhe::text, ' ') t from public.financeiro_eventos where client_id = $1", [e.id]);
    for (const segredo of ["Ana", "Serviço", "proc 1", "5500911110000"]) expect(det.t).not.toContain(segredo);
  });

  it("Pagou agora: charge and payment in one transaction, once per key, or neither", async () => {
    const chave = randomUUID();
    const pedido = { p_chave: chave, p_parcelas: linhas([30000]), p_pagamento: { valor: 30000, forma: "cartao_credito", vezes: 3, pagoEm: null } };
    const c = await f.criar(e, pedido);
    expect(await f.criar(e, pedido)).toEqual(c);
    expect((await f.parcelas(c.cobrancaId)).map((p) => [p.pago, p.saldo])).toEqual([[30000, 0]]);
    expect([await cobrancas(), await eventos("criar_cobranca"), await eventos("receber")]).toEqual([1, 1, 1]);
    const g = await um<{ forma: string; vezes: number; pago_em: string }>(pool, "select forma, vezes, pago_em::text from public.financeiro_pagamentos where client_id = $1", [e.id]);
    expect(g).toEqual({ forma: "cartao_credito", vezes: 3, pago_em: hoje });
    // The same key with another payment is another request.
    await expect(f.criar(e, { ...pedido, p_pagamento: { valor: 100, forma: "pix" } })).rejects.toThrow("chave_reusada");
    await expect(f.criar(e, { ...pedido, p_pagamento: null })).rejects.toThrow("chave_reusada");

    // A down payment pays the first installment sent; a smaller value leaves the rest open.
    const entrada = await f.criar(e, { p_parcelas: linhas([5000, 20000]), p_pagamento: { valor: 5000, forma: "pix" } });
    expect((await f.parcelas(entrada.cobrancaId)).map((p) => p.saldo)).toEqual([0, 20000]);
    const parte = await f.criar(e, { p_parcelas: linhas([10000]), p_pagamento: { valor: 4000, forma: "pix", pagoEm: somarDias(hoje, -1) } });
    expect((await f.parcelas(parte.cobrancaId)).map((p) => [p.pago, p.saldo])).toEqual([[4000, 6000]]);

    // A refused payment leaves no charge behind.
    const antes = await cobrancas();
    const tentar = (pagamento: object, partes = [1000]) => f.criar(e, { p_parcelas: linhas(partes), p_pagamento: pagamento });
    await expect(tentar({ valor: 1001, forma: "pix" })).rejects.toThrow("valor_acima");
    await expect(tentar({ valor: 1000, forma: "pix", pagoEm: somarDias(hoje, 1) })).rejects.toThrow("data_futura");
    await expect(f.criar(e, { p_itens: [{ nome: "Retorno", valor: 0 }], p_parcelas: [], p_pagamento: { valor: 1, forma: "pix" } })).rejects.toThrow("sem_saldo");
    expect(await cobrancas()).toBe(antes);
    expect(await f.invariante(e.id)).toBe(true);
  });

  it("two sends of the same paid charge at the same time record one payment", async () => {
    const pedido = { p_chave: randomUUID(), p_parcelas: linhas([700]), p_pagamento: { valor: 700, forma: "pix" } };
    const [x, y] = await Promise.all([f.criar(e, pedido), f.criar(e, pedido)]);
    expect(x).toEqual(y);
    expect([await cobrancas(), await eventos("receber")]).toEqual([1, 1]);
  });

  it("refuses a sum different from the total, a down payment above it, no items and a zero installment", async () => {
    const um1000 = [{ nome: "Serviço", valor: 1000 }];
    await expect(f.criar(e, { p_itens: um1000, p_parcelas: linhas([900]) })).rejects.toThrow("soma_diferente");
    // A down payment equal to or above the total can only come with a zero or with a sum that does not close.
    await expect(f.criar(e, { p_itens: um1000, p_parcelas: linhas([1000, 0]) })).rejects.toThrow("parcela_zero");
    await expect(f.criar(e, { p_itens: um1000, p_parcelas: linhas([1500, 500]) })).rejects.toThrow("soma_diferente");
    await expect(f.criar(e, { p_itens: um1000, p_parcelas: linhas([1500, -500]) })).rejects.toThrow("parcela_zero");
    await expect(f.criar(e, { p_itens: um1000, p_desconto: 1001 })).rejects.toThrow("desconto_acima");
    await expect(f.criar(e, { p_itens: [] })).rejects.toThrow("item_invalido");
    await expect(f.criar(e, { p_itens: [{ nome: "  ", valor: 1 }] })).rejects.toThrow("item_invalido");
    await expect(f.criar(e, { p_itens: Array.from({ length: 21 }, () => ({ nome: "x", valor: 0 })) })).rejects.toThrow("item_invalido");
    await expect(f.criar(e, { p_itens: [{ nome: "x", valor: -1 }] })).rejects.toThrow("valor_invalido");
    expect(await cobrancas()).toBe(0);
  });

  it("two services in one charge: description from the names, gross value and whole discount", async () => {
    const c = await f.criar(e, {
      p_itens: [{ nome: "Limpeza", valor: 15000 }, { nome: "Clareamento", valor: 45000 }],
      p_desconto: 5000,
      p_desconto_motivo: "cortesia",
      p_parcelas: linhas([55000]),
    });
    expect(await cabecalho(c.cobrancaId)).toEqual({ descricao: "Limpeza, Clareamento", valor_bruto: "60000", desconto: "5000" });
    const itens = (await pool.query("select nome, valor::int from public.financeiro_itens where cobranca_id = $1 order by ordem", [c.cobrancaId])).rows;
    expect(itens).toEqual([{ nome: "Limpeza", valor: 15000 }, { nome: "Clareamento", valor: 45000 }]);
  });

  it("an unknown service is saved and found again, with accents and other case; a saved price is never changed", async () => {
    await f.criar(e, { p_itens: [{ nome: "Avaliação Ortodôntica", valor: 20000 }], p_parcelas: linhas([20000]) });
    await f.criar(e, { p_itens: [{ nome: "AVALIACAO ortodontica", valor: 99900 }, { nome: "Retorno", valor: 0 }, { nome: "retorno", valor: 10 }], p_parcelas: linhas([99910]) });
    await pool.query("insert into public.agenda_servicos (client_id, nome, duracao_min) values ($1,'Raio X',15)", [e.id]);
    const buscar = async (q: string) =>
      (await pool.query("select nome, preco::int from public.financeiro_servicos_busca($1,$2)", [e.id, q])).rows;
    expect(await buscar("avaliacao")).toEqual([{ nome: "Avaliação Ortodôntica", preco: 20000 }]);
    expect(await buscar("ORTODÔN")).toEqual([{ nome: "Avaliação Ortodôntica", preco: 20000 }]);
    expect((await buscar("")).map((s) => s.nome)).toEqual(["Avaliação Ortodôntica", "Raio X", "Retorno"]);
    for (let i = 0; i < 12; i++) await f.criar(e, { p_itens: [{ nome: `Serviço ${String(i).padStart(2, "0")}`, valor: 1 }], p_parcelas: linhas([1]) });
    expect(await buscar("serv")).toHaveLength(10);
  });

  it("the owner renames, prices and removes a saved service; a repeated name is refused", async () => {
    await f.criar(e, { p_itens: [{ nome: "Corte", valor: 3000 }, { nome: "Barba", valor: 2000 }], p_parcelas: linhas([5000]) });
    const id = async (nome: string) =>
      Number((await um<{ id: string }>(pool, "select id from public.agenda_servicos where client_id = $1 and nome = $2", [e.id, nome])).id);
    const corte = await id("Corte");
    const chave = randomUUID();
    const salvar = (args: Record<string, unknown>) => f.escrever("financeiro_salvar_servico", e, { p_id: corte, p_nome: "Corte longo", p_preco: 3500, ...args });
    await salvar({ p_chave: chave });
    expect(await salvar({ p_chave: chave })).toEqual({ servicoId: corte });
    await expect(salvar({ p_chave: chave, p_preco: 1 })).rejects.toThrow("chave_reusada");
    await expect(salvar({ p_nome: "BARBA" })).rejects.toThrow("servico_repetido");
    const outra = await f.empresa("outra-serv");
    await expect(f.escrever("financeiro_salvar_servico", outra, { p_id: corte, p_nome: "x", p_preco: null })).rejects.toThrow("nao_encontrado");
    await f.escrever("financeiro_remover_servico", e, { p_id: corte });
    await expect(salvar({})).rejects.toThrow("nao_encontrado");
    expect((await pool.query("select nome from public.financeiro_servicos_pagina($1)", [e.id])).rows).toEqual([{ nome: "Barba" }]);
    // The old items keep their own name and value.
    expect((await um<{ n: string }>(pool, "select count(*) n from public.financeiro_itens where client_id = $1 and nome = 'Corte'", [e.id])).n).toBe("1");
  });

  it("a discount on the whole comes off the last parts, in cents, and never reaches what was paid", async () => {
    const c = await f.criar(e, { p_parcelas: linhas([3334, 3333, 3333]) });
    await f.receber(e, c.cobrancaId, 1000);
    const descontar = (valor: number) => f.escrever("financeiro_descontar", e, { p_cobranca_id: c.cobrancaId, p_valor: valor, p_motivo: "acordo" });
    const previsto = distribuirDesconto(await abertas(c.cobrancaId), 3500);
    expect(previsto.partes.map((p) => [p.parcela.numero, p.valor])).toEqual([[3, 3333], [2, 167]]);
    await descontar(3500);
    expect((await f.parcelas(c.cobrancaId)).map((p) => [p.desconto, p.saldo])).toEqual([[0, 2334], [167, 3166], [3333, 0]]);
    expect((await cabecalho(c.cobrancaId)).desconto).toBe("3500");
    await expect(descontar(5501)).rejects.toThrow("desconto_acima");
    await descontar(5500);
    expect((await f.parcelas(c.cobrancaId)).map((p) => p.saldo)).toEqual([0, 0, 0]);
    await expect(descontar(1)).rejects.toThrow("sem_saldo");
    expect((await f.parcelas(c.cobrancaId))[0]).toMatchObject({ pago: 1000, desconto: 2334 });
  });

  it("a card in 3x is ONE payment with its times; times only on credit", async () => {
    const c = await f.criar(e, { p_parcelas: linhas([15000, 15000]) });
    await expect(f.receber(e, c.cobrancaId, 100, { p_vezes: 3 })).rejects.toThrow("vezes_invalidas");
    await expect(f.receber(e, c.cobrancaId, 100, { p_forma: "cartao_credito", p_vezes: 25 })).rejects.toThrow("vezes_invalidas");
    const chave = randomUUID();
    const args = { p_chave: chave, p_forma: "cartao_credito", p_vezes: 3 };
    const r = await f.receber(e, c.cobrancaId, 30000, args);
    expect(await f.receber(e, c.cobrancaId, 30000, args)).toEqual(r);
    await expect(f.receber(e, c.cobrancaId, 30000, { ...args, p_vezes: 2 })).rejects.toThrow("chave_reusada");
    const lista = (await pool.query("select valor::int, forma, vezes::int, pago_em::text from public.financeiro_pagamentos_do_contato($1,$2)", [e.id, e.fone])).rows;
    expect(lista).toEqual([{ valor: 30000, forma: "cartao_credito", vezes: 3, pago_em: hoje }]);
  });

  it("spills by due date like the preview and refuses the excess", async () => {
    const c = await f.criar(e, {
      p_parcelas: [{ vencimento: somarDias(hoje, 10), valor: 3000 }, { vencimento: somarDias(hoje, -10), valor: 3000 }],
    });
    const previsto = distribuirPagamento(await abertas(c.cobrancaId), 4000)!;
    expect(previsto.cabe).toBe(6000);
    await expect(f.receber(e, c.cobrancaId, 6001)).rejects.toThrow("valor_acima");
    const r = await f.receber(e, c.cobrancaId, 4000);
    expect(r.partes.map((p) => [p.parcelaId, p.valor])).toEqual(previsto.partes.map((p) => [p.parcela.id, p.valor]));
    expect(r.partes.map((p) => p.numero)).toEqual([2, 1]);
    expect(await f.invariante(e.id)).toBe(true);
  });

  it("refuses a future date, an unknown method, a paid installment and another company's charge", async () => {
    const c = await f.criar(e, { p_parcelas: linhas([100]) });
    await expect(f.receber(e, c.cobrancaId, 100, { p_pago_em: somarDias(hoje, 1) })).rejects.toThrow("data_futura");
    await expect(f.receber(e, c.cobrancaId, 100, { p_forma: "cheque" })).rejects.toThrow("forma_invalida");
    await f.receber(e, c.cobrancaId, 100);
    await expect(f.receber(e, c.cobrancaId, 1, { p_parcela_id: c.parcelaIds[0] })).rejects.toThrow("parcela_sem_saldo");
    await expect(f.receber(e, c.cobrancaId, 1)).rejects.toThrow("sem_saldo");
    const outra = await f.empresa("outra");
    await expect(f.receber(outra, c.cobrancaId, 1)).rejects.toThrow("nao_encontrado");
    await expect(f.escrever("financeiro_cancelar_cobranca", outra, { p_cobranca_id: c.cobrancaId, p_motivo: "x" })).rejects.toThrow("nao_encontrado");
  });

  it("undo after a discount and after a renegotiation gives the balance back", async () => {
    const c = await f.criar(e, { p_parcelas: linhas([10000, 10000]) });
    const r = await f.receber(e, c.cobrancaId, 4000);
    await f.escrever("financeiro_descontar", e, { p_cobranca_id: c.cobrancaId, p_valor: 16000, p_motivo: "acordo" });
    expect((await f.parcelas(c.cobrancaId))[0]).toMatchObject({ saldo: 0, desconto: 6000 });
    await f.escrever("financeiro_estornar", e, { p_cobranca_id: c.cobrancaId, p_recebimento_id: r.recebimentoId, p_motivo: "errado" });
    expect((await f.parcelas(c.cobrancaId))[0]).toMatchObject({ saldo: 4000, pago: 0 });
    // The discount stays on the second one; only the first owes.
    await expect(f.escrever("financeiro_estornar", e, { p_cobranca_id: c.cobrancaId, p_recebimento_id: r.recebimentoId, p_motivo: "de novo" })).rejects.toThrow("ja_estornado");

    const r2 = await f.receber(e, c.cobrancaId, 1000);
    await expect(f.escrever("financeiro_renegociar", e, { p_cobranca_id: c.cobrancaId, p_parcelas: [{ vencimento: hoje, valor: 2000 }] })).rejects.toThrow("soma_diferente");
    await f.escrever("financeiro_renegociar", e, { p_cobranca_id: c.cobrancaId, p_parcelas: [{ vencimento: somarDias(hoje, 30), valor: 3000 }] });
    let ps = await f.parcelas(c.cobrancaId);
    expect(ps.map((p) => p.saldo)).toEqual([0, 0, 3000]);
    expect(ps[0]).toMatchObject({ renegociado: 3000 });
    await f.escrever("financeiro_estornar", e, { p_cobranca_id: c.cobrancaId, p_recebimento_id: r2.recebimentoId, p_motivo: "errado" });
    ps = await f.parcelas(c.cobrancaId);
    expect(ps[0]).toMatchObject({ saldo: 1000, renegociado: 3000 });
    expect(await f.invariante(e.id)).toBe(true);
    await expect(f.escrever("financeiro_descontar", e, { p_cobranca_id: c.cobrancaId, p_valor: 4001, p_motivo: "x" })).rejects.toThrow("desconto_acima");
  });

  it("cancel is refused with a valid payment and, after undoing it, cancels every installment", async () => {
    const c = await f.criar(e, { p_parcelas: linhas([100, 100, 100]) });
    const r = await f.receber(e, c.cobrancaId, 100);
    const cancelar = () => f.escrever("financeiro_cancelar_cobranca", e, { p_cobranca_id: c.cobrancaId, p_motivo: "desistiu" });
    await expect(cancelar()).rejects.toThrow("tem_pagamento");
    await f.escrever("financeiro_estornar", e, { p_cobranca_id: c.cobrancaId, p_recebimento_id: r.recebimentoId, p_motivo: "x" });
    await cancelar();
    expect((await f.parcelas(c.cobrancaId)).every((p) => p.cancelada && p.saldo === 0)).toBe(true);
    await expect(f.receber(e, c.cobrancaId, 100)).rejects.toThrow("cobranca_cancelada");
  });

  it("success: half up, redefine only without payment, without success can still be defined", async () => {
    const c = await f.criar(e, { p_exito_percentual: 33.33 });
    const definir = (base: number | null) =>
      f.escrever<{ parcelaId: number | null; valor: number | null }>("financeiro_definir_exito", e, {
        p_cobranca_id: c.cobrancaId, p_base: base, p_vencimento: base === null ? null : hoje,
      });
    await definir(null);
    const situacao = async () => (await um<{ s: string }>(pool, "select exito_situacao s from public.financeiro_cobrancas where id = $1", [c.cobrancaId])).s;
    expect(await situacao()).toBe("sem_exito");
    expect((await definir(33333)).valor).toBe(valorDoExito(33333, 33.33));
    expect((await definir(100000)).valor).toBe(33330);
    expect((await f.parcelas(c.cobrancaId)).filter((p) => !p.cancelada).map((p) => p.valor)).toEqual([33330]);
    // A discount on a success installment leaves the charge when the success is defined again.
    const comDesconto = await f.criar(e, { p_exito_percentual: 10 });
    const exito = (base: number) => f.escrever("financeiro_definir_exito", e, { p_cobranca_id: comDesconto.cobrancaId, p_base: base, p_vencimento: hoje });
    await exito(1000);
    await f.escrever("financeiro_descontar", e, { p_cobranca_id: comDesconto.cobrancaId, p_valor: 30, p_motivo: "m" });
    await exito(2000);
    expect((await cabecalho(comDesconto.cobrancaId)).desconto).toBe("0");
    await f.receber(e, c.cobrancaId, 100);
    await expect(definir(5000)).rejects.toThrow("exito_com_pagamento");
    await expect(definir(null)).rejects.toThrow("exito_com_pagamento");
    const cinco = await f.criar(e, { p_exito_percentual: 10 });
    expect((await f.escrever<{ valor: number }>("financeiro_definir_exito", e, { p_cobranca_id: cinco.cobrancaId, p_base: 5, p_vencimento: hoje })).valor).toBe(1);
  });

  it("an appointment is charged once, leaves 'Faltou' behind, and only after it ends", async () => {
    const h = await f.horario(e, 2);
    await f.escrever("financeiro_resolver_horario", e, { p_agendamento_id: h, p_situacao: "faltou" });
    const c = await f.criar(e, { p_parcelas: linhas([100]), p_agendamento_id: h, p_phone: null });
    const marcas = async () => Number((await um<{ n: string }>(pool, "select count(*) n from public.financeiro_horarios where agendamento_id = $1", [h])).n);
    expect(await marcas()).toBe(0);
    await expect(f.criar(e, { p_parcelas: linhas([100]), p_agendamento_id: h })).rejects.toThrow("horario_ja_lancado");
    await expect(f.escrever("financeiro_resolver_horario", e, { p_agendamento_id: h, p_situacao: "faltou" })).rejects.toThrow("horario_ja_lancado");
    await f.escrever("financeiro_cancelar_cobranca", e, { p_cobranca_id: c.cobrancaId, p_motivo: "x" });
    await expect(f.escrever("financeiro_resolver_horario", e, { p_agendamento_id: h, p_situacao: "sem_cobranca" })).rejects.toThrow("situacao_invalida");
    await f.escrever("financeiro_resolver_horario", e, { p_agendamento_id: h, p_situacao: "faltou" });
    expect(await marcas()).toBe(1);
    await f.escrever("financeiro_resolver_horario", e, { p_agendamento_id: h, p_situacao: null });
    expect(await marcas()).toBe(0);
    await expect(f.criar(e, { p_parcelas: linhas([100]), p_agendamento_id: await f.horario(e, -5) })).rejects.toThrow("horario_nao_cobravel");
    await expect(f.criar(e, { p_parcelas: linhas([100]), p_agendamento_id: await f.horario(e, 8, { status: "cancelado" }) })).rejects.toThrow("horario_nao_cobravel");
  });

  it("payables: create, edit, pay, undo, cancel, with their refusals", async () => {
    const salvar = (args: Record<string, unknown>) =>
      f.escrever<{ despesaId: number }>("financeiro_salvar_despesa", e, { p_descricao: "Aluguel", p_valor: 20000, p_vencimento: hoje, ...args });
    const d = await salvar({});
    await salvar({ p_id: d.despesaId, p_valor: 25000 });
    const pagar = (args: Record<string, unknown> = {}) => f.escrever("financeiro_pagar_despesa", e, { p_id: d.despesaId, ...args });
    await expect(pagar({ p_pago_em: somarDias(hoje, 1) })).rejects.toThrow("data_futura");
    await pagar();
    await expect(pagar()).rejects.toThrow("despesa_paga");
    await expect(salvar({ p_id: d.despesaId })).rejects.toThrow("despesa_paga");
    await pagar({ p_desfazer: true });
    await expect(pagar({ p_desfazer: true })).rejects.toThrow("despesa_aberta");
    await f.escrever("financeiro_cancelar_despesa", e, { p_id: d.despesaId });
    await expect(pagar()).rejects.toThrow("despesa_cancelada");
  });

  it("receipt path: closed pattern, only this company, replacing returns the old file", async () => {
    const c = await f.criar(e, { p_parcelas: linhas([100]) });
    const r = await f.receber(e, c.cobrancaId, 100);
    const pag = r.partes[0].pagamentoId;
    const anexar = (path: string, chave = randomUUID()) =>
      f.escrever<{ anterior: string | null }>("financeiro_anexar_comprovante", e, { p_chave: chave, p_pagamento_id: pag, p_path: path });
    const a = `${e.id}/${randomUUID()}.pdf`;
    const chave = randomUUID();
    await expect(anexar(`${randomUUID()}/${randomUUID()}.pdf`)).rejects.toThrow("comprovante_invalido");
    expect((await anexar(a, chave)).anterior).toBeNull();
    expect((await anexar(a, chave)).anterior).toBeNull();
    const b = `${e.id}/${randomUUID()}.png`;
    await expect(anexar(b, chave)).rejects.toThrow("chave_reusada");
    // Replacing is refused unless the route says the author is the owner.
    await expect(anexar(b)).rejects.toThrow("comprovante_so_dono");
    const troca = await f.escrever<{ anterior: string | null }>("financeiro_anexar_comprovante", e, { p_pagamento_id: pag, p_path: b, p_pode_trocar: true });
    expect(troca.anterior).toBe(a);
  });

  it("the same key twice returns the first result and changes nothing; with another value it is refused", async () => {
    const chave = randomUUID();
    const args = { p_chave: chave, p_parcelas: linhas([10000]) };
    const c = await f.criar(e, args);
    expect(await f.criar(e, args)).toEqual(c);
    expect(await cobrancas()).toBe(1);
    await expect(f.criar(e, { p_chave: chave, p_parcelas: linhas([9999]) })).rejects.toThrow("chave_reusada");
    await expect(f.criar(e, { ...args, p_itens: [{ nome: "outro", valor: 10000 }] })).rejects.toThrow("chave_reusada");

    const rk = randomUUID();
    const r = await f.receber(e, c.cobrancaId, 4000, { p_chave: rk });
    expect(await f.receber(e, c.cobrancaId, 4000, { p_chave: rk })).toEqual(r);
    expect((await f.parcelas(c.cobrancaId))[0].pago).toBe(4000);
    await expect(f.receber(e, c.cobrancaId, 5000, { p_chave: rk })).rejects.toThrow("chave_reusada");

    for (const [fn, extra] of [
      ["financeiro_descontar", { p_cobranca_id: c.cobrancaId, p_valor: 100, p_motivo: "m" }],
      ["financeiro_estornar", { p_cobranca_id: c.cobrancaId, p_recebimento_id: rk, p_motivo: "m" }],
      ["financeiro_renegociar", { p_cobranca_id: c.cobrancaId, p_parcelas: [{ vencimento: hoje, valor: 9900 }] }],
    ] as const) {
      const k = randomUUID();
      const um1 = await f.escrever(fn, e, { p_chave: k, ...extra });
      const depois = await f.parcelas(c.cobrancaId);
      expect(await f.escrever(fn, e, { p_chave: k, ...extra })).toEqual(um1);
      expect(await f.parcelas(c.cobrancaId)).toEqual(depois);
    }
    await expect(f.escrever("financeiro_cancelar_cobranca", e, { p_chave: rk, p_cobranca_id: c.cobrancaId, p_motivo: "m" })).rejects.toThrow("chave_reusada");
  });

  it("works as service_role, the only role that writes (grants of every helper)", async () => {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("set local role service_role");
      const call = async (sql: string, args: unknown[]) => (await c.query(sql, args)).rows[0].r;
      const h = await f.horario(e, 3);
      const nova = await call(
        "select public.financeiro_criar_cobranca($1,$2,'d',$3,$4,'Ana',$5::jsonb,$6::jsonb,p_exito_percentual => 20) r",
        [e.id, e.dono, randomUUID(), e.fone, JSON.stringify([{ nome: "S", valor: 1000 }]), JSON.stringify(linhas([1000]))],
      );
      const id = nova.cobrancaId;
      const r = await call("select public.financeiro_receber($1,$2,'d',$3,$4,100,null,'pix') r", [e.id, e.dono, id, randomUUID()]);
      await call("select public.financeiro_anexar_comprovante($1,$2,'d',$3,$4,$5) r", [e.id, e.dono, randomUUID(), r.partes[0].pagamentoId, `${e.id}/${randomUUID()}.pdf`]);
      await call("select public.financeiro_estornar($1,$2,'d',$3,$4,$5,'m') r", [e.id, e.dono, id, randomUUID(), r.recebimentoId]);
      await call("select public.financeiro_descontar($1,$2,'d',$3,$4,1,'m') r", [e.id, e.dono, id, randomUUID()]);
      await call("select public.financeiro_definir_exito($1,$2,'d',$3,$4,100,$5) r", [e.id, e.dono, id, randomUUID(), hoje]);
      await call("select public.financeiro_renegociar($1,$2,'d',$3,$4,$5::jsonb) r", [e.id, e.dono, id, randomUUID(), JSON.stringify([{ vencimento: hoje, valor: 1019 }])]);
      await call("select public.financeiro_cancelar_cobranca($1,$2,'d',$3,$4,'m') r", [e.id, e.dono, id, randomUUID()]);
      await call("select public.financeiro_resolver_horario($1,$2,'d',$3,$4,'faltou') r", [e.id, e.dono, h, randomUUID()]);
      const d = await call("select public.financeiro_salvar_despesa($1,$2,'d',$3,'x',1,$4) r", [e.id, e.dono, randomUUID(), hoje]);
      await call("select public.financeiro_pagar_despesa($1,$2,'d',$3,$4) r", [e.id, e.dono, randomUUID(), d.despesaId]);
      await call("select public.financeiro_cancelar_despesa($1,$2,'d',$3,$4) r", [e.id, e.dono, randomUUID(), d.despesaId]);
      const s = (await c.query("select id from public.agenda_servicos where client_id = $1", [e.id])).rows[0].id;
      await call("select public.financeiro_salvar_servico($1,$2,'d',$3,$4,'T',5) r", [e.id, e.dono, randomUUID(), s]);
      await call("select public.financeiro_remover_servico($1,$2,'d',$3,$4) r", [e.id, e.dono, randomUUID(), s]);
      await call("select public.financeiro_salvar_formas($1,$2,'d',$3,'{pix}',3) r", [e.id, e.dono, randomUUID()]);
      await call("select public.financeiro_salvar_forma($1,$2,'d',$3,null,'Convênio') r", [e.id, e.dono, randomUUID()]);
      const apagado = await call("select public.apagar_contato_e_financeiro($1,$2,$3,$4) r", [e.id, e.fone, listaDeTabelasDoContato(), [...TABELAS_MANTIDAS_DO_CONTATO]]);
      expect(apagado.apagou).toBe(true);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  /** Two connections, the second one starting while the first transaction is still open. */
  async function doisCliques(sql: string, args: unknown[]) {
    const [a, b] = [await pool.connect(), await pool.connect()];
    try {
      await a.query("begin");
      await b.query("begin");
      const primeiro = (await a.query(sql, args)).rows[0].r;
      let terminou = false;
      const segundo = b.query(sql, args).then((x) => ((terminou = true), x.rows[0].r));
      await new Promise((ok) => setTimeout(ok, 250));
      expect(terminou).toBe(false); // it really is waiting on the first one
      await a.query("commit");
      const resultado = await segundo;
      await b.query("commit");
      return [primeiro, resultado];
    } finally {
      a.release();
      b.release();
    }
  }

  it("two simultaneous clicks with the same key create ONE charge", async () => {
    const [x, y] = await doisCliques(
      "select public.financeiro_criar_cobranca($1,$2,'dono',$3,$4,'Ana',$5::jsonb,$6::jsonb) r",
      [e.id, e.dono, randomUUID(), e.fone, JSON.stringify([{ nome: "Serviço", valor: 10000 }]), JSON.stringify(linhas([10000]))],
    );
    expect(y).toEqual(x);
    expect(await cobrancas()).toBe(1);
    expect(await eventos("criar_cobranca")).toBe(1);
  });

  it("two simultaneous clicks with the same key on one appointment create ONE charge", async () => {
    const h = await f.horario(e, 3);
    const [x, y] = await doisCliques(
      "select public.financeiro_criar_cobranca($1,$2,'dono',$3,$4,'Ana',$5::jsonb,$6::jsonb,p_agendamento_id => $7) r",
      [e.id, e.dono, randomUUID(), e.fone, JSON.stringify([{ nome: "Serviço", valor: 10000 }]), JSON.stringify(linhas([10000])), h],
    );
    expect(y).toEqual(x);
    expect(await cobrancas()).toBe(1);
  });

  it("two simultaneous clicks with the same key receive the money ONCE", async () => {
    const c = await f.criar(e, { p_parcelas: linhas([10000, 10000]) });
    const [x, y] = await doisCliques(
      "select public.financeiro_receber($1,$2,'dono',$3,$4,10000,null,'pix') r",
      [e.id, e.dono, c.cobrancaId, randomUUID()],
    );
    expect(y).toEqual(x);
    expect((await f.parcelas(c.cobrancaId)).map((p) => p.pago)).toEqual([10000, 0]);
    expect(await f.invariante(e.id)).toBe(true);
  });

  it("a split part that gets its balance back after an undo is counted again in n de N", async () => {
    const c = await f.criar(e, { p_parcelas: linhas([10000, 10000]) });
    const r = await f.receber(e, c.cobrancaId, 4000);
    await f.escrever("financeiro_renegociar", e, { p_cobranca_id: c.cobrancaId, p_parcelas: linhas([16000]) });
    await f.escrever("financeiro_estornar", e, { p_cobranca_id: c.cobrancaId, p_recebimento_id: r.recebimentoId, p_motivo: "erro" });
    const { rows } = await pool.query(
      "select numero, ordem, ordem_total, saldo::int from public.financeiro_parcelas_pagina($1,'a_vencer') order by numero",
      [e.id],
    );
    expect(rows).toEqual([
      { numero: 1, ordem: 1, ordem_total: 2, saldo: 4000 },
      { numero: 3, ordem: 2, ordem_total: 2, saldo: 16000 },
    ]);
  });
});
