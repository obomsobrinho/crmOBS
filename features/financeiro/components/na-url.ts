"use client";

import { parseAsInteger, parseAsString, parseAsStringLiteral, useQueryStates } from "nuqs";
import { parametroDeBusca } from "@/lib/url";

// The Financeiro screen in the URL (docs/plano-dados-e-estado.md, 2.8): tab, filter, month, search
// and the charge the customer sheet was opened from. With no `filtro` the list shows every open installment, the late ones first.

export const ABAS = ["receber", "falta", "pagar"] as const;
export type Aba = (typeof ABAS)[number];

const PARAMETROS = {
  aba: parseAsStringLiteral(ABAS),
  filtro: parseAsStringLiteral(["atrasadas", "a_vencer", "recebidos"] as const),
  contas: parseAsStringLiteral(["pagas"] as const),
  mes: parseAsString,
  q: parametroDeBusca,
  cobranca: parseAsInteger,
};

export function useFinanceiroNaUrl() {
  const [u, setU] = useQueryStates(PARAMETROS);
  const mes = u.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(u.mes) ? u.mes : null;
  const cobranca = u.cobranca != null && u.cobranca > 0 ? u.cobranca : null;
  return { aba: u.aba ?? "receber", filtro: u.filtro, contas: u.contas, mes, q: u.q, cobranca, setU };
}
