import { afterAll, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";

describe.skipIf(!URL_DE_TESTE)("SQL test harness", () => {
  const pool = novoPool();
  afterAll(() => pool.end());

  it("has the Supabase roles, auth.uid() and the stub tables", async () => {
    const id = await criarEmpresa(pool, "harness");
    const { rows } = await pool.query(
      "select (select count(*) from public.clients where id = $1)::int as n, auth.uid() as uid",
      [id],
    );
    expect(rows[0]).toEqual({ n: 1, uid: null });
  });
});
