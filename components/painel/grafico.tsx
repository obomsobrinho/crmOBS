"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

// O que os gráficos feitos à mão do painel dividem: a DICA (mouse, toque e setas do
// teclado) e a TABELA em texto. Quem desenha as colunas é cada gráfico; aqui não entra
// número nenhum, só a posição.

/**
 * A área de um gráfico de colunas. Cada coluna leva `data-i` (a posição) e, na peça que
 * está por cima, `data-topo`: é acima dela que a dica aparece. A coluna em foco é
 * marcada por `data-foco`, que o chamador escreve a partir do argumento de `children`.
 */
export function AreaDoGrafico({
  quantos,
  dica,
  rotulo,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  quantos: number;
  /** O conteúdo da dica da coluna `i`. */
  dica: (i: number) => React.ReactNode;
  /** O nome do gráfico para o leitor de tela. */
  rotulo: string;
  children: (foco: number | null) => React.ReactNode;
}) {
  const caixa = React.useRef<HTMLDivElement>(null);
  const balao = React.useRef<HTMLDivElement>(null);
  const [foco, setFoco] = React.useState<number | null>(null);

  // A posição é escrita direto no nó, antes do quadro pintar: precisa da largura da dica.
  React.useLayoutEffect(() => {
    const coluna = foco === null ? null : caixa.current?.querySelector(`[data-i="${foco}"]`);
    const el = balao.current;
    if (!coluna || !el) return;
    const r = (coluna.querySelector("[data-topo]") ?? coluna).getBoundingClientRect();
    const x = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, r.left + r.width / 2 - el.offsetWidth / 2));
    const acima = r.top - el.offsetHeight - 8;
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(acima < 8 ? r.bottom + 8 : acima)}px)`;
  });

  // Rolar a página tira a coluna debaixo da dica.
  React.useEffect(() => {
    if (foco === null) return;
    const solta = () => setFoco(null);
    window.addEventListener("scroll", solta, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", solta, { capture: true });
  }, [foco]);

  function tecla(e: React.KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const i = foco ?? quantos;
    const destino = { ArrowRight: foco === null ? 0 : i + 1, ArrowLeft: i - 1, Home: 0, End: quantos - 1 }[e.key];
    if (e.key === "Escape") setFoco(null);
    else if (destino !== undefined) setFoco(Math.max(0, Math.min(quantos - 1, destino)));
    else return;
    e.preventDefault();
  }

  return (
    <div
      {...props}
      ref={caixa}
      tabIndex={0}
      role="group"
      aria-label={`${rotulo}. Use as setas para percorrer.`}
      className={className}
      onPointerOver={(e) => {
        const i = (e.target as Element).closest("[data-i]")?.getAttribute("data-i");
        if (i != null) setFoco(Number(i));
      }}
      onPointerLeave={(e) => e.pointerType !== "touch" && setFoco(null)}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && setFoco(quantos - 1)}
      onBlur={() => setFoco(null)}
      onKeyDown={tecla}
    >
      {children(foco)}
      {foco !== null &&
        createPortal(
          <div ref={balao} role="status" data-slot="painel-dica" className="painel-dica text-legenda">
            {dica(foco)}
          </div>,
          document.body
        )}
    </div>
  );
}

/** Os mesmos números em texto, para quem não vê o desenho. `relative`: o `sr-only` não pode esticar a página. */
export function TabelaDoGrafico({ titulo, colunas, linhas }: { titulo: string; colunas: string[]; linhas: (string | number)[][] }) {
  return (
    <div className="relative">
      <div className="sr-only">
        <table>
          <caption>{titulo}</caption>
          <thead>
            <tr>
              {colunas.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l[0]}>
                {l.map((v, i) => (i === 0 ? <th key={i} scope="row">{v}</th> : <td key={i}>{v}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Um item de legenda: a amostra e o texto. */
export function ItemDaLegenda({ amostra, children, ...props }: React.ComponentProps<"li"> & { amostra: React.ReactNode }) {
  return (
    <li {...props} className="flex items-center gap-1.5">
      {amostra}
      <span>{children}</span>
    </li>
  );
}

/** A amostra quadrada de 10px de uma legenda. */
export function Amostra({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px]", className)} style={style} />;
}
