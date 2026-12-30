"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Paginação numerada (29/10/2026, dono, nas tabelas da prospecção): "Mostrando
 * 11 a 20 de 137" à esquerda e Anterior, as páginas e Próxima à direita. As
 * páginas mostram a primeira, a última e duas em volta da atual, com "…" no
 * buraco. No celular (abaixo de 768px) ficam só a primeira, a atual e a última,
 * com alvos de 44px, para caber numa linha. A página ativa usa o `chip` aceso (`aria-pressed`) e `aria-current`.
 * Quem chama guarda a página e lê o pedaço dela; esta peça só desenha.
 */

/** As páginas visíveis: 1 … 4 5 [6] 7 8 … 14. `null` é o "…". */
export function paginasVisiveis(atual: number, total: number): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const meio = [atual - 1, atual, atual + 1].filter((p) => p > 1 && p < total);
  const lista: (number | null)[] = [1];
  if (meio[0] > 2) lista.push(null);
  lista.push(...meio);
  if (meio[meio.length - 1] < total - 1) lista.push(null);
  lista.push(total);
  return lista;
}

/**
 * A mesma lista para o celular: `noCelular` diz o que só um dos tamanhos mostra.
 * Cada sequência de páginas escondidas vira um único "…".
 */
function comCelular(atual: number, total: number) {
  const lista = paginasVisiveis(atual, total);
  const fica = (p: number | null) => p === 1 || p === total || p === atual;
  const itens: { p: number | null; so?: "celular" | "largo" }[] = [];
  for (let i = 0; i < lista.length; ) {
    if (fica(lista[i])) {
      itens.push({ p: lista[i++] });
      continue;
    }
    let fim = i;
    while (fim < lista.length && !fica(lista[fim])) fim++;
    const trecho = lista.slice(i, fim);
    if (!trecho.includes(null)) itens.push({ p: null, so: "celular" });
    for (const p of trecho) itens.push({ p, so: p === null ? undefined : "largo" });
    i = fim;
  }
  return itens;
}

function Paginacao({
  pagina,
  porPagina,
  total,
  aoMudar,
  className,
  ...props
}: Omit<React.ComponentProps<"nav">, "children"> & {
  /** A página atual, a partir de 1. */
  pagina: number;
  porPagina: number;
  total: number;
  aoMudar: (p: number) => void;
}) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const de = total === 0 ? 0 : (pagina - 1) * porPagina + 1;
  const ate = Math.min(total, pagina * porPagina);
  return (
    <nav
      {...props}
      data-slot="paginacao"
      aria-label="Páginas"
      className={cn("flex flex-wrap items-center justify-between gap-3", className)}
    >
      <p className="text-legenda tabular-nums text-ink-3" data-slot="paginacao-texto" aria-live="polite">
        {total === 0 ? "Nenhum resultado" : `Mostrando ${de} a ${ate} de ${total}`}
      </p>
      {paginas > 1 && (
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-chrome"
            className="max-md:size-11"
            aria-label="Página anterior"
            disabled={pagina <= 1}
            onClick={() => aoMudar(pagina - 1)}
            data-slot="paginacao-anterior"
          >
            <ChevronLeft size={14} />
          </Button>
          {comCelular(pagina, paginas).map(({ p, so }, i) =>
            p === null ? (
              <span key={`v${i}`} aria-hidden className={cn("w-6 text-center text-legenda text-ink-3", so === "celular" && "md:hidden")}>
                …
              </span>
            ) : (
              <Button
                key={p}
                variant="chip"
                size="chip"
                className={cn(
                  "min-w-[var(--h-chrome)] justify-center tabular-nums max-md:h-11 max-md:min-w-11",
                  so === "largo" && "max-md:hidden",
                )}
                aria-pressed={p === pagina}
                aria-current={p === pagina ? "page" : undefined}
                aria-label={`Página ${p}`}
                onClick={() => aoMudar(p)}
                data-slot="paginacao-pagina"
                data-pagina={p}
              >
                {p}
              </Button>
            ),
          )}
          <Button
            variant="outline"
            size="icon-chrome"
            className="max-md:size-11"
            aria-label="Próxima página"
            disabled={pagina >= paginas}
            onClick={() => aoMudar(pagina + 1)}
            data-slot="paginacao-proxima"
          >
            <ChevronRight size={14} />
          </Button>
        </div>
      )}
    </nav>
  );
}

export { Paginacao };
