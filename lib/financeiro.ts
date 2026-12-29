// FINANCEIRO (docs/plano-financeiro.md, sections 0 and 4): the ONE module of the charging rules. Pure,
// used by the routes and by the screens. Money is integer cents; dates are civil `AAAA-MM-DD` in Sao
// Paulo (`diaIsoSP`, lib/fuso.ts). SQL repeats only what is marked here as "SQL": installment state
// (generated `saldo`), the payment order (`financeiro_receber`), the
// discount order (`financeiro_descontar`), the "n de N" count (`financeiro_parcelas_pagina`), the name
// match of services (`sem_acento`), the contact name (lib/inbox.ts `nomeDoContato`, `financeiro_nome_do_contato`) and the success value (`financeiro_definir_exito`). Keep the two equal.
//
// Not the Atenda subscription (lib/billing.ts, lib/asaas.ts).

import { reais } from "./format";
import { diasDoMes, somarMes } from "./fuso";

export const VALOR_MAXIMO = 100_000_000_000;
export const PARCELAS_MAXIMO = 60;
export const ITENS_MAXIMO = 20;
export const NOME_DO_ITEM_MAXIMO = 120;
export const VEZES_MAXIMO = 24;
export const PAGINA_FINANCEIRO = 10;
export const BUCKET_DE_COMPROVANTES = "financeiro-comprovantes";
export const COMPROVANTE_MAX_BYTES = 10 * 1024 * 1024;

export const EXTENSAO_DO_COMPROVANTE = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
} as const;
export type TipoDeComprovante = keyof typeof EXTENSAO_DO_COMPROVANTE;

/** A closed pattern (SQL: `financeiro_anexar_comprovante`): `{client_id}/{uuid}.{ext}`, nothing else. */
export function caminhoDeComprovanteValido(clientId: string, caminho: string): boolean {
  const prefixo = `${clientId}/`;
  if (!caminho.startsWith(prefixo)) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|pdf)$/.test(
    caminho.slice(prefixo.length),
  );
}

export const FORMAS = [
  "pix",
  "dinheiro",
  "cartao_credito",
  "cartao_debito",
  "transferencia",
  "boleto",
  "outro",
] as const;
export type Forma = (typeof FORMAS)[number];
export const ROTULO_DA_FORMA: Record<Forma, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  cartao_credito: "Cartão de crédito",
  cartao_debito: "Cartão de débito",
  transferencia: "Transferência",
  boleto: "Boleto",
  outro: "Outro",
};

/** `Cartão de crédito, 3x`: a card split in installments is ONE payment. */
export function rotuloDaForma(forma: Forma, vezes?: number | null): string {
  return vezes && vezes > 1 ? `${ROTULO_DA_FORMA[forma]}, ${vezes}x` : ROTULO_DA_FORMA[forma];
}

export const TIPOS_DE_PARCELA = ["parte", "exito"] as const;
export type TipoDeParcela = (typeof TIPOS_DE_PARCELA)[number];

export type EstadoDaParcela = "cancelada" | "renegociada" | "abatida" | "paga" | "atrasada" | "a_vencer";
export const ROTULO_DO_ESTADO: Record<EstadoDaParcela, string> = {
  cancelada: "Cancelada",
  renegociada: "Dividida de novo",
  abatida: "Abatida",
  paga: "Paga",
  atrasada: "Atrasada",
  a_vencer: "A vencer",
};

export type SituacaoDoExito = "a_definir" | "definido" | "sem_exito";
/** Came and was not charged is a charge worth zero, not a situation. */
export type SituacaoDoHorario = "faltou";
export const ROTULO_DO_HORARIO: Record<SituacaoDoHorario, string> = {
  faltou: "Faltou",
};

// ---------------------------------------------------------------------------
// Money
// ---------------------------------------------------------------------------

/**
 * What the person typed ("1.200,50", "R$ 300", "12.5") into cents. Null when it is not an amount:
 * negative, more than two decimals or above the database limit. Zero is a number (the caller says
 * whether zero is allowed).
 */
export function lerCentavos(texto: string): number | null {
  let t = texto.replace(/r\$/i, "").replace(/\s/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const m = /^(\d+)(?:\.(\d{0,2}))?$/.exec(t);
  if (!m) return null;
  const centavos = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(centavos) && centavos <= VALOR_MAXIMO ? centavos : null;
}

/** `R$ 1.200,00`. */
export function dinheiro(centavos: number): string {
  return reais(centavos / 100);
}

/** The value of an input, without the symbol: `1.200,00`. */
export function valorNoCampo(centavos: number): string {
  return dinheiro(centavos).replace(/^-?R\$\s*/, "");
}

/**
 * What a money field holds after a keystroke: its digits filled from the cents, as in bank apps
 * (1, 0, 0, 0, 0 is 100,00). Null is an empty field (zero included, so it can be erased);
 * undefined is above the limit and the keystroke is ignored. With `anterior` (the text before the
 * keystroke) the field takes a typed zero (0,00), and a backspace on zero empties it.
 */
export function digitarValor(texto: string, anterior?: string): number | null | undefined {
  const digitos = texto.replace(/\D/g, "");
  const centavos = Number(digitos);
  if (centavos > VALOR_MAXIMO) return undefined;
  if (centavos) return centavos;
  if (anterior === undefined || !digitos) return null;
  return anterior && texto === anterior.slice(0, -1) ? null : 0;
}

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

/** Two names are the same service when this matches (SQL: `public.sem_acento`). */
export function chaveDoServico(nome: string): string {
  return nome.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
}

/** The description of a lançamento (SQL: `financeiro_criar_cobranca`). */
export function descricaoDosItens(itens: { nome: string }[]): string {
  return itens.map((i) => i.nome.trim()).join(", ").slice(0, 200).trim();
}

export interface ItemNovo {
  nome: string;
  valor: number;
}

export const totalDosItens = (itens: { valor: number }[]) => itens.reduce((s, i) => s + i.valor, 0);

/** Worth zero, with no success to define later: it is in the history and in no total. */
export function ehCortesia(c: { valorBruto: number; desconto: number; exitoPercentual: number | null }): boolean {
  return c.valorBruto === c.desconto && c.exitoPercentual === null;
}

// ---------------------------------------------------------------------------
// Installments
// ---------------------------------------------------------------------------

/**
 * `dia` plus `n` months, anchored on `ancora` (the original day) and clamped to the end of the month:
 * 31/01, 28/02, 31/03. Screen only: the installments reach SQL already dated.
 */
export function somarMeses(dia: string, n: number, ancora: number = Number(dia.slice(8, 10))): string {
  const mes = somarMes(dia.slice(0, 7), n);
  return `${mes}-${String(Math.min(ancora, diasDoMes(mes))).padStart(2, "0")}`;
}

/**
 * `total` cents in `n` parts; the remaining cents go to the FIRST (100,00 in 3 = 33,34 + 33,33 +
 * 33,33). Null when any part would be zero.
 */
export function dividirEmParcelas(total: number, n: number): number[] | null {
  if (!Number.isInteger(total) || !Number.isInteger(n) || n < 1 || n > PARCELAS_MAXIMO) return null;
  const base = Math.floor(total / n);
  if (base <= 0) return null;
  return Array.from({ length: n }, (_, i) => (i === 0 ? base + (total - base * n) : base));
}

export interface ParcelaNova {
  vencimento: string;
  valor: number;
}

export interface PlanoDeParcelas {
  total: number;
  /** Down payment, 0 or absent = none. It is simply the first of the installments. */
  entrada?: number;
  vencimentoDaEntrada?: string;
  /** How many installments IN TOTAL, the down payment included. */
  vezes: number;
  /** Date of the first installment after the down payment (of the first one when there is none). */
  primeiroVencimento: string;
}

/**
 * The preview of "Dividir" (every value and date is editable afterwards): 300 today plus 3 of 300 is
 * "1 de 4" to "4 de 4". Null when a split would create a zero installment, or the down payment is not
 * below the total or leaves no installment for the rest.
 */
export function planoDeParcelas(p: PlanoDeParcelas): ParcelaNova[] | null {
  const entrada = p.entrada ?? 0;
  if (entrada < 0 || entrada >= p.total || p.vezes > PARCELAS_MAXIMO) return null;
  const partes = dividirEmParcelas(p.total - entrada, p.vezes - (entrada > 0 ? 1 : 0));
  if (!partes) return null;
  const linhas = partes.map((valor, i) => ({ vencimento: somarMeses(p.primeiroVencimento, i), valor }));
  if (entrada > 0) linhas.unshift({ vencimento: p.vencimentoDaEntrada ?? p.primeiroVencimento, valor: entrada });
  return linhas;
}

/** `total - sum`, the difference shown when the edited preview does not add up (0 = may save). */
export function diferencaDaSoma(total: number, linhas: { valor: number }[]): number {
  return total - linhas.reduce((s, l) => s + l.valor, 0);
}

// ---------------------------------------------------------------------------
// State and payments
// ---------------------------------------------------------------------------

export interface ParcelaDeValores {
  valor: number;
  desconto: number;
  renegociado: number;
  pago: number;
  canceladaEm: string | null;
}

/** SQL: the generated column `financeiro_parcelas.saldo`. */
export function saldoDaParcela(p: ParcelaDeValores): number {
  return p.canceladaEm ? 0 : p.valor - p.desconto - p.renegociado - p.pago;
}

/** Derived, never stored. Due today is not late. "Abatida" is a discount that left nothing to pay. */
export function estadoDaParcela(p: ParcelaDeValores & { vencimento: string }, hoje: string): EstadoDaParcela {
  if (p.canceladaEm) return "cancelada";
  if (saldoDaParcela(p) === 0) {
    if (p.renegociado > 0) return "renegociada";
    return p.pago === 0 ? "abatida" : "paga";
  }
  return p.vencimento < hoje ? "atrasada" : "a_vencer";
}

export interface ParcelaNumerada {
  id: number;
  vencimento: string;
  numero: number;
  tipo: TipoDeParcela;
  renegociado: number;
  pago: number;
  saldo: number;
  canceladaEm: string | null;
}

/** Nothing paid and nothing left: split again, written off by a discount, or canceled. */
const estaMorta = (p: ParcelaNumerada) => p.pago === 0 && p.saldo === 0;

/** Display order of the parts of one lançamento: the live ones by due date, then id; the dead ones after. */
export function parcelasNaOrdem<T extends ParcelaNumerada>(todas: T[]): T[] {
  return [...todas].sort(
    (a, b) => Number(estaMorta(a)) - Number(estaMorta(b)) || a.vencimento.localeCompare(b.vencimento) || a.id - b.id
  );
}

/** A dead part carries no "n de N" and is out of N. */
export const contaNaOrdem = (p: ParcelaNumerada) => p.tipo === "parte" && !p.canceladaEm && !estaMorta(p);

/** "2 de 4": position (0 = none) and count, by due date then id (SQL: `financeiro_parcelas_pagina`). */
export function ordemNaCobranca(todas: ParcelaNumerada[], p: ParcelaNumerada): [number, number] {
  const contam = parcelasNaOrdem(todas).filter(contaNaOrdem);
  return [contam.findIndex((x) => x.id === p.id) + 1, contam.length];
}

/** "2 de 4", "Êxito", or nothing for the only installment. */
export function rotuloDaParcela(tipo: TipoDeParcela, ordem: number, total: number): string {
  if (tipo === "exito") return "Êxito";
  return ordem > 0 && total > 1 ? `${ordem} de ${total}` : "";
}

/**
 * The parts one receipt paid: "2 de 4", "1 e 2 de 4", "1 a 5 de 12" for a long run, with "êxito" when
 * it reached the success part. Nothing for the only installment.
 */
export function rotuloDasPartes(ordens: number[], total: number, comExito: boolean): string {
  let partes = "";
  if (total > 1 && ordens.length) {
    const seguidas = ordens.length > 3 && ordens[ordens.length - 1] - ordens[0] === ordens.length - 1;
    const lista = seguidas
      ? `${ordens[0]} a ${ordens[ordens.length - 1]}`
      : ordens.length > 1
        ? `${ordens.slice(0, -1).join(", ")} e ${ordens[ordens.length - 1]}`
        : String(ordens[0]);
    partes = `${lista} de ${total}`;
  }
  if (!comExito) return partes;
  return partes ? `${partes} e êxito` : "Êxito";
}

export interface ParcelaAberta {
  id: number;
  numero: number;
  tipo: TipoDeParcela;
  vencimento: string;
  saldo: number;
}

export interface Distribuicao {
  /** Where each part goes, in order. */
  partes: { parcela: ParcelaAberta; valor: number }[];
  /** The most this receipt can take; above it the value is refused (P8). */
  cabe: number;
  /** How much is above `cabe` (0 = accepted). */
  excesso: number;
}

const porVencimento = (a: ParcelaAberta, b: ParcelaAberta) =>
  a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : a.numero - b.numero;

function repartir(fila: ParcelaAberta[], valor: number): Distribuicao {
  const cabe = fila.reduce((s, p) => s + p.saldo, 0);
  const partes: Distribuicao["partes"] = [];
  let resta = Math.max(0, Math.min(valor, cabe));
  for (const parcela of fila) {
    if (resta === 0) break;
    const parte = Math.min(resta, parcela.saldo);
    partes.push({ parcela, valor: parte });
    resta -= parte;
  }
  return { partes, cabe, excesso: Math.max(0, valor - cabe) };
}

/**
 * The preview of "Registrar pagamento" (SQL: `financeiro_receber`): the chosen installment (or the
 * first open one by due date) first, then the other open ones of the SAME charge by due date. Null
 * when there is nothing open or the chosen one has no balance.
 */
export function distribuirPagamento(parcelas: ParcelaAberta[], valor: number, parcelaId?: number | null): Distribuicao | null {
  const abertas = parcelas.filter((p) => p.saldo > 0).sort(porVencimento);
  const alvo = parcelaId == null ? abertas[0] : abertas.find((p) => p.id === parcelaId);
  if (!alvo) return null;
  return repartir([alvo, ...abertas.filter((p) => p.id !== alvo.id)], valor);
}

/** A discount on the whole takes the open balance from the LAST installment backwards (SQL: `financeiro_descontar`). */
export function distribuirDesconto(parcelas: ParcelaAberta[], valor: number): Distribuicao {
  return repartir(parcelas.filter((p) => p.saldo > 0).sort(porVencimento).reverse(), valor);
}

// ---------------------------------------------------------------------------
// Success
// ---------------------------------------------------------------------------

/** Percentage above 0 up to 100 with at most two decimals. */
export function percentualValido(p: number): boolean {
  return Number.isFinite(p) && p > 0 && p <= 100 && Math.abs(Math.round(p * 100) - p * 100) < 1e-7;
}

/** Round half up in cents (SQL: `financeiro_definir_exito`). Exact: integers below 2^53. */
export function valorDoExito(base: number, percentual: number): number {
  const centesimos = Math.round(percentual * 100);
  return Math.floor((base * centesimos + 5000) / 10_000);
}

/** "Êxito: 30%, a definir" and its other situations. */
/** The collapsed card of a charge that is only waiting for the success value; null otherwise. */
export function exitoAguardado(c: {
  exitoPercentual: number | null;
  exitoSituacao: SituacaoDoExito | null;
  pago: number;
  saldo: number;
}): string | null {
  if (c.exitoPercentual === null || c.exitoSituacao !== "a_definir" || c.pago > 0 || c.saldo > 0) return null;
  return `Êxito de ${String(c.exitoPercentual).replace(".", ",")}%, a definir`;
}

export function rotuloDoExito(percentual: number, situacao: SituacaoDoExito): string {
  const p = `Êxito: ${String(percentual).replace(".", ",")}%`;
  if (situacao === "a_definir") return `${p}, a definir`;
  return situacao === "sem_exito" ? `${p}, encerrado sem êxito` : `${p}, definido`;
}
