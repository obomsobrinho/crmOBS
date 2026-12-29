"use client";

import { CampoData } from "@/components/ui/campo-data";
import { dinheiro } from "@/lib/financeiro";
import { CampoDeValor } from "./pecas";
import type { usePlanoEditavel } from "./plano";

/** The editable lines of a split, "1 de 4" to "4 de 4", and whether they add up to `total`. */
export default function LinhasDoPlano({
  plano,
  diferenca,
  antes = 0,
}: {
  plano: ReturnType<typeof usePlanoEditavel>;
  diferenca: number;
  /** Installments of the charge before these ones (the part already paid). */
  antes?: number;
}) {
  const { linhas } = plano;
  if (!linhas) return null;
  return (
    <>
      {plano.recalculado && (
        <p role="status" className="text-legenda text-ink-2">
          Valores recalculados.
        </p>
      )}
      <ul className="flex flex-col gap-1.5" data-financeiro="previa">
        {linhas.map((l, i) => {
          const rotulo = `${antes + i + 1} de ${antes + linhas.length}`;
          return (
            <li key={i} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[64px_minmax(0,1fr)_160px]">
              <span className="text-apoio tabular-nums text-ink-2 max-sm:col-span-2 max-sm:mt-1">{rotulo}</span>
              <CampoData value={l.vencimento} onValueChange={(v) => plano.mudarData(i, v)} aria-label={`Vencimento, ${rotulo}`} />
              <CampoDeValor valor={l.valor} aoMudar={(v) => plano.mudarValor(i, v)} aria-label={`Valor, ${rotulo}`} />
            </li>
          );
        })}
      </ul>
      {diferenca !== 0 && (
        <p role="alert" className="text-apoio text-danger-ink" data-financeiro="soma">
          A soma não fecha: {diferenca > 0 ? "faltam" : "sobram"} {dinheiro(Math.abs(diferenca))}.
        </p>
      )}
    </>
  );
}
