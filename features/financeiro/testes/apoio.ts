// Helpers of the Financeiro SQL tests. Never imported by app code.
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { criarEmpresa } from "../../nucleo/testes/banco";
import { rpcDoPg } from "../../nucleo/testes/falsos";
import { um } from "../../nucleo/testes/fila";

export const FONE = "5500911110000@s.whatsapp.net";

export interface Empresa {
  id: string;
  dono: string;
  atendente: string;
  fone: string;
}

export function ferramentas(pool: pg.Pool) {
  const rpc = rpcDoPg(pool);

  const usuario = async () => (await um<{ id: string }>(pool, "insert into auth.users default values returning id")).id;

  async function vincular(userId: string, clientId: string, papel: "dono" | "atendente") {
    await pool.query("insert into public.user_clients (user_id, client_id, role) values ($1,$2,$3)", [userId, clientId, papel]);
  }

  async function empresa(nome: string): Promise<Empresa> {
    const id = await criarEmpresa(pool, nome);
    const dono = await usuario();
    const atendente = await usuario();
    await vincular(dono, id, "dono");
    await vincular(atendente, id, "atendente");
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Ana Souza')", [id, FONE]);
    return { id, dono, atendente, fone: FONE };
  }

  const hoje = async () => (await um<{ d: string }>(pool, "select public.financeiro_hoje()::text d")).d;

  /** Any write function, with the company, author and a fresh key unless given. */
  async function escrever<T = Record<string, unknown>>(fn: string, e: Empresa, args: Record<string, unknown>): Promise<T> {
    return (await rpc(fn, { p_client_id: e.id, p_por: e.dono, p_por_nome: "dono", p_chave: randomUUID(), ...args })) as T;
  }

  /** One service whose value is the sum of the parts plus the discount, unless `p_itens` is given. */
  const criar = (e: Empresa, args: Record<string, unknown> = {}) => {
    const partes = (args.p_parcelas ?? []) as { valor: number }[];
    const valor = partes.reduce((s, p) => s + p.valor, 0) + Number(args.p_desconto ?? 0);
    return escrever<{ cobrancaId: number; parcelaIds: number[] }>("financeiro_criar_cobranca", e, {
      p_phone: e.fone,
      p_contato_nome: "Ana Souza",
      p_itens: [{ nome: "Serviço combinado", valor }],
      ...args,
    });
  };

  const receber = (e: Empresa, cobrancaId: number, valor: number, args: Record<string, unknown> = {}) =>
    escrever<{ recebimentoId: string; partes: { pagamentoId: number; parcelaId: number; numero: number; valor: number }[] }>(
      "financeiro_receber",
      e,
      { p_cobranca_id: cobrancaId, p_valor: valor, p_forma: "pix", ...args },
    );

  async function parcelas(cobrancaId: number) {
    const { rows } = await pool.query(
      `select id::int, numero, tipo, vencimento::text vencimento, valor::int, desconto::int, renegociado::int,
              pago::int, saldo::int, quitada_em is not null quitada, cancelada_em is not null cancelada, busca
         from public.financeiro_parcelas where cobranca_id = $1 order by numero`,
      [cobrancaId],
    );
    return rows as {
      id: number;
      numero: number;
      tipo: string;
      vencimento: string;
      valor: number;
      desconto: number;
      renegociado: number;
      pago: number;
      saldo: number;
      quitada: boolean;
      cancelada: boolean;
      busca: string | null;
    }[];
  }

  /** The paid invariant: every installment's `pago` is the sum of its payments not undone. */
  async function invariante(clientId: string) {
    const r = await um<{ n: string }>(
      pool,
      `select count(*) n from public.financeiro_parcelas p where p.client_id = $1 and p.pago <>
         (select coalesce(sum(g.valor), 0) from public.financeiro_pagamentos g
           where g.parcela_id = p.id and g.estornado_em is null)`,
      [clientId],
    );
    return Number(r.n) === 0;
  }

  /** Runs `fn` as a browser session of `userId` (role authenticated plus its JWT claim), so RLS applies. */
  async function como<T>(userId: string, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      await c.query("set local role authenticated");
      return await fn(c);
    } finally {
      await c.query("rollback");
      c.release();
    }
  }

  /** A confirmed appointment that ended `horasAtras` hours ago (negative = future). */
  async function horario(e: Empresa, horasAtras: number, args: { status?: string; servico?: number | null } = {}) {
    const status = args.status ?? "confirmado";
    const r = await um<{ id: string }>(
      pool,
      `insert into public.agendamentos (client_id, phone, nome, servico_id, servico_nome, inicio, fim, status, origem,
         cancelado_em, segurado_ate)
       values ($1,$2,'Ana',$3,'Corte', now() - make_interval(hours => $4) - interval '30 minutes',
         now() - make_interval(hours => $4), $5, 'time',
         case when $5 = 'cancelado' then now() end, case when $5 = 'segurado' then now() + interval '1 hour' end)
       returning id`,
      [e.id, e.fone, args.servico ?? null, horasAtras, status],
    );
    return Number(r.id);
  }

  return { rpc, usuario, vincular, empresa, hoje, escrever, criar, receber, parcelas, invariante, como, horario };
}
