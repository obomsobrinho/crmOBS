// Knowledge questions (T3B-22) converted from the owner's approved sheet. PURE: no I/O.
// `planilha.ts` reads the `perguntas` tab (columns A to E) and writes the JSON lines; this module only
// turns rows into questions. Real rows live only in `features/nucleo/testes/bancada/dados-reais/` (gitignored, B7).

/** One approved knowledge question. `documento: null` says the answer is in no document. */
export type PerguntaDeConhecimento = {
  /** `obs-l<Excel row>`: the sheet row number, two digits. */
  id: string;
  empresa: "obs";
  pergunta: string;
  respostaEsperada: string;
  documento: string | null;
  /** `fora` = not in the documents (the sheet says `nao`). */
  estilo: "formal" | "zap" | "fora";
};

/** One sheet row (columns A to E) with its Excel row number. Column F (revision note) is never converted. */
export type LinhaDePergunta = {
  linha: number;
  pergunta: string;
  respostaEsperada: string;
  documento: string;
  estilo: string;
  aprovada: string;
};

const MARCADOR_FORA = "(não está nos documentos)";

/**
 * The `perguntas` rows become knowledge questions. A fully empty row is ignored. `sim` converts;
 * `não`/`nao` is skipped and counted as refused, with no further validation. Empty question, answer
 * or document, an invalid style, a style/document mismatch, a duplicate approved question or any
 * other approved value is an error naming the Excel row: nothing is converted (never a guess).
 * The question text is kept as written (typos and missing accents included), only trimmed at the edges.
 */
export function perguntasDaPlanilha(
  linhas: LinhaDePergunta[],
): { ok: true; perguntas: PerguntaDeConhecimento[]; recusadas: number } | { ok: false; erros: string[] } {
  const perguntas: PerguntaDeConhecimento[] = [];
  const erros: string[] = [];
  const primeiraDaPergunta = new Map<string, number>();
  let recusadas = 0;

  for (const l of linhas) {
    const n = l.linha;
    const pergunta = l.pergunta.trim();
    const resposta = l.respostaEsperada.trim();
    const documento = l.documento.trim();
    const estiloCru = l.estilo.trim().toLowerCase();
    const aprovada = l.aprovada.trim().toLowerCase();

    if (!pergunta && !resposta && !documento && !estiloCru && !aprovada) continue;

    if (aprovada === "não" || aprovada === "nao") {
      recusadas++;
      continue;
    }
    if (aprovada !== "sim") {
      erros.push(`linha ${n}: aprovada deve ser sim, não ou nao, recebi "${l.aprovada.trim()}"`);
      continue;
    }

    const antes = erros.length;
    if (!pergunta) erros.push(`linha ${n}: pergunta vazia`);
    const semMarcador = resposta.endsWith(MARCADOR_FORA) ? resposta.slice(0, -MARCADOR_FORA.length).trimEnd() : resposta;
    if (!semMarcador) erros.push(`linha ${n}: resposta esperada vazia`);
    const estiloValido = estiloCru === "formal" || estiloCru === "zap" || estiloCru === "nao";
    if (!estiloValido) erros.push(`linha ${n}: estilo "${l.estilo.trim()}" não é formal, zap nem nao`);
    const semDocumento = documento.toLowerCase().startsWith("(nenhum");
    if (!documento) {
      erros.push(`linha ${n}: documento vazio`);
    } else if (estiloValido) {
      if (estiloCru === "nao" && !semDocumento) {
        erros.push(`linha ${n}: estilo nao pede documento começando com "(nenhum", recebi "${documento}"`);
      }
      if (estiloCru !== "nao" && semDocumento) {
        erros.push(`linha ${n}: estilo ${estiloCru} pede um documento de verdade, recebi "${documento}"`);
      }
    }
    if (pergunta) {
      const primeira = primeiraDaPergunta.get(pergunta);
      if (primeira !== undefined) {
        erros.push(`linha ${n}: pergunta repetida da linha ${primeira}`);
      } else {
        primeiraDaPergunta.set(pergunta, n);
      }
    }
    if (erros.length !== antes) continue;

    perguntas.push({
      id: `obs-l${String(n).padStart(2, "0")}`,
      empresa: "obs",
      pergunta,
      respostaEsperada: semMarcador,
      documento: semDocumento ? null : documento,
      estilo: estiloCru === "nao" ? "fora" : estiloCru === "zap" ? "zap" : "formal",
    });
  }

  return erros.length ? { ok: false, erros } : { ok: true, perguntas, recusadas };
}
