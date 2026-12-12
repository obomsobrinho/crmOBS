// Rebuilds the throwaway test database: preparo.sql, then the core migrations in name order.
// The cron migration (`*_nucleo_rede.sql`) is left out: it needs pg_cron, pg_net and Vault.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { urlDeTeste } from "./url.mjs";

const PASTA = new URL("../../supabase/migrations/", import.meta.url);

export function migracoesDoNucleo() {
  return readdirSync(PASTA)
    .filter((n) => /^\d{14}_nucleo_(?!rede).*\.sql$/.test(n))
    .sort();
}

export async function preparar(url = urlDeTeste()) {
  if (!url) return false;
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query(readFileSync(new URL("./preparo.sql", import.meta.url), "utf8"));
    for (const nome of migracoesDoNucleo()) {
      await c.query(readFileSync(new URL(nome, PASTA), "utf8")).catch((e) => {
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
