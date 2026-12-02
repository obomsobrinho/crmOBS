import { test, expect } from "@playwright/test";
import {
  atrasoDaParte,
  camposDaLinha,
  MAXIMO_DE_PARTES,
  partesDaVarianteN,
  quantasVariantes,
  tempoMaximoDaSequencia,
  type LinhaDaParte,
  camposDaSequencia,
  chaveDoCabecalho,
  faltasDoLead,
  linkParaBaixar,
  mimeConfere,
  partesDaVariante,
  partesParaLead,
  problemasDaSequencia,
  textoGravado,
  type ParteDaSequencia,
} from "../features/campanhas/sequencia";
import { lerLinhas } from "../features/campanhas/planilha-de-leads";

// A SEQUÊNCIA DA CAMPANHA (27/11/2026, entrega 3 de docs/plano-agentes-por-campanha.md).
// Regras puras: ordem, variante antiga como uma parte, campos da lista no texto, no link e
// no nome do arquivo, lead fora da fila com campo vazio, link do Drive, texto gravado.

const MANHA = Date.parse("2026-11-27T13:00:00Z"); // 10h em São Paulo

const CHALES: ParteDaSequencia[] = [
  { tipo: "texto", texto: "{saudacao}, {empresa}! Vi {destaque}." },
  { tipo: "documento", origem: "link", link: "{pdf}", nome_arquivo: "Prévia do site - {empresa_curta}.pdf", mime: "application/pdf" },
  { tipo: "texto", texto: "Posso te mostrar como fica no celular?" },
];

test.describe("Sequência da campanha (features/campanhas/sequencia.ts)", () => {
  test("campanha antiga sem partes manda o texto da variante como uma parte", () => {
    expect(partesDaVariante([], "Oi, {empresa}!")).toEqual([{ tipo: "texto", texto: "Oi, {empresa}!" }]);
    expect(partesDaVariante([], "  ")).toEqual([]);
    expect(partesDaVariante(CHALES, "ignorado")).toBe(CHALES);
  });

  test("cabeçalho vira chave de campo", () => {
    expect(chaveDoCabecalho("Destaque do Site")).toBe("destaque_do_site");
    expect(chaveDoCabecalho(" Prévia (PDF) ")).toBe("previa_pdf");
  });

  test("campos usados: texto, link e nome do arquivo; empresa e saudação são do código", () => {
    expect(camposDaSequencia(CHALES).sort()).toEqual(["destaque", "empresa_curta", "pdf"]);
  });

  test("campo vazio ou ausente deixa o lead fora da fila", () => {
    expect(faltasDoLead(CHALES, { destaque: "a piscina", pdf: "https://x.test/a.pdf", empresa_curta: "Toscana" })).toEqual([]);
    expect(faltasDoLead(CHALES, { destaque: " ", pdf: "https://x.test/a.pdf" }).sort()).toEqual(["destaque", "empresa_curta"]);
  });

  test("problemas: vazia, sem {empresa}, campo que a lista não tem, arquivo sem link", () => {
    expect(problemasDaSequencia([], [])).toEqual(["A sequência está vazia"]);
    expect(problemasDaSequencia(CHALES, ["destaque", "pdf", "empresa_curta"])).toEqual([]);
    expect(problemasDaSequencia(CHALES, ["destaque", "pdf"])).toEqual(["Campo desconhecido: {empresa_curta}"]);
    expect(problemasDaSequencia([{ tipo: "texto", texto: "Oi!" }, { tipo: "imagem", origem: "link", link: " " }], [])).toEqual([
      "Use {empresa} ou um campo da lista em algum texto",
      "Há um arquivo sem link",
    ]);
  });

  test("o link do Google Drive vira download direto; outros seguem; só http(s)", () => {
    expect(linkParaBaixar("https://drive.google.com/file/d/1AbC-d_9/view?usp=sharing")).toBe("https://drive.google.com/uc?export=download&id=1AbC-d_9");
    expect(linkParaBaixar("https://drive.google.com/open?id=XyZ")).toBe("https://drive.google.com/uc?export=download&id=XyZ");
    expect(linkParaBaixar("https://site.test/a.pdf")).toBe("https://site.test/a.pdf");
    expect(linkParaBaixar("javascript:alert(1)")).toBeNull();
    expect(linkParaBaixar("não é link")).toBeNull();
  });

  test("partes prontas para o lead, na ordem, e o texto gravado com a marca do arquivo", () => {
    const lead = {
      empresa: "Chalés da Toscana",
      campos: { destaque: "a vista da Pedra Menina", pdf: "https://drive.google.com/file/d/ID1/view", empresa_curta: "Toscana" },
    };
    const prontas = partesParaLead(CHALES, lead, MANHA);
    expect(prontas.map((p) => p.tipo)).toEqual(["texto", "documento", "texto"]);
    expect(prontas[0]).toEqual({ tipo: "texto", texto: "Bom dia, Chalés da Toscana! Vi a vista da Pedra Menina." });
    expect(prontas[1]).toMatchObject({ link: "https://drive.google.com/uc?export=download&id=ID1", nome: "Prévia do site - Toscana.pdf" });
    expect(textoGravado(prontas)).toBe(
      "Bom dia, Chalés da Toscana! Vi a vista da Pedra Menina.\n\n[documento: Prévia do site - Toscana.pdf]\n\nPosso te mostrar como fica no celular?",
    );
    // {empresa} no nome do arquivo também troca (teste do dono, 01/12/2026: saiu "{empresa}" literal).
    const comEmpresa = partesParaLead([{ ...CHALES[1], nome_arquivo: "Prévia do site - {empresa}.pdf" }], lead, MANHA);
    expect(comEmpresa[0]).toMatchObject({ nome: "Prévia do site - Chalés da Toscana.pdf" });
    // Nenhuma linha de saída automática (27/11/2026).
    expect(textoGravado(prontas)).not.toContain("não mando mais");
  });

  test("o tipo baixado tem de conferir com a parte", () => {
    expect(mimeConfere("documento", "application/pdf")).toBe(true);
    expect(mimeConfere("documento", "text/html; charset=utf-8")).toBe(false);
    expect(mimeConfere("imagem", "image/jpeg")).toBe(true);
    expect(mimeConfere("video", "image/jpeg")).toBe(false);
    expect(mimeConfere("audio", null)).toBe(false);
  });

  test("variantes, ordem e fallback para o texto antigo, por variante", () => {
    const linhas: LinhaDaParte[] = [
      { variante: 1, ordem: 1, tipo: "texto", texto: "B2 {empresa}" },
      { variante: 0, ordem: 0, tipo: "texto", texto: "A1 {empresa}" },
      { variante: 1, ordem: 0, tipo: "texto", texto: "B1 {empresa}" },
    ];
    expect(quantasVariantes(linhas, ["x", "y", "z"])).toBe(2);
    expect(quantasVariantes([], ["x", "y", "z"])).toBe(3);
    expect(partesDaVarianteN(linhas, 1, []).map((p) => p.texto)).toEqual(["B1 {empresa}", "B2 {empresa}"]);
    expect(partesDaVarianteN([], 1, ["a", "b"])).toEqual([{ tipo: "texto", texto: "b" }]);
  });

  test("tempo: 3 a 8 s de digitando por parte; a sequência máxima cabe no tick", () => {
    expect(atrasoDaParte(0)).toBe(3_000);
    expect(atrasoDaParte(1)).toBe(8_000);
    const pior: ParteDaSequencia[] = Array.from({ length: MAXIMO_DE_PARTES }, (_, i) => (i % 2 ? { tipo: "documento", origem: "link", link: "x" } : { tipo: "texto", texto: "t" }));
    expect(tempoMaximoDaSequencia(pior)).toBeLessThanOrEqual(105_000);
  });

  test("campos da linha: só texto", () => {
    expect(camposDaLinha({ destaque: "piscina", n: 3, x: null })).toEqual({ destaque: "piscina" });
    expect(camposDaLinha(null)).toEqual({});
    expect(camposDaLinha([1])).toEqual({});
  });
});

test("planilha: toda coluna com cabeçalho vira campo do lead, só as preenchidas", () => {
  const linhas = [
    ["(32) 99999-0001", "Chalés da Toscana", "a vista da Pedra Menina", "https://drive.google.com/file/d/ID1/view"],
    ["(32) 99999-0002", "Pousada Sol", "", "https://x.test/b.pdf"],
  ];
  const cab = ["Celular", "Empresa", "Destaque", "PDF da prévia"];
  const r = lerLinhas(linhas, { telefone: 0, nome: 1 }, 2, cab);
  expect(r.validas[0].campos).toEqual({ celular: "(32) 99999-0001", empresa: "Chalés da Toscana", destaque: "a vista da Pedra Menina", pdf_da_previa: "https://drive.google.com/file/d/ID1/view" });
  expect(r.validas[1].campos.destaque).toBeUndefined();
  // Sem cabeçalho, nenhum campo.
  expect(lerLinhas(linhas, { telefone: 0 }, 1).validas[0].campos).toEqual({});
});
