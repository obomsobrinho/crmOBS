// R4 of docs/plano-nucleo-restante.md: replacing the chunks of a document and the two readings of the base.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dividirPorAssunto } from "../../../lib/trechos";
import { baseInteira, LIMITE_DA_BASE_PEQUENA } from "../regras/conhecimento";
import { buscarConhecimento, lerConhecimento } from "../server/conhecimento";
import type { Rpc } from "../server/dados";
import { criarEmpresa, novoPool, URL_DE_TESTE, verificarVetor } from "./banco";

const TEM_VETOR = await verificarVetor();
const pool = URL_DE_TESTE ? novoPool() : null;
afterAll(async () => {
  await pool?.end();
});

/** A unit vector on one axis: distance 0 to itself, 1 to any other. */
const eixo = (n: number) => `[${Array.from({ length: 1536 }, (_, i) => (i === n ? 1 : 0)).join(",")}]`;

describe.skipIf(!URL_DE_TESTE)("knowledge base in SQL", () => {
  let empresa = "";
  let outra = "";
  let padrao = "";
  let campanha = "";
  const rpc: Rpc = async (fn, args) => {
    const nomes = Object.keys(args);
    const { rows } = await pool!.query(
      `select * from public.${fn}(${nomes.map((n, i) => `${n} => $${i + 1}`).join(", ")})`,
      nomes.map((n) => (n === "p_trechos" ? JSON.stringify(args[n]) : args[n])),
    );
    return fn === "nucleo_conhecimento_buscar" ? rows : rows[0]?.[fn];
  };
  const documento = async (client: string, titulo: string, texto: string, todos = true) => {
    const { rows } = await pool!.query<{ id: string }>(
      "insert into public.knowledge_documents (client_id, title, todos_os_agentes) values ($1, $2, $3) returning id",
      [client, titulo, todos],
    );
    const trechos = dividirPorAssunto(texto, titulo).map((t, i) => ({ texto: t, vetor: eixo(i) }));
    await rpc("trocar_trechos_do_documento", { p_client_id: client, p_documento_id: rows[0].id, p_trechos: trechos });
    return rows[0].id;
  };
  const semVetor = async () => null;

  beforeAll(async () => {
    empresa = await criarEmpresa(pool!, "conhecimento");
    outra = await criarEmpresa(pool!, "conhecimento-outra");
    const agente = async (p: boolean) =>
      (await pool!.query<{ id: string }>("insert into public.agentes (client_id, padrao) values ($1, $2) returning id", [empresa, p])).rows[0].id;
    padrao = await agente(true);
    campanha = await agente(false);
    await documento(empresa, "loja.md", "# Loja\n## Entrega\nEntregamos no centro.\n## Cartão\nNão aceitamos cheque, só cartão.\n## Horário\nAbrimos às 9h.");
    const restrito = await documento(empresa, "campanha.md", "# Campanha\nCupom especial de aniversário.", false);
    await pool!.query("insert into public.knowledge_documento_agentes (client_id, documento_id, agente_id) values ($1, $2, $3)", [empresa, restrito, campanha]);
    await documento(outra, "alheio.md", "# Segredo\nEntrega da outra empresa.");
  });

  it("replaces the chunks at once: status, count, and nothing of the old version", async () => {
    const id = await documento(outra, "tabela.md", "# A\num\n# B\ndois\n# C\ntres");
    await rpc("trocar_trechos_do_documento", { p_client_id: outra, p_documento_id: id, p_trechos: [{ texto: "novo", vetor: eixo(1) }] });
    const { rows } = await pool!.query("select content from public.knowledge_chunks where document_id = $1", [id]);
    expect(rows).toEqual([{ content: "novo" }]);
    const doc = await pool!.query("select status, chunk_count from public.knowledge_documents where id = $1", [id]);
    expect(doc.rows[0]).toEqual({ status: "ready", chunk_count: 1 });
  });

  it("a failure in the middle keeps the old chunks; another company's document is refused", async () => {
    const id = await documento(outra, "preco.md", "# Preço\nvelho");
    // The second chunk has no text: the insert fails after the delete.
    await expect(
      rpc("trocar_trechos_do_documento", { p_client_id: outra, p_documento_id: id, p_trechos: [{ texto: "novo", vetor: eixo(0) }, { vetor: eixo(1) }] }),
    ).rejects.toThrow();
    await expect(rpc("trocar_trechos_do_documento", { p_client_id: outra, p_documento_id: id, p_trechos: [] })).rejects.toThrow();
    await expect(
      rpc("trocar_trechos_do_documento", { p_client_id: empresa, p_documento_id: id, p_trechos: [{ texto: "x", vetor: eixo(0) }] }),
    ).rejects.toThrow("documento nao encontrado");
    const { rows } = await pool!.query<{ content: string }>("select content from public.knowledge_chunks where document_id = $1", [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].content).toContain("velho");
  });

  it("a small base comes whole, without the document of another agent and without another company", async () => {
    const doPadrao = await lerConhecimento(rpc, semVetor, { clientId: empresa, agenteId: null, pergunta: "oi" });
    expect(doPadrao.modo).toBe("inteiro");
    expect(doPadrao.bloco).toContain("Entregamos no centro.");
    expect(doPadrao.bloco).toContain("Abrimos às 9h.");
    expect(doPadrao.bloco).toContain("use chamar_pessoa");
    expect(doPadrao.bloco).not.toContain("Cupom");
    expect(doPadrao.bloco).not.toContain("outra empresa");
    const mesmo = await lerConhecimento(rpc, semVetor, { clientId: empresa, agenteId: padrao, pergunta: "oi" });
    expect(mesmo.bloco).toBe(doPadrao.bloco);
    const daCampanha = await lerConhecimento(rpc, semVetor, { clientId: empresa, agenteId: campanha, pergunta: "oi" });
    expect(daCampanha.bloco).toContain("Cupom");
  });

  it("over the limit the documents do not travel and the turn searches", async () => {
    const base = await rpc("nucleo_conhecimento_inteiro", { p_client_id: empresa, p_agente_id: null, p_limite: 10 });
    expect(base).toMatchObject({ documentos: null });
    expect(baseInteira(base as never)).toBeNull();
    const grande = await criarEmpresa(pool!, "conhecimento-grande");
    await documento(grande, "livro.txt", `# Estacionamento\nTem vaga na rua de trás.\n# Resto\n${"frase qualquer de enchimento. ".repeat(LIMITE_DA_BASE_PEQUENA / 25)}`);
    const r = await lerConhecimento(rpc, semVetor, { clientId: grande, agenteId: null, pergunta: "tem estacionamento?" });
    expect(r.modo).toBe("busca");
    expect(r.textos[0]).toContain("Tem vaga na rua de trás.");
  });

  it("with the embedding down it finds by word, with or without accent", async () => {
    for (const pergunta of ["aceita cartao?", "vocês aceitam CARTÃO"]) {
      const r = await buscarConhecimento(rpc, semVetor, { clientId: empresa, agenteId: null, pergunta });
      expect(r.textos[0]).toContain("só cartão");
    }
    const nada = await buscarConhecimento(rpc, semVetor, { clientId: empresa, agenteId: null, pergunta: "não, você já..." });
    expect(nada).toMatchObject({ textos: [], bloco: null });
    const restrito = await buscarConhecimento(rpc, semVetor, { clientId: empresa, agenteId: null, pergunta: "cupom" });
    expect(restrito.textos).toEqual([]);
  });

  it.skipIf(!TEM_VETOR)("meaning and word together: what is good in both comes first", async () => {
    // Axis 1 is the "Cartão" chunk of loja.md, axis 2 the "Horário" one.
    const r = (await rpc("nucleo_conhecimento_buscar", {
      p_client_id: empresa, p_pergunta: "cartao", p_embedding: eixo(1), p_agente_id: null, p_quantos: 5,
    })) as { trecho: string; similaridade: number; pos_sentido: number; pos_palavra: number | null }[];
    expect(r[0].trecho).toContain("só cartão");
    expect(r[0]).toMatchObject({ pos_sentido: 1, pos_palavra: 1 });
    expect(r[0].similaridade).toBeCloseTo(1, 5);
    expect(r).toHaveLength(3);
    const soSentido = await buscarConhecimento(rpc, async () => eixo(2), { clientId: empresa, agenteId: null, pergunta: "???" });
    expect(soSentido.textos[0]).toContain("Abrimos às 9h.");
  });

  it("the switch is off by default and the functions are closed to the browser", async () => {
    const { rows } = await pool!.query("select nucleo_conhecimento_novo as novo from public.clients where id = $1", [empresa]);
    expect(rows[0].novo).toBe(false);
    const abertas = await pool!.query(
      `select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace
         and (p.proname like 'nucleo_conhecimento%' or p.proname in ('trocar_trechos_do_documento', 'nucleo_documentos_do_agente'))
         and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`,
    );
    expect(abertas.rows).toEqual([]);
  });
});
