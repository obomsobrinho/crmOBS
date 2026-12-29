// "n de N": after any mix of payments, discounts, new splits and undos, the live parts read 1..N by
// due date, and every SQL read agrees with lib/financeiro.ts.
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { novoPool, URL_DE_TESTE } from "../../nucleo/testes/banco";
import { contaNaOrdem, ordemNaCobranca, parcelasNaOrdem, rotuloDaParcela, type TipoDeParcela } from "../../../lib/financeiro";
import { somarDias } from "../../../lib/fuso";
import { ferramentas, type Empresa } from "./apoio";

/** Seeded, so a failure is the same every run. */
function sorteio(semente: number) {
  let x = semente;
  return (n: number) => {
    x = (x * 48271) % 2147483647;
    return x % n;
  };
}

describe.skipIf(!URL_DE_TESTE)("Financeiro: part numbering", () => {
  let pool: pg.Pool;
  let f: ReturnType<typeof ferramentas>;
  let hoje: string;

  beforeAll(async () => {
    pool = novoPool();
    f = ferramentas(pool);
    hoje = await f.hoje();
  });
  afterAll(() => pool.end());

  const lerParcelas = async (id: number) =>
    (await pool.query(
      `select id::int, numero, tipo, vencimento::text vencimento, desconto::int, renegociado::int, pago::int, saldo::int,
              cancelada_em::text "canceladaEm"
         from public.financeiro_parcelas where cobranca_id = $1`,
      [id],
    )).rows as { id: number; numero: number; tipo: TipoDeParcela; vencimento: string; desconto: number; renegociado: number; pago: number; saldo: number; canceladaEm: string | null }[];

  async function conferir(e: Empresa, cobrancaId: number, passo: string) {
    const todas = await lerParcelas(cobrancaId);
    const vivas = parcelasNaOrdem(todas).filter(contaNaOrdem);
    // In display order: 1..N, no repeat, no gap, and the dead ones only after them.
    expect(vivas.map((p) => ordemNaCobranca(todas, p)), passo).toEqual(vivas.map((_, i) => [i + 1, vivas.length]));
    for (const p of todas.filter((x) => !contaNaOrdem(x) && x.tipo === "parte")) {
      expect(rotuloDaParcela(p.tipo, ...ordemNaCobranca(todas, p)), passo).toBe("");
    }

    const lista: { id: number; cobranca_id: number; ordem: number; ordem_total: number }[] = [];
    for (const filtro of ["atrasadas", "a_vencer"]) {
      const { rows } = await pool.query(
        "select id::int, cobranca_id::int, ordem, ordem_total from public.financeiro_parcelas_pagina($1,$2,null,'{}',null,null,50)",
        [e.id, filtro],
      );
      lista.push(...rows);
    }
    for (const l of lista.filter((x) => x.cobranca_id === cobrancaId)) {
      const p = todas.find((x) => x.id === l.id)!;
      expect([l.ordem, l.ordem_total], `${passo}: list`).toEqual(ordemNaCobranca(todas, p));
    }

    const recibos = (await pool.query(
      `select recebimento_id, ordens, ordem_total from public.financeiro_pagamentos_do_contato($1,null,null,null,50,$2)`,
      [e.id, cobrancaId],
    )).rows as { recebimento_id: string; ordens: number[]; ordem_total: number }[];
    for (const r of recibos) {
      const ids = (await pool.query("select parcela_id::int id from public.financeiro_pagamentos where recebimento_id = $1", [r.recebimento_id])).rows.map((x) => x.id);
      const ordens = todas.filter((p) => ids.includes(p.id) && contaNaOrdem(p)).map((p) => ordemNaCobranca(todas, p)[0]).sort((a, b) => a - b);
      expect([r.ordens, r.ordem_total], `${passo}: payments`).toEqual([ordens, vivas.length]);
    }
  }

  it("discount then a new split: 1..4, the written off and the replaced ones carry no number", async () => {
    const e = await f.empresa("ordem-marina");
    const partes = [-40, -10, 20, 50].map((d) => ({ vencimento: somarDias(hoje, d), valor: 30000 }));
    const c = await f.criar(e, { p_parcelas: partes });
    await f.receber(e, c.cobrancaId, 30000);
    await f.escrever("financeiro_descontar", e, { p_cobranca_id: c.cobrancaId, p_valor: 35000, p_motivo: "m" });
    await f.escrever("financeiro_renegociar", e, {
      p_cobranca_id: c.cobrancaId,
      p_parcelas: [30, 60, 90].map((d, i) => ({ vencimento: somarDias(hoje, d), valor: i ? 18333 : 18334 })),
    });
    await conferir(e, c.cobrancaId, "marina");
    const todas = await lerParcelas(c.cobrancaId);
    expect(parcelasNaOrdem(todas).map((p) => rotuloDaParcela(p.tipo, ...ordemNaCobranca(todas, p)))).toEqual(
      ["1 de 4", "2 de 4", "3 de 4", "4 de 4", "", "", ""],
    );
  });

  it("random sequences keep it", async () => {
    for (let semente = 1; semente <= 12; semente++) {
      const n = sorteio(semente);
      const e = await f.empresa(`ordem-${semente}`);
      const partes = Array.from({ length: 2 + n(4) }, () => ({ vencimento: somarDias(hoje, n(120) - 60), valor: 1000 * (1 + n(30)) }));
      const c = await f.criar(e, { p_parcelas: partes });
      const recibos: string[] = [];
      for (let passo = 0; passo < 8; passo++) {
        const aberto = (await lerParcelas(c.cobrancaId)).reduce((s, p) => s + p.saldo, 0);
        const acao = n(4);
        const rotulo = `seed ${semente}, step ${passo}, action ${acao}`;
        if (acao === 0 && aberto) recibos.push((await f.receber(e, c.cobrancaId, 1 + n(aberto))).recebimentoId);
        else if (acao === 1 && aberto) {
          await f.escrever("financeiro_descontar", e, { p_cobranca_id: c.cobrancaId, p_valor: 1 + n(aberto), p_motivo: "m" });
        } else if (acao === 2 && aberto > 3) {
          const vezes = 1 + n(3);
          const base = Math.floor(aberto / vezes);
          await f.escrever("financeiro_renegociar", e, {
            p_cobranca_id: c.cobrancaId,
            p_parcelas: Array.from({ length: vezes }, (_, i) => ({ vencimento: somarDias(hoje, n(120) - 30), valor: i ? base : aberto - base * (vezes - 1) })),
          });
        } else if (acao === 3 && recibos.length) {
          const [r] = recibos.splice(n(recibos.length), 1);
          await f.escrever("financeiro_estornar", e, { p_cobranca_id: c.cobrancaId, p_chave: randomUUID(), p_recebimento_id: r, p_motivo: "m" });
        }
        await conferir(e, c.cobrancaId, rotulo);
      }
    }
  }, 60_000);
});
