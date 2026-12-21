// Masking of third party personal data before a labeled row leaves this machine for the judge
// (T3B-24): names come from a hand written list (no regex finds a person or a company name), applied
// first; then phones, e-mails, CPF, CNPJ, CEP and street addresses are masked by pattern. Links stay
// as they are, except the ones in the hand written list (a third party's link names its owner). The company's own names and R$ values are never masked.
import type { LinhaRotulada } from "./calibrar";

export type TrocaDeNome = { de: string; para: string };

const NOMES_DA_EMPRESA = ["OBS", "Tony", "Atenda", "O Bom Sobrinho"];

function normalizarParaComparar(texto: string): string {
  return texto
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

const NOMES_DA_EMPRESA_NORMALIZADOS = new Set(NOMES_DA_EMPRESA.map(normalizarParaComparar));

const VARIANTES_COM_ACENTO: Record<string, string> = {
  a: "aáàâãä",
  e: "eéèêë",
  i: "iíìîï",
  o: "oóòôõö",
  u: "uúùûü",
  c: "cç",
};

function escaparRegex(caractere: string): string {
  return caractere.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function baseComAcento(caractere: string): string | null {
  const base = caractere
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return base in VARIANTES_COM_ACENTO ? base : null;
}

/** Whole word, case and accent insensitive pattern of one hand written name, regex characters escaped. */
function padraoDaTroca(de: string): RegExp {
  let corpo = "";
  for (const caractere of de.trim()) {
    if (/\s/.test(caractere)) {
      corpo += "\\s+";
      continue;
    }
    const base = baseComAcento(caractere);
    corpo += base ? `[${VARIANTES_COM_ACENTO[base]}]` : escaparRegex(caractere);
  }
  return new RegExp(`(?<![\\p{L}\\p{N}_])${corpo}(?![\\p{L}\\p{N}_])`, "giu");
}

function aplicarTrocas(texto: string, trocas: TrocaDeNome[]): string {
  const validas = trocas
    .filter((troca) => troca.de.trim() !== "")
    .filter((troca) => !NOMES_DA_EMPRESA_NORMALIZADOS.has(normalizarParaComparar(troca.de)))
    .sort((a, b) => b.de.length - a.de.length);
  let resultado = texto;
  for (const troca of validas) {
    resultado = resultado.replace(padraoDaTroca(troca.de), () => troca.para);
  }
  return resultado;
}

const PADRAO_DO_LINK = /https?:\/\/[^\s<>"']+|www\.[^\s<>"']+/gi;

const PADRAO_DE_ENDERECO =
  /\b(?:Rua|rua|RUA|Avenida|avenida|AVENIDA|Av|Av\.|av|av\.|Travessa|travessa|Alameda|alameda|Praça|Praca|praça|praca|Rodovia|rodovia|Estrada|estrada)(?:(?:\s+(?:[\p{L}][\p{L}\p{M}'-]*|\d+)){1,10}?\s*,\s*\d+|(?:\s+(?:das|dos|da|do|de|e|[A-ZÀ-Ý][A-Za-zÀ-ÿ'-]*|\d+)){1,10}(?:\s*,\s*\d+)?)/gu;

/** Pattern masks, after the hand written names. R$ amounts are not phones, CPF or CEP: they stay. */
function aplicarPadroes(texto: string): string {
  return texto
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]")
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, "[cnpj]")
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, "[cpf]")
    .replace(/\bcep\b\s*:?\s*\d{5}-?\d{3}\b/gi, "[cep]")
    .replace(/\b\d{5}-\d{3}\b/g, "[cep]")
    .replace(PADRAO_DE_ENDERECO, "[endereço]")
    .replace(/\+55\s?\(?\d{2}\)?\s*(?:9\d{4}|\d{4})-\d{4}\b/g, "[telefone]")
    .replace(/\+55\s*\(?\d{2}\)?\s*\d{8,9}\b/g, "[telefone]")
    .replace(/\(\d{2}\)\s*(?:9\d{4}|\d{4})-\d{4}\b/g, "[telefone]")
    .replace(/\b\d{2}\s+(?:9\d{4}|\d{4})-\d{4}\b/g, "[telefone]")
    .replace(/\b\d{2}\s+9\d{4}\s+\d{4}\b/g, "[telefone]")
    .replace(/\b\d{2}\s+\d{4}\s+\d{4}\b/g, "[telefone]")
    .replace(/\b\d{14}\b/g, "[cnpj]")
    // A bare run of 10 or 11 digits (or 13 starting with the country code) is read as a phone:
    // a bare CPF has the same shape and is masked either way.
    .replace(/\b(?:55\d{11}|\d{11}|\d{10})\b/g, "[telefone]");
}

/** Hand written entries that are an address on the web; the only ones applied inside a link. */
function ehEnderecoWeb(de: string): boolean {
  return !/\s/.test(de.trim()) && /[a-z0-9]\.[a-z]{2,}/i.test(de);
}

function mascararForaDosLinks(texto: string, trocas: TrocaDeNome[]): string {
  return aplicarPadroes(aplicarTrocas(texto, trocas));
}

/**
 * Masks `texto`: each `trocas` entry first (longest `de` first, case and accent insensitive, whole
 * words, regex characters escaped; the company's own names are never masked), then the patterns.
 * A link is left exactly as it is, unless `trocas` lists that address.
 */
export function mascararTerceiros(original: string, trocas: TrocaDeNome[]): string {
  const texto = aplicarTrocas(original, trocas.filter((troca) => ehEnderecoWeb(troca.de)));
  let resultado = "";
  let ultimo = 0;
  for (const link of texto.matchAll(PADRAO_DO_LINK)) {
    const inicio = link.index;
    resultado += mascararForaDosLinks(texto.slice(ultimo, inicio), trocas);
    resultado += link[0];
    ultimo = inicio + link[0].length;
  }
  resultado += mascararForaDosLinks(texto.slice(ultimo), trocas);
  return resultado;
}

/** Masks one labeled row over the conversation, the reply and `respostaCerta`, when it has one. */
export function mascararLinha(linha: LinhaRotulada, trocas: TrocaDeNome[]): LinhaRotulada {
  return {
    ...linha,
    conversa: linha.conversa.map((entrada) => ({ ...entrada, texto: mascararTerceiros(entrada.texto, trocas) })),
    resposta: mascararTerceiros(linha.resposta, trocas),
    ...(linha.respostaCerta !== undefined
      ? { respostaCerta: mascararTerceiros(linha.respostaCerta, trocas) }
      : {}),
  };
}
