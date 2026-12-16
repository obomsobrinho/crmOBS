// Test helpers of the core SQL tests. Never imported by app code.
import pg from "pg";
import { urlDeTeste } from "../../../scripts/sql-teste/url.mjs";

export const URL_DE_TESTE: string | null = urlDeTeste();

// True when the test Postgres has the pgvector extension (TD18 of the phase 3 plan).
// CI runs pgvector/pgvector:pg17; a local Postgres without it skips the vector tests.
export async function verificarVetor(pool?: pg.Pool): Promise<boolean> {
  if (!URL_DE_TESTE) return false;
  const proprio = !pool;
  const p = pool ?? novoPool(1);
  try {
    const { rows } = await p.query<{ existe: boolean }>(
      "select exists(select 1 from pg_extension where extname = 'vector') as existe",
    );
    return rows[0]?.existe ?? false;
  } catch {
    return false;
  } finally {
    if (proprio) await p.end();
  }
}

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
