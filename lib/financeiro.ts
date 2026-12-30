// FINANCEIRO (docs/plano-financeiro.md, sections 0 and 4): the ONE module of the charging rules. Pure,
// used by the routes and by the screens. Money is integer cents; dates are civil `AAAA-MM-DD` in Sao
// Paulo (`diaIsoSP`, lib/fuso.ts). SQL repeats only what is marked here as "SQL": installment state
// (generated `saldo`), the payment order (`financeiro_receber`), the
// discount order (`financeiro_descontar`), the "n de N" count (`financeiro_parcelas_pagina`,
// `financeiro_contato_aberto`), which
// appointments take "Faltou" or "Já incluso" (`financeiro_resolver_horario`), the name
// match of services and method names (`sem_acento`), the payment methods (`financeiro_salvar_formas`,
// `financeiro_salvar_forma`), the past/future line of an appointment (`fim <= now()`), the contact name (lib/inbox.ts `nomeDoContato`, `financeiro_nome_do_contato`) and the success value (`financeiro_definir_exito`). Keep the two equal.
//
// Not the Atenda subscription (lib/billing.ts, lib/asaas.ts).

import { reais } from "./format";
import { POR_PAGINA } from "./paginacao";
import { diaBR, diaMes, diasDoMes, diasEntre, somarMes } from "./fuso";

export const VALOR_MAXIMO = 100_000_000_000;
export const PARCELAS_MAXIMO = 60;
export const ITENS_MAXIMO = 20;
export const NOME_DO_ITEM_MAXIMO = 120;
/** What explains a service to the team. The table checks repeat these limits. `inclui`: one per line. */
export const TEXTOS_DO_SERVICO = { descricao: 300, inclui: 600, combinarAntes: 200 } as const;
export const VEZES_MAXIMO = 24;
export const PAGINA_FINANCEIRO = POR_PAGINA;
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

/**
 * The four ready methods, in the order they are offered. SQL: `financeiro_config.formas`, the
 * check of `financeiro_pagamentos.forma` and `financeiro_salvar_formas`. Not the Atenda
 * subscription's methods (lib/billing.ts).
 */
export const FORMAS = ["pix", "cartao_credito", "cartao_debito", "dinheiro"] as const;
export type Forma = (typeof FORMAS)[number];
/** What a payment carries: a ready method, or one the company created (`formaId`, `formaNome`). */
export type FormaDoPagamento = Forma | "personalizada";
export const ROTULO_DA_FORMA: Record<Forma, string> = {
  pix: "Pix",
  cartao_credito: "Cartão de crédito",
  cartao_debito: "Cartão de débito",
  dinheiro: "Dinheiro",
};

/**
 * The one place of the labels. `formaNome` is a custom method's name (the recorded one on a payment,
 * the current one on a total). `Cartão de crédito, 3x`: a card split in installments is ONE payment.
 */
export function rotuloDaForma(forma: FormaDoPagamento, vezes?: number | null, formaNome?: string | null): string {
  const nome = forma === "personalizada" ? (formaNome ?? "Outra forma") : ROTULO_DA_FORMA[forma];
  return vezes && vezes > 1 ? `${nome}, ${vezes}x` : nome;
}

export const NOME_DA_FORMA_MAXIMO = 40;

/** A custom method never takes the name of a ready one (SQL: `financeiro_salvar_forma`, `sem_acento`). */
export function nomeDeFormaReservado(nome: string): boolean {
  const chave = chaveDoServico(nome);
  return FORMAS.some((f) => chaveDoServico(ROTULO_DA_FORMA[f]) === chave);
}

export interface FormaPersonalizada {
  id: number;
  nome: string;
  ativa: boolean;
}

/** The settings of one company (SQL: `financeiro_formas_da_empresa`). */
export interface FormasDaEmpresa {
  formas: Forma[];
  /** Highest number of card installments accepted. */
  vezesMaximo: number;
  /** Every custom one, turned off included (the settings screen shows them). */
  personalizadas: FormaPersonalizada[];
}

/** A company that never saved its settings (SQL: the defaults of `financeiro_formas_da_empresa`). */
export const FORMAS_PADRAO: FormasDaEmpresa = { formas: [...FORMAS], vezesMaximo: VEZES_MAXIMO, personalizadas: [] };

export interface OpcaoDeForma {
  /** Unique in the list: the value of a select. */
  chave: string;
  forma: FormaDoPagamento;
  formaId: number | null;
  nome: string;
  /** Card installments on offer; 1 = no installments field. */
  vezesMaximo: number;
}

/**
 * What a charge or a receipt offers: the ready methods that are on, then the custom ones that are on.
 * A single one comes chosen.
 */
export function opcoesDeForma(c: FormasDaEmpresa): { opcoes: OpcaoDeForma[]; escolhida: OpcaoDeForma | null } {
  const opcoes: OpcaoDeForma[] = [
    ...FORMAS.filter((f) => c.formas.includes(f)).map((f) => ({
      chave: f,
      forma: f,
      formaId: null,
      nome: ROTULO_DA_FORMA[f],
      vezesMaximo: f === "cartao_credito" ? c.vezesMaximo : 1,
    })),
    ...c.personalizadas
      .filter((p) => p.ativa)
      .map((p) => ({ chave: `forma:${p.id}`, forma: "personalizada" as const, formaId: p.id, nome: p.nome, vezesMaximo: 1 })),
  ];
  return { opcoes, escolhida: opcoes.length === 1 ? opcoes[0] : null };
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
export type SituacaoDoHorario = "faltou" | "incluso";
export const ROTULO_DO_HORARIO: Record<SituacaoDoHorario, string> = {
  faltou: "Faltou",
  incluso: "Já incluso",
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
// The contact's timeline
// ---------------------------------------------------------------------------

/** What `financeiro_linha_do_tempo` answers about one row, as far as its situation goes. */
export interface LinhaParaSituar {
  tipo: "horario" | "cobranca";
  /** Appointment rows only. */
  fim: string | null;
  status: string | null;
  resposta: SituacaoDoHorario | null;
  /** With `incluso`: the description of the charge the appointment is part of. */
  inclusoDescricao?: string | null;
  /** The charge of the row (null with no charge). */
  total: number | null;
  pago: number | null;
  saldo: number | null;
  atrasado: number | null;
  ultimoPagamento: string | null;
  valorBruto: number | null;
  desconto: number | null;
  canceladaEm: string | null;
  exitoPercentual: number | null;
  exitoSituacao: SituacaoDoExito | null;
}

export type SituacaoDaLinha =
  | { tipo: "previsto" | "a_confirmar" | "cortesia" | "faltou" | "cancelado" }
  /** Part of a service (`de`); `previsto`: the appointment is still to come. */
  | { tipo: "incluso"; previsto: boolean; de: string | null }
  | { tipo: "pago"; dia: string | null }
  | { tipo: "falta" | "atrasado"; valor: number }
  /** Nothing due and nothing received, only the success fee: its own sentence. */
  | { tipo: "exito"; texto: string };

/**
 * The ONE situation of a timeline row (section 5). A charge wins over the appointment (money owed
 * never hides behind "Cancelado"); overdue wins over what is still to fall due; an appointment whose
 * `fim` is now has already passed. `agora` in milliseconds.
 */
export function situacaoDaLinha(l: LinhaParaSituar, agora: number): SituacaoDaLinha {
  if (l.canceladaEm) return { tipo: "cancelado" };
  if (l.total !== null) {
    if (l.atrasado) return { tipo: "atrasado", valor: l.atrasado };
    if (l.saldo) return { tipo: "falta", valor: l.saldo };
    const cobranca = { valorBruto: l.valorBruto ?? l.total, desconto: l.desconto ?? 0, exitoPercentual: l.exitoPercentual };
    if (ehCortesia(cobranca)) return { tipo: "cortesia" };
    if (l.pago || l.exitoPercentual === null || l.exitoSituacao === null) return { tipo: "pago", dia: l.ultimoPagamento };
    const exito = { exitoPercentual: l.exitoPercentual, exitoSituacao: l.exitoSituacao, pago: 0, saldo: 0 };
    return { tipo: "exito", texto: exitoAguardado(exito) ?? rotuloDoExito(l.exitoPercentual, l.exitoSituacao) };
  }
  if (l.status === "cancelado") return { tipo: "cancelado" };
  const porVir = l.fim !== null && Date.parse(l.fim) > agora;
  if (l.resposta === "incluso") return { tipo: "incluso", previsto: porVir, de: l.inclusoDescricao ?? null };
  if (l.resposta) return { tipo: l.resposta };
  return { tipo: porVir ? "previsto" : "a_confirmar" };
}

/** An appointment to come says so in words on its state line (a canceled one is its own line). */
export function agendadoNaLinha(s: SituacaoDaLinha, porVir: boolean): string | null {
  return porVir && s.tipo !== "cancelado" && s.tipo !== "faltou" ? "Agendado" : null;
}

/** What "Incluir em um serviço" offers: a confirmed appointment in no charge and with no answer. */
export function podeIncluirNoServico(l: Pick<LinhaParaSituar, "tipo" | "status" | "resposta" | "total" | "canceladaEm">): boolean {
  // A canceled charge leaves the appointment free again.
  return l.tipo === "horario" && l.status === "confirmado" && !l.resposta && (l.total === null || l.canceladaEm !== null);
}

export function rotuloDaSituacao(s: SituacaoDaLinha): string {
  switch (s.tipo) {
    case "previsto":
      return "Previsto";
    case "a_confirmar":
      return "A confirmar";
    case "pago":
      return s.dia ? `Pago em ${diaMes(s.dia)}` : "Pago";
    case "falta":
      return `Falta ${dinheiro(s.valor)}`;
    case "atrasado":
      return `Atrasado ${dinheiro(s.valor)}`;
    case "cortesia":
      return "Cortesia";
    case "incluso":
      return s.de ? `Parte de ${s.de}` : "Incluso";
    case "faltou":
      return "Faltou";
    case "cancelado":
      return "Cancelado";
    case "exito":
      return s.texto;
  }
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

// ---------------------------------------------------------------------------
// The open balance of a contact
// ---------------------------------------------------------------------------

/** One charge with a balance, with its oldest open installment (SQL: `financeiro_contato_aberto`). */
export interface LinhaEmAberto {
  cobrancaId: number;
  descricao: string;
  /** Of the whole charge. */
  saldo: number;
  atrasado: number;
  /** How many of its installments are late. */
  atrasadas: number;
  tipo: TipoDeParcela;
  ordem: number;
  ordemTotal: number;
  vencimento: string;
  /** What is still owed on that installment. */
  parcela: number;
}

/**
 * WHICH part of the charge is owed and when: "Parcela 2 de 4, R$ 300,00, venceu em 18/12", or only
 * "Vence em 04/01" when the charge has a single installment (its value is the row's).
 */
export function quandoDoAberto(l: LinhaEmAberto, hoje: string): { texto: string; atrasada: boolean } {
  const data = l.vencimento.slice(0, 4) === hoje.slice(0, 4) ? diaMes(l.vencimento) : diaBR(l.vencimento);
  const atrasada = l.vencimento < hoje;
  const quando = atrasada ? `venceu em ${data}` : l.vencimento === hoje ? "vence hoje" : `vence em ${data}`;
  const ordem = rotuloDaParcela(l.tipo, l.ordem, l.ordemTotal);
  const parte = !ordem ? "" : `${l.tipo === "exito" ? ordem : `Parcela ${ordem}`}, ${dinheiro(l.parcela)}, `;
  return { texto: parte ? parte + quando : quando.charAt(0).toUpperCase() + quando.slice(1), atrasada };
}

/** "Parcela 2 de 4", "Parcela única" or "Êxito": an installment named on its own. */
export function nomeDaParcela(tipo: TipoDeParcela, ordem: number, total: number): string {
  const r = rotuloDaParcela(tipo, ordem, total);
  return !r ? "Parcela única" : tipo === "exito" ? r : `Parcela ${r}`;
}

/** "há 1 dia", "há 12 dias": how long ago a late installment fell due. */
export function haQuantosDias(vencimento: string, hoje: string): string {
  const n = diasEntre(vencimento, hoje);
  return `há ${n} ${n === 1 ? "dia" : "dias"}`;
}

/** The late badge of the customer sheet: with more than one late installment it says how many. */
export function rotuloDoAtraso(atrasado: number, parcelas: number): string {
  return parcelas > 1 ? `${dinheiro(atrasado)} em ${parcelas} parcelas atrasadas` : `${dinheiro(atrasado)} atrasado`;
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
