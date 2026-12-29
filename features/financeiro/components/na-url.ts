"use client";

import { parseAsInteger, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { MODOS_DE_PERIODO, periodoDe, periodoLivre, type PeriodoDoFinanceiro } from "@/lib/financeiro-periodo";
import { parametroDeBusca } from "@/lib/url";

// The Financeiro screen in the URL (docs/plano-dados-e-estado.md, 2.8): tab, filter, period, search
// and the charge the customer sheet was opened from. With no `filtro` the list shows every open installment, the late ones first.

export const ABAS = ["receber", "pagar"] as const;
export type Aba = (typeof ABAS)[number];
export const FILTROS = ["atrasadas", "no_periodo", "recebidos", "a_confirmar", "previstos"] as const;
export type FiltroDaLista = (typeof FILTROS)[number];

const PARAMETROS = {
  aba: parseAsStringLiteral(ABAS),
  filtro: parseAsStringLiteral(FILTROS),
  contas: parseAsStringLiteral(["no_periodo", "pagas"] as const),
  por: parseAsStringLiteral(MODOS_DE_PERIODO),
  de: parseAsString,
  ate: parseAsString,
  q: parametroDeBusca,
  cobranca: parseAsInteger,
};

const diaValido = (d: string | null): d is string =>
  !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;
const seguro = (d: string | null) => {
  try {
    return diaValido(d) ? d : null;
  } catch {
    return null;
  }
};

export function useFinanceiroNaUrl(hoje: string) {
  const [u, setU] = useQueryStates(PARAMETROS);
  const cobranca = u.cobranca != null && u.cobranca > 0 ? u.cobranca : null;
  const de = seguro(u.de);
  const ate = seguro(u.ate);
  const modo = u.por ?? "mes";
  const periodo: PeriodoDoFinanceiro =
    modo === "livre" ? (de && ate ? periodoLivre(de, ate) : periodoDe("mes", hoje)) : periodoDe(modo, de ?? hoje);
  // The period of today is left out of the URL, so it follows the day that turns.
  const setPeriodo = (p: PeriodoDoFinanceiro) => {
    const atual = p.modo !== "livre" && periodoDe(p.modo, hoje).de === p.de;
    return setU({ por: p.modo === "mes" ? null : p.modo, de: atual ? null : p.de, ate: p.modo === "livre" ? p.ate : null });
  };
  return { aba: u.aba ?? "receber", filtro: u.filtro, contas: u.contas, q: u.q, cobranca, periodo, setPeriodo, setU };
}
