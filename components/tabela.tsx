"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Paginacao } from "@/components/ui/paginacao";
import { POR_PAGINA } from "@/lib/paginacao";
import { cn } from "@/lib/utils";

// THE management table of the app (docs/plano-financeiro-tabelas.md, 3 and 8): a header line and
// hairlines, the whole row opening through a button stretched over it, numbered pages at the foot. In a
// narrow card the row becomes two or three lines (name and value first). It follows the width of its own
// box, not of the window: with the menu beside it, a tablet is as narrow as a phone here.

/** `larga`: a table with three actions needs more room before it can be a table. */
type Corte = "normal" | "larga" | "ampla";

const T = {
  /** Six columns: a table only in a really wide box. */
  ampla: {
    tabela: "@4xl:table",
    cabeca: "@4xl:not-sr-only @4xl:table-header-group",
    corpo: "@4xl:table-row-group",
    linha: "@4xl:table-row @4xl:h-13",
    celula: "@4xl:table-cell @4xl:px-2 @4xl:py-2 @4xl:first:pl-1 @4xl:last:pr-1",
    fim: "@4xl:text-right",
  },
  normal: {
    tabela: "@xl:table",
    cabeca: "@xl:not-sr-only @xl:table-header-group",
    corpo: "@xl:table-row-group",
    linha: "@xl:table-row @xl:h-13",
    celula: "@xl:table-cell @xl:px-2 @xl:py-2 @xl:first:pl-1 @xl:last:pr-1",
    fim: "@xl:text-right",
  },
  larga: {
    tabela: "@3xl:table",
    cabeca: "@3xl:not-sr-only @3xl:table-header-group",
    corpo: "@3xl:table-row-group",
    linha: "@3xl:table-row @3xl:h-13",
    celula: "@3xl:table-cell @3xl:px-2 @3xl:py-2 @3xl:first:pl-1 @3xl:last:pr-1",
    fim: "@3xl:text-right",
  },
} as const;

export interface Coluna {
  titulo: string;
  /** Width in table form, as a class (`w-32`); the one with none takes what is left. */
  largura?: string;
  direita?: boolean;
  /** The title is read, not shown (the actions). */
  oculto?: boolean;
}

export function Tabela({
  colunas,
  children,
  corte = "normal",
  esmaecida,
  rotulo,
}: {
  colunas: Coluna[];
  children: React.ReactNode;
  corte?: Corte;
  /** Another page is on the way: the rows of this one stay, dimmed, so nothing jumps. */
  esmaecida?: boolean;
  rotulo: string;
}) {
  return (
    <div className="@container min-w-0">
      <table
        aria-label={rotulo}
        aria-busy={esmaecida}
        className={cn("block w-full table-fixed border-collapse text-left transition-opacity", T[corte].tabela, esmaecida && "opacity-50")}
        data-tabela="lista"
      >
        <thead className={cn("sr-only", T[corte].cabeca)}>
          <tr className="border-b border-line">
            {colunas.map((c) => (
              <th key={c.titulo} scope="col" className={cn("px-2 py-2 text-rotulo text-ink-3 first:pl-1 last:pr-1", c.largura, c.direita && "text-right")}>
                <span className={c.oculto ? "sr-only" : undefined}>{c.titulo}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={cn("block", T[corte].corpo)}>{children}</tbody>
      </table>
    </div>
  );
}

/** Stacked, a row is as tall as its lines; as a table row, 52px is its minimum (a cell with more grows it). */
export function Linha({ corte = "normal", children, className, ...props }: React.ComponentProps<"tr"> & { corte?: Corte }) {
  return (
    <tr
      {...props}
      className={cn(
        "relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-line-soft px-1 py-2.5 transition-colors last:border-b-0 hover:bg-[var(--active-bg)]",
        T[corte].linha,
        className
      )}
    >
      {children}
    </tr>
  );
}

/**
 * Where the cell goes when the row is stacked: `nome` and `valor` on the first line, `resto` on the
 * lines under the name, `acao` at the right of them.
 */
type Papel = "nome" | "valor" | "resto" | "acao" | "acaoLarga";

const PAPEL: Record<Papel, string> = {
  nome: "col-start-1 row-start-1 min-w-0",
  valor: "col-start-2 row-start-1 justify-self-end text-right",
  resto: "col-start-1 min-w-0",
  acao: "col-start-2 row-span-2 row-start-2 justify-self-end self-end",
  /** Several buttons: a line of their own. */
  acaoLarga: "col-span-2 justify-self-end pt-1.5",
};

export function Celula({
  papel,
  corte = "normal",
  className,
  ...props
}: React.ComponentProps<"td"> & { papel: Papel; corte?: Corte }) {
  return (
    <td
      {...props}
      className={cn("block p-0 align-middle", PAPEL[papel], T[corte].celula, papel !== "nome" && papel !== "resto" && T[corte].fim, className)}
    />
  );
}

// The ::after covers the row: the click and the pointer of the whole line.
const COBRE_A_LINHA = "max-w-full text-left text-corpo font-semibold after:absolute after:inset-0";

/** The name of the row: one line, and the click of the whole row (a button, or a link with `href`). */
export function NomeDaLinha({ nome, aoAbrir, href, atual }: { nome: string; aoAbrir?: () => void; href?: string; atual?: boolean }) {
  if (href) {
    return (
      <Button asChild variant="nu" size="none" className={COBRE_A_LINHA}>
        <Link href={href} title={nome} aria-current={atual ? "page" : undefined}>
          <span className="truncate">{nome}</span>
        </Link>
      </Button>
    );
  }
  if (!aoAbrir) {
    return (
      <span className="block truncate text-corpo font-semibold" title={nome}>
        {nome}
      </span>
    );
  }
  return (
    <Button
      variant="nu"
      size="none"
      title={nome}
      className={COBRE_A_LINHA}
      onClick={aoAbrir}
    >
      <span className="truncate">{nome}</span>
    </Button>
  );
}

/** An action of the row stays above the stretched button. */
export function AcoesDaLinha({ className, ...props }: React.ComponentProps<"div">) {
  return <div {...props} className={cn("relative z-10 flex items-center justify-end gap-1.5", className)} />;
}

/** The page a table is on (from 1). */
export interface Paginas {
  pagina: number;
  aoMudar: (n: number) => void;
}

export function RodapeDaLista({ total, paginas, porPagina = POR_PAGINA }: { total: number; paginas: Paginas; porPagina?: number }) {
  if (!total) return null;
  return (
    <Paginacao
      className="border-t border-line-soft px-1 pt-3"
      pagina={paginas.pagina}
      porPagina={porPagina}
      total={total}
      aoMudar={paginas.aoMudar}
    />
  );
}
