// FINANCEIRO (docs/plano-financeiro.md, section 4): the ONE module of the charging rules. Pure, used
// by the routes and by the screens. Money is integer cents; dates are civil `AAAA-MM-DD` in Sao Paulo
// (`diaIsoSP`, lib/fuso.ts). SQL repeats only what is marked here as "SQL": installment state
// (generated `saldo` and `financeiro_marcar_quitacao`), the payment order (`financeiro_receber`),
// the success value (`financeiro_definir_exito`) and the monthly dates (`financeiro_criar_cobranca`,
// `financeiro_gerar_mensais`). Keep the two equal.
//
// Not the Atenda subscription (lib/billing.ts, lib/asaas.ts).

import { reais } from "./format";
import { diasDoMes, somarMes } from "./fuso";

export const VALOR_MAXIMO = 100_000_000_000;
export const PARCELAS_MAXIMO = 60;
export const MESES_MAXIMO = 120;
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

export const TIPOS_DE_PARCELA = ["unica", "entrada", "parcela", "mensal", "exito"] as const;
export type TipoDeParcela = (typeof TIPOS_DE_PARCELA)[number];
export const ROTULO_DO_TIPO: Record<TipoDeParcela, string> = {
  unica: "Pagamento único",
  entrada: "Entrada",
  parcela: "Parcela",
  mensal: "Mensalidade",
  exito: "Êxito",
};

export type EstadoDaParcela = "cancelada" | "renegociada" | "paga" | "atrasada" | "a_vencer";
export const ROTULO_DO_ESTADO: Record<EstadoDaParcela, string> = {
  cancelada: "Cancelada",
  renegociada: "Renegociada",
  paga: "Paga",
  atrasada: "Atrasada",
  a_vencer: "A vencer",
};

export type SituacaoDoExito = "a_definir" | "definido" | "sem_exito";
export type SituacaoDoHorario = "faltou" | "sem_cobranca";
export const ROTULO_DO_HORARIO: Record<SituacaoDoHorario, string> = {
  faltou: "Faltou",
  sem_cobranca: "Sem cobrança",
};

/** Labels of the history (`financeiro_eventos.acao`). */
export const ROTULO_DA_ACAO: Record<string, string> = {
  criar_cobranca: "Cobrança criada",
  receber: "Pagamento registrado",
  estornar: "Pagamento desfeito",
  descontar: "Desconto",
  renegociar: "Renegociada",
  cancelar_cobranca: "Cobrança cancelada",
  definir_exito: "Êxito definido",
  encerrar_mensal: "Mensalidade encerrada",
  gerar_mensais: "Mensalidades geradas",
  anexar_comprovante: "Comprovante anexado",
  contato_apagado: "Contato apagado",
  resolver_horario: "Horário resolvido",
  criar_despesa: "Conta criada",
  editar_despesa: "Conta alterada",
  pagar_despesa: "Conta paga ou reaberta",
  cancelar_despesa: "Conta cancelada",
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

// ---------------------------------------------------------------------------
// Installments
// ---------------------------------------------------------------------------

/**
 * `dia` plus `n` months, anchored on `ancora` (the original day) and clamped to the end of the month:
 * 31/01, 28/02, 31/03. SQL: `financeiro_criar_cobranca` and `financeiro_dia_do_mes`.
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
  tipo: "unica" | "entrada" | "parcela";
  vencimento: string;
  valor: number;
}

export interface PlanoDeParcelas {
  total: number;
  /** Down payment, 0 or absent = none. */
  entrada?: number;
  vencimentoDaEntrada?: string;
  /** How many installments after the down payment, 1 to 60. */
  quantidade: number;
  primeiroVencimento: string;
}

/**
 * The preview of "down payment plus installments" (every value and date is editable afterwards).
 * With no down payment and one installment it is a single charge (`unica`). Null when the split
 * would create a zero installment or the down payment takes the whole total.
 */
export function planoDeParcelas(p: PlanoDeParcelas): ParcelaNova[] | null {
  const entrada = p.entrada ?? 0;
  if (entrada < 0 || entrada >= p.total) return null;
  const partes = dividirEmParcelas(p.total - entrada, p.quantidade);
  if (!partes) return null;
  const unica = entrada === 0 && partes.length === 1;
  const linhas: ParcelaNova[] = partes.map((valor, i) => ({
    tipo: unica ? "unica" : "parcela",
    vencimento: somarMeses(p.primeiroVencimento, i),
    valor,
  }));
  if (entrada > 0) {
    linhas.unshift({ tipo: "entrada", vencimento: p.vencimentoDaEntrada ?? p.primeiroVencimento, valor: entrada });
  }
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

/** Derived, never stored. Due today is not late. */
export function estadoDaParcela(p: ParcelaDeValores & { vencimento: string }, hoje: string): EstadoDaParcela {
  if (p.canceladaEm) return "cancelada";
  if (saldoDaParcela(p) === 0) return p.renegociado > 0 ? "renegociada" : "paga";
  return p.vencimento < hoje ? "atrasada" : "a_vencer";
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

/**
 * The preview of "Receber" (SQL: `financeiro_receber`): the chosen installment (or the first open one
 * by due date) first, then the other open ones of the SAME charge by due date, skipping monthly ones
 * due after the current month. Null when there is nothing open or the chosen one has no balance.
 */
export function distribuirPagamento(
  parcelas: ParcelaAberta[],
  valor: number,
  hoje: string,
  parcelaId?: number | null,
): Distribuicao | null {
  const abertas = parcelas.filter((p) => p.saldo > 0).sort(porVencimento);
  const alvo = parcelaId == null ? abertas[0] : abertas.find((p) => p.id === parcelaId);
  if (!alvo) return null;
  const mes = hoje.slice(0, 7);
  const fila = [alvo, ...abertas.filter((p) => p.id !== alvo.id && !(p.tipo === "mensal" && p.vencimento.slice(0, 7) > mes))];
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
export function rotuloDoExito(percentual: number, situacao: SituacaoDoExito): string {
  const p = `Êxito: ${String(percentual).replace(".", ",")}%`;
  if (situacao === "a_definir") return `${p}, a definir`;
  return situacao === "sem_exito" ? `${p}, encerrado sem êxito` : `${p}, definido`;
}
