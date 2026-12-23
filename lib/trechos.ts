// COMO UM DOCUMENTO VIRA TRECHOS (23/12/2026, docs/plano-core-agente-v6.md, 13.1). Módulo PURO.
//
// O corte é pelo ASSUNTO: título, parágrafo, linha, frase, nesta ordem, nunca só pelo tamanho. O corte
// antigo, a cada 1.000 caracteres, deixava a pergunta no fim de um trecho e a resposta no começo do
// seguinte. Cada trecho começa dizendo de que documento e de que assunto ele é.

export const TAMANHO_DO_TRECHO = 1000;
/** Acima disto o documento é recusado com aviso, nunca cortado em silêncio. */
export const MAX_TRECHOS = 400;

const TITULO = /^(#{1,6})\s+(.+)$/;

type Secao = { assunto: string; corpo: string };

const limpar = (texto: string) =>
  texto
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Seções pelo título, com o caminho ("Cardápio > Bebidas"). Título sem corpo só entra no caminho das de baixo. */
function secoes(texto: string): Secao[] {
  const feitas: Secao[] = [];
  const caminho: { nivel: number; titulo: string }[] = [];
  let linhas: string[] = [];
  /** O último título ainda sem corpo nem seção abaixo dele. */
  let soTitulo = false;
  const assunto = () => caminho.map((c) => c.titulo).join(" > ");
  const fechar = (proximoNivel: number) => {
    const corpo = linhas.join("\n").trim();
    const nivel = caminho.at(-1)?.nivel ?? 0;
    // Um título que não tem corpo nem subtítulo é informação também: não some.
    if (corpo || (soTitulo && proximoNivel <= nivel)) feitas.push({ assunto: assunto(), corpo });
    linhas = [];
  };
  for (const linha of texto.split("\n")) {
    const m = TITULO.exec(linha);
    if (!m) {
      linhas.push(linha);
      continue;
    }
    const nivel = m[1].length;
    fechar(nivel);
    while (caminho.length > 0 && caminho[caminho.length - 1].nivel >= nivel) caminho.pop();
    caminho.push({ nivel, titulo: m[2].trim() });
    soTitulo = true;
  }
  fechar(0);
  return feitas;
}

const DIVISORES = [/\n\n/, /\n/, /(?<=[.!?;])\s+/, /\s+/];
const JUNTA = ["\n\n", "\n", " ", " "];

/** Junta as partes até o tamanho; a que passa sozinha desce para o divisor seguinte. */
function partir(texto: string, tamanho: number, nivel = 0): string[] {
  if (texto.length <= tamanho) return texto ? [texto] : [];
  if (nivel >= DIVISORES.length) {
    const pedacos: string[] = [];
    for (let i = 0; i < texto.length; i += tamanho) pedacos.push(texto.slice(i, i + tamanho));
    return pedacos;
  }
  const saida: string[] = [];
  let atual = "";
  for (const parte of texto.split(DIVISORES[nivel])) {
    const junto = atual ? atual + JUNTA[nivel] + parte : parte;
    if (junto.length <= tamanho) {
      atual = junto;
      continue;
    }
    if (atual) saida.push(atual);
    atual = "";
    if (parte.length <= tamanho) atual = parte;
    else saida.push(...partir(parte, tamanho, nivel + 1));
  }
  if (atual) saida.push(atual);
  return saida;
}

const semExtensao = (nome: string) => nome.replace(/\.[a-z0-9]{1,5}$/i, "").trim();

function cabecalho(documento: string, assunto: string): string {
  const doc = `Documento: ${semExtensao(documento)}.`;
  return assunto ? `${doc} Assunto: ${assunto.slice(0, 200)}` : doc;
}

/**
 * Os trechos do documento, um por assunto. Muitos assuntos curtos (mais de `MAX_TRECHOS`) são juntados
 * com os vizinhos até o tamanho. O resultado pode passar de `MAX_TRECHOS`: quem grava recusa.
 */
export function dividirPorAssunto(texto: string, documento: string, tamanho = TAMANHO_DO_TRECHO): string[] {
  const limpo = limpar(texto);
  if (!limpo) return [];
  const partes = secoes(limpo).flatMap((s) =>
    s.corpo ? partir(s.corpo, tamanho).map((corpo) => ({ assunto: s.assunto, corpo })) : [{ assunto: s.assunto, corpo: "" }]
  );
  if (partes.length <= MAX_TRECHOS) {
    return partes.map((p) => [cabecalho(documento, p.assunto), p.corpo].filter(Boolean).join("\n"));
  }
  const inteiras = partes.map((p) => [p.assunto, p.corpo].filter(Boolean).join("\n"));
  const juntas: string[] = [];
  for (const parte of inteiras) {
    const ultima = juntas.at(-1);
    if (ultima !== undefined && ultima.length + parte.length + 2 <= tamanho) juntas[juntas.length - 1] = `${ultima}\n\n${parte}`;
    else juntas.push(parte);
  }
  return juntas.map((corpo) => `${cabecalho(documento, "")}\n${corpo}`);
}

/** O documento de volta a partir dos trechos, sem o pedaço que o corte antigo repetia entre um e outro. */
export function juntarTrechos(trechos: readonly string[]): string {
  let texto = "";
  for (const trecho of trechos) {
    if (!texto) {
      texto = trecho;
      continue;
    }
    let repetido = 0;
    for (let n = Math.min(200, trecho.length, texto.length); n >= 20; n--) {
      if (texto.endsWith(trecho.slice(0, n))) {
        repetido = n;
        break;
      }
    }
    texto += repetido > 0 ? trecho.slice(repetido) : `\n\n${trecho}`;
  }
  return texto;
}
