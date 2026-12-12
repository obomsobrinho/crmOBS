// Test helpers of the core SQL tests. Never imported by app code.
import pg from "pg";
import { urlDeTeste } from "../../../scripts/sql-teste/url.mjs";

export const URL_DE_TESTE: string | null = urlDeTeste();

export function novoPool(max = 20): pg.Pool {
  return new pg.Pool({ connectionString: URL_DE_TESTE ?? undefined, max });
}

export async function criarEmpresa(pool: pg.Pool, nome: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.clients (name, evolution_instance) values ($1, $2) returning id",
    [nome, `inst-${nome}-${Math.random().toString(36).slice(2, 8)}`],
  );
  return rows[0].id;
}
