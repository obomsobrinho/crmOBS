// Memory rules (spec 9, plan T3-01, TD8, TD9, TD22, TD25). Pure: the consolidation
// job validates here, and the SQL write function repeats the health and identity
// rules (defense in depth, TD22). Business row 6 (plan section 11) is implemented
// in SQL: turning the health switch off erases saude memories at once.
import { z } from "zod";
import { normalizar } from "../../../lib/clientes";
import { mascarar } from "./mascarar";

export const CATEGORIAS_DA_MEMORIA = ["preferencia", "restricao", "necessidade", "saude", "outro"] as const;
export type CategoriaDaMemoria = (typeof CATEGORIAS_DA_MEMORIA)[number];

/** TD8: at most 200 characters, at most 50 active per contact. */
export const MAX_CARACTERES_DA_MEMORIA = 200;
export const MAX_MEMORIAS_ATIVAS = 50;

export const memoriaNovaSchema = z.strictObject({
  texto: z.string(),
  categoria: z.enum(CATEGORIAS_DA_MEMORIA),
  quem_disse: z.enum(["cliente", "time"]),
  vale_ate: z.string().nullable(),
  substitui: z.number().int().positive().nullable(),
});

export type MemoriaNova = z.infer<typeof memoriaNovaSchema>;

export const pendenciaNovaSchema = z.strictObject({
  quer: z.string(),
  ja_fez: z.string(),
  falta: z.string(),
});

export const saidaDaConsolidacaoSchema = z.strictObject({
  memorias: z.array(memoriaNovaSchema),
  pendencias: z.array(pendenciaNovaSchema),
  resolver_pendencias: z.array(z.number().int().positive()),
  resumo: z.string().nullable(),
});
export type SaidaDaConsolidacao = z.infer<typeof saidaDaConsolidacaoSchema>;

// TD25: identity document patterns (CPF and RG shaped numbers) are dropped from
// memory text by this filter, separate from mascarar (which deliberately does
// not mask CPF).
const CPF_FORMATADO = /(?<!\d)\d{3}\.\d{3}\.\d{3}-\d{2}(?!\d)/;
const CPF_PURO = /(?<!\d)\d{11}(?!\d)/;
const RG_FORMATADO = /(?<!\d)\d{1,2}\.\d{3}\.\d{3}-[\dXx](?!\d)/;

export function temDocumentoDeIdentidade(texto: string): boolean {
  return CPF_FORMATADO.test(texto) || CPF_PURO.test(texto) || RG_FORMATADO.test(texto);
}

// A card that survived mascarar still matches a Luhn-valid 13 to 19 digit run;
// a password that survived shows the keyword, a connector and a value that is
// not the [senha] placeholder mascarar writes.
const CARTAO = /(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g;
function passaNoLuhn(digitos: string): boolean {
  let soma = 0;
  for (let i = 0; i < digitos.length; i++) {
    let d = digitos.charCodeAt(digitos.length - 1 - i) - 48;
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    soma += d;
  }
  return soma % 10 === 0;
}
export function temCartaoOuSenha(texto: string): boolean {
  for (const achado of texto.matchAll(CARTAO)) {
    if (passaNoLuhn(achado[0].replace(/\D/g, ""))) return true;
  }
  return /(?<![\p{L}\p{N}])(senha|password|pin)(?![\p{L}\p{N}])\s*(?::|=|-)\s*(?!\[senha\])\S/iu.test(texto);
}

export function textoComparavel(texto: string): string {
  return normalizar(texto).replace(/\s+/g, " ").trim();
}

export type MotivoDoDescarte =
  | "vazia"
  | "longa"
  | "documento"
  | "cartao_ou_senha"
  | "saude_com_chave_desligada"
  | "repetida"
  | "vale_ate_passado"
  | "teto";

export type MemoriaAceita = MemoriaNova & { texto: string };

export function filtrarMemorias(
  itens: readonly MemoriaNova[],
  opts: {
    guardaSaude: boolean;
    /** Normalized texts of the active memories of this contact (exact repeat check). */
    existentes: readonly string[];
    /** How many active memories the contact already has. */
    ativas: number;
    agora: number;
  },
): { aceitas: MemoriaAceita[]; descartadas: { texto: string; motivo: MotivoDoDescarte }[]; teto: boolean } {
  const aceitas: MemoriaAceita[] = [];
  const descartadas: { texto: string; motivo: MotivoDoDescarte }[] = [];
  const vistos = new Set(opts.existentes.map(textoComparavel));
  let teto = false;
  for (const item of itens) {
    const texto = mascarar(item.texto).trim();
    const descartar = (motivo: MotivoDoDescarte) => descartadas.push({ texto, motivo });
    if (!texto) {
      descartar("vazia");
      continue;
    }
    if (texto.length > MAX_CARACTERES_DA_MEMORIA) {
      descartar("longa");
      continue;
    }
    if (temDocumentoDeIdentidade(texto)) {
      descartar("documento");
      continue;
    }
    if (temCartaoOuSenha(texto)) {
      descartar("cartao_ou_senha");
      continue;
    }
    if (!opts.guardaSaude && item.categoria === "saude") {
      descartar("saude_com_chave_desligada");
      continue;
    }
    if (item.vale_ate !== null) {
      const fim = Date.parse(item.vale_ate);
      if (!Number.isFinite(fim) || fim <= opts.agora) {
        descartar("vale_ate_passado");
        continue;
      }
    }
    const chave = textoComparavel(texto);
    if (vistos.has(chave)) {
      descartar("repetida");
      continue;
    }
    if (opts.ativas + aceitas.length >= MAX_MEMORIAS_ATIVAS) {
      teto = true;
      descartar("teto");
      continue;
    }
    vistos.add(chave);
    aceitas.push({ ...item, texto });
  }
  return { aceitas, descartadas, teto };
}
