// Reads the legal pages' text (`termos-de-uso.ts`, `politica-de-privacidade.ts`) into
// blocks the page draws. Pure, no I/O. It knows ONLY the markdown those two files use:
// `# ` title, `## ` section, paragraphs, `- ` lists, `|` tables (header, `---` line,
// rows), and inline `**bold**` and `[text](href)`. Anything else stays plain text, so a
// new construct shows up as raw characters on the page instead of disappearing.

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

/** The plain text of a piece list (for tests and labels). */
export function textoDe(trechos: Trecho[]): string {
  return trechos.map((t) => t.texto).join("");
}
