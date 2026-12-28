// Every Financeiro write function over the real SQL (docs/plano-financeiro.md, sections 4 and 5).
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { novoPool, URL_DE_TESTE } from "../../nucleo/testes/banco";
import { um } from "../../nucleo/testes/fila";
import { distribuirPagamento, somarMeses, valorDoExito, type ParcelaAberta } from "../../../lib/financeiro";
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
    total.map((valor, i) => ({ tipo: i === 0 ? "entrada" : "parcela", vencimento: somarMeses(de, i), valor }));
  const eventos = async (acao: string) =>
    Number((await um<{ n: string }>(pool, "select count(*) n from public.financeiro_eventos where client_id = $1 and acao = $2", [e.id, acao])).n);
  const cobrancas = async () =>
    Number((await um<{ n: string }>(pool, "select count(*) n from public.financeiro_cobrancas where client_id = $1", [e.id])).n);

  it("R$ 1.200 as 300 + 3 x 300, receive 300 then 100: balance 800, first installment 200", async () => {
    const c = await f.criar(e, { p_parcelas: linhas([30000, 30000, 30000, 30000]), p_total: 120000, p_referencia: "proc 1" });
    await f.receber(e, c.cobrancaId, 30000);
    await f.receber(e, c.cobrancaId, 10000);
    const ps = await f.parcelas(c.cobrancaId);
    expect(ps.map((p) => p.saldo)).toEqual([0, 20000, 30000, 30000]);
    expect(ps[0]).toMatchObject({ quitada: true, pago: 30000, busca: "Ana Souza proc 1" });
    expect(ps[1]).toMatchObject({ quitada: false, pago: 10000 });
    expect(ps.reduce((s, p) => s + p.saldo, 0)).toBe(80000);
    expect(await f.invariante(e.id)).toBe(true);
    expect(await eventos("receber")).toBe(2);
    const det = await um<{ t: string }>(pool, "select string_agg(detalhe::text, ' ') t from public.financeiro_eventos where client_id = $1", [e.id]);
    for (const segredo of ["Ana", "Serviço", "proc 1", "5500911110000"]) expect(det.t).not.toContain(segredo);
  });

  it("refuses a sum different from the total, an empty charge and a zero installment", async () => {
    await expect(f.criar(e, { p_parcelas: linhas([100]), p_total: 200 })).rejects.toThrow("soma_diferente");
    await expect(f.criar(e, {})).rejects.toThrow("cobranca_vazia");
    await expect(f.criar(e, { p_parcelas: linhas([0]) })).rejects.toThrow("parcela_zero");
    expect(await cobrancas()).toBe(0);
  });

  it("monthly: 12 ahead with no end, clamped to the original day, finite when months are given", async () => {
    const c = await f.criar(e, { p_mensal: { valor: 5000, primeiroVencimento: "2030-01-31", meses: null } });
    const ps = await f.parcelas(c.cobrancaId);
    expect(ps).toHaveLength(12);
    expect(ps.slice(0, 4).map((p) => p.vencimento)).toEqual(["2030-01-31", "2030-02-28", "2030-03-31", "2030-04-30"]);
    const finita = await f.criar(e, { p_mensal: { valor: 5000, primeiroVencimento: hoje, meses: 3 } });
    expect(await f.parcelas(finita.cobrancaId)).toHaveLength(3);
    const cab = await um<{ mensal_sem_fim: boolean; mensal_dia: number }>(
      pool, "select mensal_sem_fim, mensal_dia from public.financeiro_cobrancas where id = $1", [c.cobrancaId]);
    expect(cab).toEqual({ mensal_sem_fim: true, mensal_dia: 31 });
  });

  it("the daily job keeps 12 ahead, clamped, and is idempotent", async () => {
    const c = await f.criar(e, { p_mensal: { valor: 5000, primeiroVencimento: "2030-01-31", meses: null } });
    await f.rpc("financeiro_gerar_mensais", { p_hoje: "2030-01-31" });
    expect(await f.parcelas(c.cobrancaId)).toHaveLength(12);
    await f.rpc("financeiro_gerar_mensais", { p_hoje: "2030-03-01" });
    await f.rpc("financeiro_gerar_mensais", { p_hoje: "2030-03-01" });
    const ps = await f.parcelas(c.cobrancaId);
    expect(ps.filter((p) => p.vencimento >= "2030-03-01")).toHaveLength(12);
    expect(ps.map((p) => p.numero)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    expect(ps.at(-1)!.vencimento).toBe("2031-02-28");
  });

  it("closing a monthly charge cancels only untouched monthly ones, and the job does not bring them back", async () => {
    const primeiro = somarMeses(hoje, 1);
    const c = await f.criar(e, {
      p_parcelas: [{ tipo: "entrada", vencimento: somarMeses(hoje, 4), valor: 1000 }, { tipo: "parcela", vencimento: somarMeses(hoje, 5), valor: 1000 }],
      p_mensal: { valor: 5000, primeiroVencimento: primeiro, meses: null },
      p_exito_percentual: 30,
    });
    await f.escrever("financeiro_definir_exito", e, { p_cobranca_id: c.cobrancaId, p_base: 100000, p_vencimento: somarMeses(hoje, 6) });
    const antes = await f.parcelas(c.cobrancaId);
    const terceira = antes.filter((p) => p.tipo === "mensal")[2];
    await f.receber(e, c.cobrancaId, 5000, { p_parcela_id: terceira.id });
    const r = await f.escrever<{ canceladas: number }>("financeiro_encerrar_mensal", e, { p_cobranca_id: c.cobrancaId, p_a_partir: somarMeses(hoje, 1) });
    expect(r.canceladas).toBe(10); // 12 monthly: the first is not after the date, the third was paid
    const depois = await f.parcelas(c.cobrancaId);
    expect(depois.filter((p) => p.tipo !== "mensal").every((p) => !p.cancelada)).toBe(true);
    expect(depois.filter((p) => p.tipo === "mensal" && !p.cancelada).map((p) => p.numero)).toEqual([3, 5]);
    await f.rpc("financeiro_gerar_mensais", { p_hoje: somarMeses(hoje, 24) });
    expect(await f.parcelas(c.cobrancaId)).toHaveLength(depois.length);
    // Undoing on an installment past the end reopens it.
    const rec = await um<{ r: string }>(pool, "select recebimento_id r from public.financeiro_pagamentos where parcela_id = $1", [terceira.id]);
    await f.escrever("financeiro_estornar", e, { p_cobranca_id: c.cobrancaId, p_recebimento_id: rec.r, p_motivo: "erro" });
    expect((await f.parcelas(c.cobrancaId)).find((p) => p.id === terceira.id)).toMatchObject({ saldo: 5000, quitada: false });
  });

  it("spills by due date like the preview, skips monthly ones of later months and refuses the excess", async () => {
    const c = await f.criar(e, {
      p_parcelas: [{ tipo: "parcela", vencimento: somarDias(hoje, 10), valor: 3000 }, { tipo: "parcela", vencimento: somarDias(hoje, -10), valor: 3000 }],
      p_mensal: { valor: 2000, primeiroVencimento: somarMeses(hoje, 2), meses: 2 },
    });
    const abertas = (await f.parcelas(c.cobrancaId)).map((p) => ({ ...p, tipo: p.tipo as ParcelaAberta["tipo"] }));
    const previsto = distribuirPagamento(abertas, 4000, hoje)!;
    expect(previsto.cabe).toBe(6000);
    await expect(f.receber(e, c.cobrancaId, 6001)).rejects.toThrow("valor_acima");
    const r = await f.receber(e, c.cobrancaId, 4000);
    expect(r.partes.map((p) => [p.parcelaId, p.valor])).toEqual(previsto.partes.map((p) => [p.parcela.id, p.valor]));
    expect(r.partes.map((p) => p.numero)).toEqual([2, 1]);
    // Choosing a future monthly one is allowed.
    const mensal = abertas.find((p) => p.tipo === "mensal")!;
    await f.receber(e, c.cobrancaId, 2000, { p_parcela_id: mensal.id });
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
    await f.escrever("financeiro_descontar", e, { p_cobranca_id: c.cobrancaId, p_parcela_id: c.parcelaIds[0], p_valor: 6000, p_motivo: "acordo" });
    expect((await f.parcelas(c.cobrancaId))[0]).toMatchObject({ saldo: 0, quitada: true, desconto: 6000 });
    await f.escrever("financeiro_estornar", e, { p_cobranca_id: c.cobrancaId, p_recebimento_id: r.recebimentoId, p_motivo: "errado" });
    expect((await f.parcelas(c.cobrancaId))[0]).toMatchObject({ saldo: 4000, quitada: false, pago: 0 });
    await expect(f.escrever("financeiro_estornar", e, { p_cobranca_id: c.cobrancaId, p_recebimento_id: r.recebimentoId, p_motivo: "de novo" })).rejects.toThrow("ja_estornado");

    const r2 = await f.receber(e, c.cobrancaId, 1000);
    await expect(f.escrever("financeiro_renegociar", e, { p_cobranca_id: c.cobrancaId, p_parcelas: [{ vencimento: hoje, valor: 12000 }] })).rejects.toThrow("soma_diferente");
    await f.escrever("financeiro_renegociar", e, { p_cobranca_id: c.cobrancaId, p_parcelas: [{ vencimento: somarDias(hoje, 30), valor: 13000 }] });
    let ps = await f.parcelas(c.cobrancaId);
    expect(ps.map((p) => p.saldo)).toEqual([0, 0, 13000]);
    expect(ps[0]).toMatchObject({ renegociado: 3000, quitada: false });
    await f.escrever("financeiro_estornar", e, { p_cobranca_id: c.cobrancaId, p_recebimento_id: r2.recebimentoId, p_motivo: "errado" });
    ps = await f.parcelas(c.cobrancaId);
    expect(ps[0]).toMatchObject({ saldo: 1000, renegociado: 3000 });
    expect(await f.invariante(e.id)).toBe(true);
    await expect(f.escrever("financeiro_descontar", e, { p_cobranca_id: c.cobrancaId, p_parcela_id: ps[0].id, p_valor: 1001, p_motivo: "x" })).rejects.toThrow("desconto_acima");
    const sem = await f.criar(e, { p_mensal: { valor: 100, primeiroVencimento: hoje, meses: null } });
    await expect(f.escrever("financeiro_renegociar", e, { p_cobranca_id: sem.cobrancaId, p_parcelas: [{ vencimento: hoje, valor: 1 }] })).rejects.toThrow("mensal_ativo");
  });

  it("cancel is refused with a valid payment and, after undoing it, cancels every installment", async () => {
    const c = await f.criar(e, { p_mensal: { valor: 100, primeiroVencimento: hoje, meses: null } });
    const r = await f.receber(e, c.cobrancaId, 100);
    const cancelar = () => f.escrever("financeiro_cancelar_cobranca", e, { p_cobranca_id: c.cobrancaId, p_motivo: "desistiu" });
    await expect(cancelar()).rejects.toThrow("tem_pagamento");
    await f.escrever("financeiro_estornar", e, { p_cobranca_id: c.cobrancaId, p_recebimento_id: r.recebimentoId, p_motivo: "x" });
    await cancelar();
    expect((await f.parcelas(c.cobrancaId)).every((p) => p.cancelada && p.saldo === 0 && !p.quitada)).toBe(true);
    await expect(f.receber(e, c.cobrancaId, 100)).rejects.toThrow("cobranca_cancelada");
    await f.rpc("financeiro_gerar_mensais", { p_hoje: somarMeses(hoje, 30) });
    expect(await f.parcelas(c.cobrancaId)).toHaveLength(12);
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
    await f.escrever("financeiro_resolver_horario", e, { p_agendamento_id: h, p_situacao: "sem_cobranca" });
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
    expect((await anexar(b)).anterior).toBe(a);
  });

  it("the same key twice returns the first result and changes nothing; with another value it is refused", async () => {
    const chave = randomUUID();
    const args = { p_chave: chave, p_parcelas: linhas([10000]) };
    const c = await f.criar(e, args);
    expect(await f.criar(e, args)).toEqual(c);
    expect(await cobrancas()).toBe(1);
    await expect(f.criar(e, { p_chave: chave, p_parcelas: linhas([9999]) })).rejects.toThrow("chave_reusada");
    await expect(f.criar(e, { ...args, p_descricao: "outra" })).rejects.toThrow("chave_reusada");

    const rk = randomUUID();
    const r = await f.receber(e, c.cobrancaId, 4000, { p_chave: rk });
    expect(await f.receber(e, c.cobrancaId, 4000, { p_chave: rk })).toEqual(r);
    expect((await f.parcelas(c.cobrancaId))[0].pago).toBe(4000);
    await expect(f.receber(e, c.cobrancaId, 5000, { p_chave: rk })).rejects.toThrow("chave_reusada");

    for (const [fn, extra] of [
      ["financeiro_descontar", { p_cobranca_id: c.cobrancaId, p_parcela_id: c.parcelaIds[0], p_valor: 100, p_motivo: "m" }],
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
        "select public.financeiro_criar_cobranca($1,$2,'d',$3,$4,'Ana','S',null,$5,$6::jsonb,$7::jsonb,20) r",
        [e.id, e.dono, randomUUID(), e.fone, null, JSON.stringify(linhas([1000])), JSON.stringify({ valor: 10, primeiroVencimento: hoje, meses: null })],
      );
      const id = nova.cobrancaId;
      const r = await call("select public.financeiro_receber($1,$2,'d',$3,$4,100,null,'pix') r", [e.id, e.dono, id, randomUUID()]);
      await call("select public.financeiro_anexar_comprovante($1,$2,'d',$3,$4,$5) r", [e.id, e.dono, randomUUID(), r.partes[0].pagamentoId, `${e.id}/${randomUUID()}.pdf`]);
      await call("select public.financeiro_estornar($1,$2,'d',$3,$4,$5,'m') r", [e.id, e.dono, id, randomUUID(), r.recebimentoId]);
      await call("select public.financeiro_descontar($1,$2,'d',$3,$4,$5,1,'m') r", [e.id, e.dono, id, randomUUID(), nova.parcelaIds[0]]);
      await call("select public.financeiro_definir_exito($1,$2,'d',$3,$4,100,$5) r", [e.id, e.dono, id, randomUUID(), hoje]);
      await call("select public.financeiro_encerrar_mensal($1,$2,'d',$3,$4,$5) r", [e.id, e.dono, id, randomUUID(), hoje]);
      await call("select public.financeiro_renegociar($1,$2,'d',$3,$4,$5::jsonb) r", [e.id, e.dono, id, randomUUID(), JSON.stringify([{ vencimento: hoje, valor: 1029 }])]);
      await call("select public.financeiro_cancelar_cobranca($1,$2,'d',$3,$4,'m') r", [e.id, e.dono, id, randomUUID()]);
      await call("select public.financeiro_resolver_horario($1,$2,'d',$3,$4,'faltou') r", [e.id, e.dono, h, randomUUID()]);
      const d = await call("select public.financeiro_salvar_despesa($1,$2,'d',$3,'x',1,$4) r", [e.id, e.dono, randomUUID(), hoje]);
      await call("select public.financeiro_pagar_despesa($1,$2,'d',$3,$4) r", [e.id, e.dono, randomUUID(), d.despesaId]);
      await call("select public.financeiro_cancelar_despesa($1,$2,'d',$3,$4) r", [e.id, e.dono, randomUUID(), d.despesaId]);
      await call("select public.financeiro_gerar_mensais() r", []);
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
      "select public.financeiro_criar_cobranca($1,$2,'dono',$3,$4,'Ana','Serviço',null,null,$5::jsonb) r",
      [e.id, e.dono, randomUUID(), e.fone, JSON.stringify(linhas([10000]))],
    );
    expect(y).toEqual(x);
    expect(await cobrancas()).toBe(1);
    expect(await eventos("criar_cobranca")).toBe(1);
  });

  it("two simultaneous clicks with the same key on one appointment create ONE charge", async () => {
    const h = await f.horario(e, 3);
    const [x, y] = await doisCliques(
      "select public.financeiro_criar_cobranca($1,$2,'dono',$3,$4,'Ana','Serviço',null,$5,$6::jsonb) r",
      [e.id, e.dono, randomUUID(), e.fone, h, JSON.stringify(linhas([10000]))],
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
});
