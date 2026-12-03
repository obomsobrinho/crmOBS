// Reads the legal pages' text (`termos-de-uso.ts`, `politica-de-privacidade.ts`) into
// blocks the page draws. Pure, no I/O. It knows ONLY the markdown those two files use:
// `# ` title, `## ` section, paragraphs, `- ` lists, `|` tables (header, `---` line,
// rows), and inline `**bold**` and `[text](href)`. Anything else stays plain text, so a
// new construct shows up as raw characters on the page instead of disappearing.

import { dataLongaSP } from "@/lib/fuso";
import { TERMOS_VERSAO } from "@/features/legal/versao";

/** Where each text says its update date; filled from the accepted version (`comDataDaVersao`). */
export const MARCA_DA_ATUALIZACAO = "{{ATUALIZACAO}}";

/**
 * The text with its "Última atualização" taken from TERMOS_VERSAO, in long form
 * ("03 de dezembro de 2026"): the date on the page and the version a signup accepts
 * never diverge.
 */
export function comDataDaVersao(texto: string, versao: string = TERMOS_VERSAO): string {
  // Noon in Sao Paulo: a bare "AAAA-MM-DD" is UTC midnight, the day before in SP.
  return texto.replaceAll(MARCA_DA_ATUALIZACAO, dataLongaSP(`${versao}T12:00:00-03:00`));
}

export interface Trecho {
  texto: string;
  negrito?: true;
  link?: string;
}

export type Bloco =
  | { tipo: "titulo"; texto: string }
  | { tipo: "secao"; texto: string }
  | { tipo: "paragrafo"; trechos: Trecho[] }
  | { tipo: "lista"; itens: Trecho[][] }
  | { tipo: "tabela"; cabecalho: Trecho[][]; linhas: Trecho[][][] };

const INLINE = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

/** Splits one line into plain, bold and link pieces. */
export function lerTrechos(linha: string): Trecho[] {
  const trechos: Trecho[] = [];
  let desde = 0;
  for (const m of linha.matchAll(INLINE)) {
    if (m.index > desde) trechos.push({ texto: linha.slice(desde, m.index) });
    if (m[1] !== undefined) trechos.push({ texto: m[1], negrito: true });
    else trechos.push({ texto: m[2]!, link: m[3]! });
    desde = m.index + m[0].length;
  }
  if (desde < linha.length) trechos.push({ texto: linha.slice(desde) });
  return trechos;
}

function celulas(linha: string): string[] {
  return linha
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

const SEPARADOR_DA_TABELA = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/;

/** The whole text, in blocks, in order. */
export function lerDocumento(markdown: string): Bloco[] {
  const blocos: Bloco[] = [];
  const linhas = markdown.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  while (i < linhas.length) {
    const linha = linhas[i]!;
    if (linha.trim() === "") {
      i++;
      continue;
    }
    if (linha.startsWith("# ")) {
      blocos.push({ tipo: "titulo", texto: linha.slice(2).trim() });
      i++;
      continue;
    }
    if (linha.startsWith("## ")) {
      blocos.push({ tipo: "secao", texto: linha.slice(3).trim() });
      i++;
      continue;
    }
    if (linha.startsWith("- ")) {
      const itens: Trecho[][] = [];
      while (i < linhas.length && linhas[i]!.startsWith("- ")) {
        itens.push(lerTrechos(linhas[i]!.slice(2).trim()));
        i++;
      }
      blocos.push({ tipo: "lista", itens });
      continue;
    }
    if (linha.startsWith("|") && SEPARADOR_DA_TABELA.test(linhas[i + 1]?.trim() ?? "")) {
      const cabecalho = celulas(linha).map(lerTrechos);
      i += 2;
      const corpo: Trecho[][][] = [];
      while (i < linhas.length && linhas[i]!.startsWith("|")) {
        corpo.push(celulas(linhas[i]!).map(lerTrechos));
        i++;
      }
      blocos.push({ tipo: "tabela", cabecalho, linhas: corpo });
      continue;
    }
    // Paragraph: the following lines up to a blank line or another block.
    const partes = [linha.trim()];
    i++;
    while (
      i < linhas.length &&
      linhas[i]!.trim() !== "" &&
      !/^(#{1,2} |- |\|)/.test(linhas[i]!)
    ) {
      partes.push(linhas[i]!.trim());
      i++;
    }
    blocos.push({ tipo: "paragrafo", trechos: lerTrechos(partes.join(" ")) });
  }
  return blocos;
}

/** One section of the summary: the anchor of its heading and its text. */
export interface Secao {
  id: string;
  texto: string;
}

/** The reading page's parts: what goes in its header and what goes on the sheet. */
export interface PartesDoDocumento {
  titulo: string;
  /** The "Última atualização" line right after the title, shown in the header. */
  atualizacao: Trecho[] | null;
  /** Everything else, in order, for the sheet. */
  corpo: Bloco[];
  /** The `## ` sections, in order; the n-th one's heading gets `secoes[n].id`. */
  secoes: Secao[];
}

const ATUALIZACAO = /^última atualização/i;

/** Anchor of the n-th section (0-based), the same in the summary and on the heading. */
export const idDaSecao = (n: number) => `secao-${n + 1}`;

/** Splits the text into the reading page's header, sheet and summary. No text changes. */
export function partesDoDocumento(markdown: string): PartesDoDocumento {
  const blocos = lerDocumento(markdown);
  let titulo = "";
  let atualizacao: Trecho[] | null = null;
  let i = 0;
  const primeiro = blocos[0];
  if (primeiro?.tipo === "titulo") {
    titulo = primeiro.texto;
    i++;
  }
  const seguinte = blocos[i];
  if (seguinte?.tipo === "paragrafo" && ATUALIZACAO.test(textoDe(seguinte.trechos))) {
    atualizacao = seguinte.trechos;
    i++;
  }
  const corpo = blocos.slice(i);
  const secoes = corpo
    .filter((b): b is Extract<Bloco, { tipo: "secao" }> => b.tipo === "secao")
    .map((b, n) => ({ id: idDaSecao(n), texto: b.texto }));
  return { titulo, atualizacao, corpo, secoes };
}

/** The plain text of a piece list (for tests and labels). */
export function textoDe(trechos: Trecho[]): string {
  return trechos.map((t) => t.texto).join("");
}
