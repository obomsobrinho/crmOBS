// Deleting a contact with money history (docs/plano-financeiro.md, section 6): the values stay, the
// person goes.
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listaDeTabelasDoContato, TABELAS_MANTIDAS_DO_CONTATO } from "../../../lib/apagar-contato";
import { somarDias } from "../../../lib/fuso";
import { novoPool, URL_DE_TESTE } from "../../nucleo/testes/banco";
import { um } from "../../nucleo/testes/fila";
import { ferramentas, FONE, type Empresa } from "./apoio";

describe.skipIf(!URL_DE_TESTE)("Financeiro: deleting a contact", () => {
  let pool: pg.Pool;
  let f: ReturnType<typeof ferramentas>;
  let hoje: string;

  beforeAll(async () => {
    pool = novoPool();
    f = ferramentas(pool);
    hoje = await f.hoje();
  });
  afterAll(() => pool.end());

  const apagar = (e: Empresa) =>
    f.rpc("apagar_contato_e_financeiro", {
      p_client_id: e.id,
      p_phone: FONE,
      p_lista: listaDeTabelasDoContato(),
      p_mantidas: [...TABELAS_MANTIDAS_DO_CONTATO],
    }) as Promise<{ apagou: boolean; comprovantes: string[] }>;

  const recebido = async (e: Empresa) =>
    Number((await um<{ n: string }>(pool, "select coalesce(sum(valor),0) n from public.financeiro_pagamentos where client_id = $1 and estornado_em is null", [e.id])).n);

  it("name absent everywhere, received total equal, rest written off; the other company untouched", async () => {
    const a = await f.empresa("apaga-fin-a");
    const b = await f.empresa("apaga-fin-b");
    const montar = async (e: Empresa) => {
      const h = await f.horario(e, 2);
      const c = await f.criar(e, {
        p_descricao: "Atendimento de Ana Souza",
        p_referencia: "Ana 123",
        p_agendamento_id: h,
        p_parcelas: [
          { tipo: "entrada", vencimento: somarDias(hoje, -1), valor: 1000 },
          { tipo: "parcela", vencimento: somarDias(hoje, 5), valor: 1000 },
        ],
        p_mensal: { valor: 500, primeiroVencimento: somarDias(hoje, 40), meses: null },
      });
      const r = await f.receber(e, c.cobrancaId, 1400, { p_observacao: "Ana pagou" });
      const path = `${e.id}/${randomUUID()}.pdf`;
      await f.escrever("financeiro_anexar_comprovante", e, { p_pagamento_id: r.partes[0].pagamentoId, p_path: path });
      const outra = await f.criar(e, { p_exito_percentual: 20 });
      await f.escrever("financeiro_cancelar_cobranca", e, { p_cobranca_id: outra.cobrancaId, p_motivo: "Ana desistiu" });
      return { c, r, path };
    };
    const emA = await montar(a);
    await montar(b);
    const antes = await recebido(a);

    const resultado = await apagar(a);
    expect(resultado.apagou).toBe(true);
    expect(resultado.comprovantes).toEqual([emA.path]);
    expect(await recebido(a)).toBe(antes);

    const tudo = await um<{ t: string }>(
      pool,
      `select concat_ws(' ',
         (select string_agg(to_jsonb(x)::text, ' ') from public.financeiro_cobrancas x where x.client_id = $1),
         (select string_agg(to_jsonb(x)::text, ' ') from public.financeiro_parcelas x where x.client_id = $1),
         (select string_agg(to_jsonb(x)::text, ' ') from public.financeiro_pagamentos x where x.client_id = $1),
         (select string_agg(to_jsonb(x)::text, ' ') from public.financeiro_eventos x where x.client_id = $1),
         (select string_agg(to_jsonb(x)::text, ' ') from public.financeiro_horarios x where x.client_id = $1)) t`,
      [a.id],
    );
    for (const segredo of ["Ana", "5500911110000", emA.path]) expect(tudo.t).not.toContain(segredo);

    const ps = await f.parcelas(emA.c.cobrancaId);
    expect(ps.every((p) => p.saldo === 0)).toBe(true);
    // Partly paid: the rest became a discount; untouched: canceled.
    expect(ps[1]).toMatchObject({ pago: 400, desconto: 600, cancelada: false, quitada: true });
    expect(ps.filter((p) => p.tipo === "mensal").every((p) => p.cancelada)).toBe(true);
    const cab = await um<{ descricao: string; phone: string | null; mensal_sem_fim: boolean; anonimizada: boolean }>(
      pool,
      "select descricao, phone, mensal_sem_fim, anonimizada_em is not null anonimizada from public.financeiro_cobrancas where id = $1",
      [emA.c.cobrancaId],
    );
    expect(cab).toEqual({ descricao: "Contato apagado", phone: null, mensal_sem_fim: false, anonimizada: true });

    // Every write on an anonymized charge is refused.
    const id = emA.c.cobrancaId;
    await expect(f.receber(a, id, 1)).rejects.toThrow("cobranca_anonimizada");
    for (const [fn, args] of [
      ["financeiro_estornar", { p_recebimento_id: emA.r.recebimentoId, p_motivo: "x" }],
      ["financeiro_descontar", { p_parcela_id: ps[0].id, p_valor: 1, p_motivo: "x" }],
      ["financeiro_renegociar", { p_parcelas: [{ vencimento: hoje, valor: 1 }] }],
      ["financeiro_cancelar_cobranca", { p_motivo: "x" }],
      ["financeiro_definir_exito", { p_base: 1, p_vencimento: hoje }],
      ["financeiro_encerrar_mensal", { p_a_partir: hoje }],
    ] as const) {
      await expect(f.escrever(fn, a, { p_cobranca_id: id, ...args })).rejects.toThrow("cobranca_anonimizada");
    }
    await expect(
      f.escrever("financeiro_anexar_comprovante", a, { p_pagamento_id: emA.r.partes[0].pagamentoId, p_path: `${a.id}/${randomUUID()}.pdf` }),
    ).rejects.toThrow("cobranca_anonimizada");

    // Company B with the same phone is whole.
    const outroLado = await um<{ n: string }>(pool, "select count(*) n from public.financeiro_cobrancas where client_id = $1 and phone = $2", [b.id, FONE]);
    expect(Number(outroLado.n)).toBe(2);
  });

  it("if the contact deletion aborts, nothing is anonymized", async () => {
    const e = await f.empresa("apaga-fin-c");
    const c = await f.criar(e, { p_exito_percentual: 20 });
    await expect(
      f.rpc("apagar_contato_e_financeiro", { p_client_id: e.id, p_phone: FONE, p_lista: [], p_mantidas: [] }),
    ).rejects.toThrow(/fora da lista/);
    const r = await um<{ phone: string }>(pool, "select phone from public.financeiro_cobrancas where id = $1", [c.cobrancaId]);
    expect(r.phone).toBe(FONE);
  });
});
