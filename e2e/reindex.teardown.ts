import fs from "node:fs";
import { test } from "@playwright/test";
import { Client } from "pg";
import { decidirReindex, TABELAS_DO_REINDEX, type TamanhoDaTabela } from "./reindex-regra";

// O TEARDOWN DAS SUÍTES QUE GRAVAM EM PRODUÇÃO (dono, 02/12/2026): roda depois de
// `logado`, `atendente` e `logado-serial` (todas dependem de `setup`, que aponta para
// este projeto em `teardown`). Mede índice contra tabela em `chat_messages` e
// `conversations`; acima de 5 vezes, `REINDEX TABLE CONCURRENTLY` nas duas, fora do
// horário de atendimento, e mede de novo. Os números vão ao console e a
// `test-results/reindex.json`.
//
// `REINDEX ... CONCURRENTLY` não roda dentro de transação: nem pela API REST (o PostgREST
// embrulha cada RPC numa) nem dentro de função. Por isso a conexão é direta, por
// `E2E_DATABASE_URL` (`.env.e2e.local`, fora do git, nunca impressa): conexão de SESSÃO
// (direta ou pooler em modo sessão, porta 5432), nunca o pooler de transação (6543).
// Sem a variável, o teardown diz e pula; nunca derruba a suíte.

const MEDIR = `
  select c.relname as nome, pg_table_size(c.oid)::bigint as tabela, pg_indexes_size(c.oid)::bigint as indices
  from pg_class c
  where c.oid in (${TABELAS_DO_REINDEX.map((t) => `'public.${t}'::regclass`).join(", ")})`;

async function medir(db: Client): Promise<TamanhoDaTabela[]> {
  const { rows } = await db.query<{ nome: string; tabela: string; indices: string }>(MEDIR);
  return rows.map((r) => ({ nome: r.nome, tabela: Number(r.tabela), indices: Number(r.indices) }));
}

test("inchaço dos índices depois das suítes que gravam em produção", async () => {
  test.setTimeout(300_000);
  const url = process.env.E2E_DATABASE_URL;
  if (!url) {
    console.log("reindex: E2E_DATABASE_URL ausente em .env.e2e.local; medição e reindex pulados (faça à mão, .claude/rules/data.md).");
    return;
  }
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    const antes = await medir(db);
    const decisao = decidirReindex(antes, Date.now());
    let depois: TamanhoDaTabela[] | null = null;
    if (decisao.reindexar) {
      for (const t of TABELAS_DO_REINDEX) await db.query(`reindex table concurrently public.${t}`);
      depois = await medir(db);
    }
    const resultado = {
      em: new Date().toISOString(),
      antes,
      razoes: decisao.razoes,
      acima: decisao.acima,
      emAtendimento: decisao.emAtendimento,
      reindexou: decisao.reindexar,
      depois,
      razoesDepois: depois ? decidirReindex(depois, Date.now()).razoes : null,
    };
    console.log(`reindex: ${JSON.stringify(resultado)}`);
    if (decisao.acima.length > 0 && decisao.emAtendimento)
      console.log("reindex: acima de 5 vezes, mas no horário de atendimento; rode fora dele.");
    fs.mkdirSync("test-results", { recursive: true });
    fs.writeFileSync("test-results/reindex.json", JSON.stringify(resultado, null, 2));
  } finally {
    await db.end();
  }
});
