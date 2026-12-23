import type { LucideIcon } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Lista em grupos com uma linha lateral de 2px (Conversas, 23/12/2026).
 *
 * A linha diz de quem é a vez sem pintar a conversa inteira: âmbar espera por você,
 * tracejada ninguém atende, cinza é o time, lilás é a IA. O traço e as cores moram em
 * `.linha-de-grupo` e `[data-grupo]` (app/globals.css).
 */
export type GrupoDaLinha = "espera" | "ninguem" | "time" | "ia";

export function CabecalhoDeGrupo({
  grupo,
  Icone,
  rotulo,
  total,
  className,
  ...props
}: React.ComponentProps<"li"> & {
  grupo: GrupoDaLinha;
  Icone: LucideIcon;
  rotulo: string;
  /** Ausente quando o número ainda não é certo: melhor sem número que com número errado. */
  total?: number;
}) {
  return (
    <li
      data-grupo={grupo}
      className={cn("flex h-9 items-end gap-2 pb-1.5 pl-2 pt-3.5 text-legenda font-bold text-ink", className)}
      {...props}
    >
      <Icone size={16} strokeWidth={2} className="shrink-0 text-[var(--grupo-icone)]" aria-hidden />
      <span className="min-w-0 truncate">{rotulo}</span>
      {total != null && <span className="font-semibold tabular-nums text-ink-3">{total}</span>}
    </li>
  );
}

export function ItemDeGrupo({
  grupo,
  className,
  ...props
}: React.ComponentProps<"li"> & {
  /** Ausente = lista já filtrada, sem grupo e sem linha. */
  grupo?: GrupoDaLinha;
}) {
  return <li data-grupo={grupo} className={cn("pt-[3px]", grupo && "linha-de-grupo", className)} {...props} />;
}
