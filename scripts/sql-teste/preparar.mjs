// Rebuilds the throwaway test database: preparo.sql, then the core and Financeiro migrations in name
// order. Left out: the cron migrations (`*_nucleo_rede.sql`, `*_financeiro_cron.sql`, which need
// pg_cron, pg_net or Vault) and the receipts bucket (`*_financeiro_comprovantes_bucket.sql`, there is
// no storage schema here).
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { urlDeTeste } from "./url.mjs";

const PASTA = new URL("../../supabase/migrations/", import.meta.url);

export function migracoesDeTeste() {
  return readdirSync(PASTA)
    .filter((n) => /^\d{14}_(nucleo_(?!rede)|financeiro_(?!cron|comprovantes)).*\.sql$/.test(n))
    .sort();
}

export async function preparar(url = urlDeTeste()) {
  if (!url) return false;
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query(readFileSync(new URL("./preparo.sql", import.meta.url), "utf8"));
    // TD18: without pgvector on this server (some local installs), the phase 3
    // embedding column would not be created and every SQL test would fail in setup.
    // Map the type to text for the throwaway database only; the migration file keeps
    // vector(1536) (production and CI have the extension). Vector tests skip locally.
    const { rows } = await c.query(
      "select exists(select 1 from pg_extension where extname = 'vector') as tem_vetor",
    );
    const temVetor = rows[0]?.tem_vetor ?? false;
    if (!temVetor) {
      console.log("pgvector not available here: phase 3 embedding columns become text in the test database only.");
    }
    for (const nome of migracoesDeTeste()) {
      let sql = readFileSync(new URL(nome, PASTA), "utf8");
      if (!temVetor)
        sql = sql
          .replace(/extensions\.vector\(1536\)/g, "text")
          .replace(/extensions\.vector\b/g, "text")
          .replace(/vector\(1536\)/g, "text");
      await c.query(sql).catch((e) => {
        throw new Error(`${nome}: ${e.message}`);
      });
    }
  } finally {
    await c.end();
  }
  return true;
}

export default async function setup() {
  await preparar();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log((await preparar()) ? "Test database ready." : "No test database address.");
}
