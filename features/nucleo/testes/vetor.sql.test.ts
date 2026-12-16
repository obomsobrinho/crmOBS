// T3-00 smoke: insert and query a vector(1536) when the test Postgres has pgvector.
import { afterAll, describe, expect, it } from "vitest";
import { novoPool, verificarVetor, URL_DE_TESTE } from "./banco";

const TEM_VETOR = await verificarVetor();
const pool = URL_DE_TESTE ? novoPool() : null;

afterAll(async () => {
  await pool?.end();
});

describe.skipIf(!TEM_VETOR)("T3-00 pgvector smoke", () => {
  it("inserts and queries a vector(1536) by cosine distance", async () => {
    const vetor = `[${Array.from({ length: 1536 }, (_, i) => (i === 0 ? "1" : "0")).join(",")}]`;
    // The extension lives in the `extensions` schema (as in production): type and operator are
    // schema qualified, the way the core functions with an empty search_path must write them.
    await pool!.query("create temp table vetor_smoke (embedding extensions.vector(1536))");
    await pool!.query("insert into vetor_smoke values ($1::extensions.vector)", [vetor]);
    const { rows } = await pool!.query<{ d: number }>(
      "select embedding operator(extensions.<=>) $1::extensions.vector as d from vetor_smoke",
      [vetor],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].d).toBeCloseTo(0, 5);
  });
});
