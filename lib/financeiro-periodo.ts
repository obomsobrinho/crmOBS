// The period of the Financeiro screen (docs/plano-financeiro.md, section 0c). Pure. CALENDAR periods,
// unlike the rolling windows of lib/periodo.ts: money is closed by the day, the week (Monday to
// Sunday, as in the agenda) and the month. Dates are civil `AAAA-MM-DD` in Sao Paulo.

import { diaBR, diaMes, diasDoMes, mesAnoDoDia, somarDias, somarMes } from "./fuso";

export const MODOS_DE_PERIODO = ["dia", "semana", "mes", "livre"] as const;
export type ModoDePeriodo = (typeof MODOS_DE_PERIODO)[number];
export const ROTULO_DO_MODO: Record<ModoDePeriodo, string> = { dia: "Dia", semana: "Semana", mes: "Mês", livre: "Período" };

/** SQL: `financeiro_resumo` refuses a longer one. */
export const PERIODO_MAXIMO_EM_DIAS = 366;

export interface Intervalo {
  de: string;
  ate: string;
}

export interface PeriodoDoFinanceiro extends Intervalo {
  modo: ModoDePeriodo;
}

export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000) + 1;
const inicioDaSemana = (dia: string) => somarDias(dia, -((new Date(`${dia}T12:00:00Z`).getUTCDay() + 6) % 7));
const fimDoMes = (mes: string) => `${mes}-${diasDoMes(mes)}`;

/** The period of `modo` that contains `dia`. */
export function periodoDe(modo: Exclude<ModoDePeriodo, "livre">, dia: string): PeriodoDoFinanceiro {
  if (modo === "dia") return { modo, de: dia, ate: dia };
  if (modo === "semana") return { modo, de: inicioDaSemana(dia), ate: somarDias(inicioDaSemana(dia), 6) };
  return { modo, de: `${dia.slice(0, 7)}-01`, ate: fimDoMes(dia.slice(0, 7)) };
}

/** A chosen range, in order and at most a year long (the end wins the cut). */
export function periodoLivre(a: string, b: string): PeriodoDoFinanceiro {
  const [de, ate] = a <= b ? [a, b] : [b, a];
  const limite = somarDias(ate, 1 - PERIODO_MAXIMO_EM_DIAS);
  return { modo: "livre", de: de < limite ? limite : de, ate };
}

/** The one before (-1) or after (1). */
export function vizinho(p: PeriodoDoFinanceiro, n: -1 | 1): PeriodoDoFinanceiro {
  if (p.modo === "mes") return periodoDe("mes", `${somarMes(p.de.slice(0, 7), n)}-01`);
  const passo = diasEntre(p.de, p.ate) * n;
  return { modo: p.modo, de: somarDias(p.de, passo), ate: somarDias(p.ate, passo) };
}

export const contem = (p: Intervalo, dia: string) => p.de <= dia && dia <= p.ate;

/**
 * Open money (to receive or to pay) of the period; the one running today also holds the late ones.
 * SQL: financeiro_resumo, financeiro_parcelas_pagina and financeiro_despesas_pagina.
 */
export const devidaNoPeriodo = (p: Intervalo, vencimento: string, hoje: string) =>
  vencimento <= p.ate && (vencimento >= p.de || contem(p, hoje));

/**
 * What "Entrou" is compared with: the period before (for one day, the same weekday of the week
 * before). A period still running compares only the days already lived, so the 5th of the month is never
 * read as a drop against a whole month.
 */
export function anteriorDe(p: PeriodoDoFinanceiro, hoje: string): Intervalo {
  if (p.modo === "dia") return { de: somarDias(p.de, -7), ate: somarDias(p.de, -7) };
  const antes = vizinho(p, -1);
  if (!contem(p, hoje)) return { de: antes.de, ate: antes.ate };
  const ate = somarDias(antes.de, diasEntre(p.de, hoje) - 1);
  return { de: antes.de, ate: ate < antes.ate ? ate : antes.ate };
}

/** What the chart shows: one day is seen inside its week. */
export function janelaDoGrafico(p: PeriodoDoFinanceiro): Intervalo {
  if (p.modo !== "dia") return { de: p.de, ate: p.ate };
  const s = periodoDe("semana", p.de);
  return { de: s.de, ate: s.ate };
}

/** One read brings every card: the period, what it is compared with and the window of the chart. */
export interface PedidoDoResumo extends Intervalo {
  antes: Intervalo;
  grafico: Intervalo;
}
export const pedidoDoResumo = (p: PeriodoDoFinanceiro, hoje: string): PedidoDoResumo => ({
  de: p.de,
  ate: p.ate,
  antes: anteriorDe(p, hoje),
  grafico: janelaDoGrafico(p),
});

/** A long window is drawn by month (SQL: `financeiro_resumo`). */
export const porMes = (g: Intervalo) => diasEntre(g.de, g.ate) > 62;

/** Every column of the chart, the empty ones included: days, or the first day of each month. */
export function colunasDoGrafico(g: Intervalo): string[] {
  if (!porMes(g)) return Array.from({ length: diasEntre(g.de, g.ate) }, (_, i) => somarDias(g.de, i));
  const meses: string[] = [];
  for (let m = g.de.slice(0, 7); m <= g.ate.slice(0, 7); m = somarMes(m, 1)) meses.push(`${m}-01`);
  return meses;
}

const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export const diaDaSemana = (dia: string) => DIAS[new Date(`${dia}T12:00:00Z`).getUTCDay()];

const faixa = ({ de, ate }: Intervalo) => {
  if (de === ate) return diaMes(de);
  return de.slice(0, 4) === ate.slice(0, 4) ? `${diaMes(de)} a ${diaMes(ate)}` : `${diaBR(de)} a ${diaBR(ate)}`;
};

/** The label between the arrows: "Hoje, terça", "28/12 a 03/01", "dezembro de 2026". */
export function rotuloDoPeriodo(p: PeriodoDoFinanceiro, hoje: string): string {
  if (p.modo === "mes") return mesAnoDoDia(p.de);
  if (p.modo !== "dia") return faixa(p);
  const nome = diaDaSemana(p.de);
  return p.de === hoje ? `Hoje, ${nome}` : `${nome}, ${p.de.slice(0, 4) === hoje.slice(0, 4) ? diaMes(p.de) : diaBR(p.de)}`;
}

/** The end of a sentence: "Entrou hoje", "Entrou em dezembro de 2026", "Entrou de 21/12 a 27/12". */
export function noPeriodo(p: PeriodoDoFinanceiro, hoje: string): string {
  if (p.modo === "mes") return `em ${mesAnoDoDia(p.de)}`;
  if (p.de === p.ate) return p.de === hoje ? "hoje" : `em ${faixa(p)}`;
  return `de ${faixa(p)}`;
}

/** "contra 21/12" beside the variation. */
export const contra = (antes: Intervalo) => `contra ${faixa(antes)}`;
