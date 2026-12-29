"use client";

import { useState } from "react";
import { somarMeses, type ParcelaNova } from "@/lib/financeiro";

export type LinhaDoPlano = { vencimento: string; valor: number | null };

/**
 * The editable preview of a split. Dates and values are kept apart: changing a value or the total
 * never loses an edited date. Edited values last while what generates them (`base`) is the same;
 * after that `recalculado` says so. The first monthly date drags the months that were not edited;
 * the dates of a charge being corrected (`inicial`) stay until then, but were not edited here.
 */
export function usePlanoEditavel(
  gerado: ParcelaNova[] | null,
  base: string,
  primeiraMensal: number,
  inicial?: ParcelaNova[]
) {
  const [datas, setDatas] = useState<Record<number, string>>({});
  const [valores, setValores] = useState<{ base: string; v: Record<number, number | null> } | null>(() =>
    inicial ? { base, v: Object.fromEntries(inicial.map((l, i) => [i, l.valor])) } : null
  );
  const atuais = valores?.base === base ? valores.v : {};
  const ancora = datas[primeiraMensal];
  const linhas: LinhaDoPlano[] | null =
    gerado?.map((l, i) => ({
      vencimento: datas[i] ?? (ancora && i > primeiraMensal ? somarMeses(ancora, i - primeiraMensal) : inicial?.[i]?.vencimento ?? l.vencimento),
      valor: i in atuais ? atuais[i] : l.valor,
    })) ?? null;
  return {
    linhas,
    /** The first date someone chose, also while there is a single installment and no preview. */
    primeira: datas[0],
    recalculado: !!gerado && !!valores && valores.base !== base,
    mudarData: (i: number, vencimento: string) => setDatas((d) => ({ ...d, [i]: vencimento })),
    mudarValor: (i: number, valor: number | null) =>
      setValores((a) => ({ base, v: { ...(a?.base === base ? a.v : {}), [i]: valor } })),
    /** For "was something edited". */
    editado: `${JSON.stringify(datas)}${JSON.stringify(valores?.v ?? null)}`,
  };
}
