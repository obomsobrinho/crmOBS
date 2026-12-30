"use client";

import { dinheiro } from "@/lib/financeiro";
import { diaMesLimpoSP } from "@/lib/fuso";
import { cn } from "@/lib/utils";

// Pieces of the money and the dates in the tabbed contact card.

export interface NumerosDaPessoa {
  total: number;
  pago: number;
  saldo: number;
  atrasado: number;
}

/** What is missing, how much of the whole was paid, is late and is still to come. */
export function NumerosDoContato({ numeros: { total, pago, saldo, atrasado }, acao }: { numeros: NumerosDaPessoa; acao?: React.ReactNode }) {
  const aVencer = saldo - atrasado;
  return (
    <div className="flex flex-col gap-3" data-financeiro="numeros">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-apoio text-ink-2">{saldo > 0 ? "Falta receber" : total > 0 ? "Tudo pago" : "Nada a receber"}</p>
          <p className="break-words text-numero tabular-nums" data-financeiro="falta">
            {dinheiro(saldo > 0 ? saldo : total)}
          </p>
        </div>
        {acao}
      </div>
      {total > 0 && (
        <>
          <div aria-hidden className="barra-do-dinheiro h-3">
            {pago > 0 && <span className="bg-ok" style={{ flex: `${pago} 0 0` }} />}
            {atrasado > 0 && <span className="bg-danger" style={{ flex: `${atrasado} 0 0` }} />}
            {aVencer > 0 && <span className="a-vencer" style={{ flex: `${aVencer} 0 0` }} />}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-apoio tabular-nums text-ink-2">
            {pago > 0 && (
              <Parte marca="bg-ok">
                Pago <strong className="text-ink">{dinheiro(pago)}</strong> de {dinheiro(total)}
              </Parte>
            )}
            {atrasado > 0 && (
              <Parte marca="bg-danger" className="text-danger-ink">
                Atrasado <strong>{dinheiro(atrasado)}</strong>
              </Parte>
            )}
            {aVencer > 0 && (
              <Parte marca="a-vencer">
                A vencer <strong className="text-ink">{dinheiro(aVencer)}</strong>
              </Parte>
            )}
          </ul>
        </>
      )}
    </div>
  );
}

function Parte({ marca, className, children }: { marca: string; className?: string; children: React.ReactNode }) {
  return (
    <li className={cn("flex items-center gap-1.5", className)}>
      <span aria-hidden className={cn("marca-do-dinheiro", marca)} />
      <span>{children}</span>
    </li>
  );
}

/** The day in a 52px tile: "17" over "jan". */
export function DiaEmQuadro({ dia, tom = "neutro" }: { dia: string; tom?: "neutro" | "marca" | "perigo" }) {
  const [numero, mes] = diaMesLimpoSP(`${dia}T15:00:00.000Z`).split(" ");
  return (
    <span
      className={cn(
        "flex size-13 shrink-0 flex-col items-center justify-center rounded-lg",
        tom === "marca" ? "bg-brand-surface text-brand-ink" : tom === "perigo" ? "bg-danger-surface text-danger-ink" : "bg-bloco text-ink"
      )}
    >
      <span className="text-pagina leading-5 tabular-nums">{numero}</span>
      <span className="text-legenda leading-4">{mes}</span>
    </span>
  );
}
