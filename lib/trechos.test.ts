import { describe, expect, it } from "vitest";
import { dividirPorAssunto, juntarTrechos, MAX_TRECHOS, TAMANHO_DO_TRECHO } from "./trechos";

const FAQ = `# Loja: perguntas

Texto de abertura.

## Entrega em casa?
Entrega no centro, taxa de R$ 8.

## Aceita cartão?
Aceita débito e crédito.`;

describe("dividirPorAssunto", () => {
  it("a pergunta fica com a resposta dela, e cada trecho diz documento e assunto", () => {
    expect(dividirPorAssunto(FAQ, "loja-perguntas.md")).toEqual([
      "Documento: loja-perguntas. Assunto: Loja: perguntas\nTexto de abertura.",
      "Documento: loja-perguntas. Assunto: Loja: perguntas > Entrega em casa?\nEntrega no centro, taxa de R$ 8.",
      "Documento: loja-perguntas. Assunto: Loja: perguntas > Aceita cartão?\nAceita débito e crédito.",
    ]);
  });

  it("título sem corpo não some, a não ser que tenha assunto abaixo dele", () => {
    const t = dividirPorAssunto("# A\n## B\ntexto\n## C\n# D", "x.txt");
    expect(t.map((x) => x.split("Assunto: ")[1])).toEqual(["A > B\ntexto", "A > C", "D"]);
  });

  it("assunto comprido é cortado em parágrafo ou frase, nunca no meio da palavra, e nada se perde", () => {
    const frase = "Esta frase tem exatamente um assunto e termina aqui.";
    const texto = Array.from({ length: 60 }, (_, i) => `${i} ${frase}`).join(" ");
    const t = dividirPorAssunto(`# Regras\n${texto}`, "regras.pdf");
    expect(t.length).toBeGreaterThan(1);
    const corpos = t.map((x) => x.slice(x.indexOf("\n") + 1));
    for (const c of corpos) {
      expect(c.length).toBeLessThanOrEqual(TAMANHO_DO_TRECHO);
      expect(c.endsWith("aqui.")).toBe(true);
    }
    expect(corpos.join(" ")).toBe(texto);
  });

  it("texto sem espaço nenhum também cabe no tamanho", () => {
    const t = dividirPorAssunto("x".repeat(2500), "x.txt");
    expect(t).toHaveLength(3);
  });

  it("muitos assuntos curtos são juntados com os vizinhos; grande demais passa do limite para ser recusado", () => {
    const curtos = Array.from({ length: 600 }, (_, i) => `## Pergunta ${i}?\nResposta ${i}.`).join("\n");
    const t = dividirPorAssunto(curtos, "faq.md");
    expect(t.length).toBeLessThan(MAX_TRECHOS);
    expect(t.join("\n")).toContain("Pergunta 599?\nResposta 599.");
    const enorme = dividirPorAssunto("palavra ".repeat(70_000), "livro.txt");
    expect(enorme.length).toBeGreaterThan(MAX_TRECHOS);
  });

  it("vazio não vira trecho", () => {
    expect(dividirPorAssunto(" \n\n ", "x.txt")).toEqual([]);
  });
});

describe("juntarTrechos", () => {
  it("tira o pedaço que o corte antigo repetia e deixa o novo inteiro", () => {
    const a = "Primeira parte do texto. Este pedaço se repete nos dois.";
    const b = "Este pedaço se repete nos dois. E segue o resto.";
    expect(juntarTrechos([a, b])).toBe("Primeira parte do texto. Este pedaço se repete nos dois. E segue o resto.");
    expect(juntarTrechos(["Documento: a.\num", "Documento: a.\ndois"])).toBe("Documento: a.\num\n\nDocumento: a.\ndois");
  });
});
