// Address of the throwaway Postgres used by the agent core SQL tests (docs/plano-core-agente-v6.md, 17.1).
// CI sets NUCLEO_TEST_DATABASE_URL; on the owner's machine it is PGTESTE_URL in .env.pgteste.local.
// The harness DROPS the public schema, so it only accepts a local database named `nucleo_teste`
// outside port 5432 (another Postgres of the owner lives there).
import { existsSync, readFileSync } from "node:fs";

export function urlDeTeste() {
  let url = process.env.NUCLEO_TEST_DATABASE_URL ?? "";
  const arquivo = new URL("../../.env.pgteste.local", import.meta.url);
  if (!url && existsSync(arquivo)) {
    url = /^PGTESTE_URL=(\S+)/m.exec(readFileSync(arquivo, "utf8"))?.[1] ?? "";
  }
  if (!url) return null;
  const u = new URL(url);
  const local = u.hostname === "127.0.0.1" || u.hostname === "localhost";
  if (!local || u.pathname !== "/nucleo_teste" || u.port === "" || u.port === "5432") {
    throw new Error("Core SQL tests only run on a local database `nucleo_teste` outside port 5432.");
  }
  return url;
}
