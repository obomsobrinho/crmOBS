// The owner panel list, `nucleo_admin_execucoes` (spec 15.3): tenant scope, keyset by (inicio, id)
// and the conversation filter.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";

type Linha = {
  id: string;
  phone: string;
  inicio: string;
  passos: { ordem: number; tipo: string; ms: number | null; resumo?: { memoriaIds?: number[] } }[];
  envios: { parte: number; estado: string; conteudo: string }[];
};

describe.skipIf(!URL_DE_TESTE)("nucleo_admin_execucoes", () => {
  const pool = novoPool();
  const FONE = "5500900000001";
  const OUTRO = "5500900000002";
  let empresa = "";
  let vizinha = "";

  // `inicio` as text: a JS Date would drop the microseconds the cursor needs.
  const listar = async (cliente: string, conversa: string | null = null, antes: Linha | null = null) =>
    (
      await pool.query<Linha>(
        "select id, phone, inicio::text as inicio, passos, envios from public.nucleo_admin_execucoes($1, $2, $3, $4)",
        [cliente, conversa, antes?.inicio ?? null, antes?.id ?? null],
      )
    ).rows;

  const semear = (cliente: string, phone: string, inicio: string, n = 1) =>
    pool.query<{ id: string }>(
      `insert into public.nucleo_execucoes (client_id, phone, rodada_id, motor_versao, modo, inicio)
       select $1, $2, gen_random_uuid(), 'teste', 'real', $3::timestamptz from generate_series(1, $4) returning id`,
      [cliente, phone, inicio, n],
    );

  beforeAll(async () => {
    empresa = await criarEmpresa(pool, "painel");
    vizinha = await criarEmpresa(pool, "painel-vizinha");
    for (let i = 0; i < 9; i++) await semear(empresa, FONE, `2026-12-10T10:0${i}:00.000001Z`);
    // Five at the very same instant: the page boundary falls inside them.
    await semear(empresa, OUTRO, "2026-12-10T09:00:00.123456Z", 5);
    await semear(vizinha, FONE, "2026-12-10T11:00:00Z", 3);
  });
  afterAll(() => pool.end());

  it("walks one company only, 10 at a time, newest first, without repeating or skipping", async () => {
    const primeira = await listar(empresa);
    expect(primeira).toHaveLength(10);
    const segunda = await listar(empresa, null, primeira[9]);
    expect(segunda).toHaveLength(4);
    const todas = [...primeira, ...segunda];
    const { rows } = await pool.query<{ id: string }>(
      "select id from public.nucleo_execucoes where client_id = $1 order by inicio desc, id desc",
      [empresa],
    );
    expect(todas.map((l) => l.id)).toEqual(rows.map((l) => l.id));
    expect(await listar(vizinha)).toHaveLength(3);
  });

  it("filters by the conversation of an execution, never of another company", async () => {
    const todas = await listar(empresa);
    const referencia = todas.find((l) => l.phone === FONE)!;
    const daConversa = await listar(empresa, referencia.id);
    expect(daConversa).toHaveLength(9);
    expect(daConversa.every((l) => l.phone === FONE)).toBe(true);
    // The same phone exists in the neighbour: its execution id opens nothing here.
    const [alheia] = await listar(vizinha);
    expect(await listar(empresa, alheia.id)).toEqual([]);
  });

  it("brings each execution's steps in order and its sends", async () => {
    const [{ id }] = await listar(vizinha);
    await pool.query("select public.nucleo_passo($1, 'contexto', '{}'::jsonb)", [id]);
    await pool.query("select public.nucleo_passo($1, 'modelo', '{\"action\":\"none\"}'::jsonb, 1500)", [id]);
    await pool.query(
      `insert into public.nucleo_saida (client_id, phone, execucao_id, rodada_id, parte, tipo, conteudo)
       values ($1, $2, $3, gen_random_uuid(), 0, 'texto', 'oi')`,
      [vizinha, FONE, id],
    );
    const [linha] = await listar(vizinha);
    expect(linha.passos.map((p) => [p.ordem, p.tipo, p.ms])).toEqual([
      [0, "contexto", null],
      [1, "modelo", 1500],
    ]);
    expect(linha.envios.map((s) => [s.parte, s.estado, s.conteudo])).toEqual([[0, "pendente", "oi"]]);
  });

  it("T3-25 contexto step carries the memory ids; consolidações walk one company and phone only", async () => {
    const [{ id }] = await listar(vizinha);
    await pool.query("select public.nucleo_passo($1, 'contexto', '{\"resumoId\":9,\"memoriaIds\":[3,5],\"pendenciaIds\":[4]}'::jsonb)", [id]);
    const [linha] = await listar(vizinha);
    const passoMemoria = linha.passos.find((p) => p.resumo?.memoriaIds);
    expect(passoMemoria?.resumo?.memoriaIds).toEqual([3, 5]);
    await pool.query(
      "insert into public.nucleo_consolidacoes (client_id, phone, estado, tokens_entrada, custo_usd, modo, tentativas) values ($1,$2,'falhou',100,0.001,'observa',2), ($1,$2,'feita',120,0.002,'observa',1)",
      [empresa, FONE],
    );
    await pool.query(
      "insert into public.nucleo_consolidacoes (client_id, phone, estado, modo) values ($1,$2,'feita','observa')",
      [vizinha, FONE],
    );
    const daEmpresa = (
      await pool.query<{ estado: string; tentativas: number }>(
        "select estado, tentativas from public.nucleo_admin_consolidacoes($1, $2)",
        [empresa, FONE],
      )
    ).rows;
    expect(daEmpresa.map((r) => r.estado)).toEqual(["feita", "falhou"]);
    const daVizinha = (
      await pool.query<{ estado: string }>("select estado from public.nucleo_admin_consolidacoes($1, $2)", [vizinha, FONE])
    ).rows;
    expect(daVizinha).toHaveLength(1);
    const outroFone = (
      await pool.query<{ id: number }>("select id from public.nucleo_admin_consolidacoes($1, $2)", [empresa, OUTRO])
    ).rows;
    expect(outroFone).toEqual([]);
  });

  it("only service_role runs it", async () => {
    const { rows } = await pool.query(
      `select has_function_privilege(r, 'public.nucleo_admin_execucoes(uuid, uuid, timestamptz, uuid)', 'execute') as pode
         from unnest(array['anon', 'authenticated', 'service_role']) r`,
    );
    expect(rows.map((l) => l.pode)).toEqual([false, false, true]);
  });
});
