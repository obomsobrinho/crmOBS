// Shortcuts of the queue SQL functions for the tests.
import type pg from "pg";

export const FONE = "5500911112222@s.whatsapp.net";

export async function um<T = Record<string, unknown>>(pool: pg.Pool, sql: string, args: unknown[] = []): Promise<T> {
  return (await pool.query(sql, args)).rows[0] as T;
}

export async function receber(
  pool: pg.Pool,
  clientId: string,
  chave: string,
  o: { fone?: string; texto?: string; modo?: string; abre?: boolean; media?: string | null } = {},
) {
  return um<{ novo: boolean; evento_id: string; chat_message_id: string }>(
    pool,
    "select * from public.nucleo_receber($1,$2,$3,$4,'{}'::jsonb,$5,$6,'Ana','text',$4,null,$7)",
    [clientId, o.fone ?? FONE, o.modo ?? "real", chave, o.abre ?? true, o.texto ?? chave, o.media ?? null],
  );
}

/** Ends the grouping wait of every conversation of the company. */
export async function amadurecer(pool: pg.Pool, clientId: string) {
  await pool.query("update public.nucleo_conversas set pronta_em = now() - interval '1 second' where client_id = $1 and pronta_em is not null", [clientId]);
}

export type Pega = { client_id: string; phone: string; trava_token: string; rodada_id: string; versao: string; reinicios: number };

export async function pegar(pool: pg.Pool, max = 5): Promise<Pega | undefined> {
  return um<Pega | undefined>(pool, "select * from public.nucleo_pegar_conversa(90, $1)", [max]);
}

export async function eventos(pool: pg.Pool, c: { client_id: string; phone: string }): Promise<string[]> {
  const { rows } = await pool.query(
    "select id from public.nucleo_eventos where client_id = $1 and phone = $2 and consumido_em is null order by id",
    [c.client_id, c.phone],
  );
  return rows.map((r) => r.id);
}

export async function fechar(pool: pg.Pool, c: Pega, partes: unknown[] = [], lidos?: string[]): Promise<string> {
  const exec = await um<{ id: string }>(
    pool,
    "insert into public.nucleo_execucoes (client_id, phone, rodada_id, motor_versao, modo) values ($1,$2,$3,'t','real') returning id",
    [c.client_id, c.phone, c.rodada_id],
  );
  const r = await um<{ r: string }>(pool, "select public.nucleo_fechar_rodada($1,$2,$3,$4,$5,$6,$7) r", [
    c.client_id, c.phone, c.trava_token, c.versao, lidos ?? (await eventos(pool, c)), exec.id, JSON.stringify(partes),
  ]);
  return r.r;
}

export const texto = (conteudo: string, extra: Record<string, unknown> = {}) => ({ tipo: "texto", conteudo, ...extra });
