"use client";

import * as React from "react";
import { cardVariants } from "@/components/ui/card";
import { Amostra } from "@/components/painel/grafico";
import { fatiasDeMotivo, type ContagemDeMotivo } from "@/lib/motivos";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";

// "Por que a IA te chamou": os pedidos de ajuda ABERTOS na janela, por motivo. A contagem
// vem pronta (`contagemPorMotivo`); as fatias, de `fatiasDeMotivo`. O período é o da
// operação, onde o cartão mora (23/12/2026).

export interface MotivosDoPeriodo {
  total: number;
  itens: ContagemDeMotivo[];
}

const RAIO = 74;
const VOLTA = 2 * Math.PI * RAIO;
/** O respiro entre duas fatias, na medida do desenho. */
const VAO = 3;

export default function PainelMotivos({
  motivos: { total, itens },
  legenda,
}: {
  motivos: MotivosDoPeriodo;
  /** O período da operação ("últimos 7 dias"). */
  legenda: string;
}) {
  const [foco, setFoco] = React.useState<string | null>(null);
  const fatias = fatiasDeMotivo(itens);
  const acesa = fatias.find((f) => f.chave === foco) ?? null;
  const vao = fatias.length > 1 ? VAO : 0;
  const tamanho = (n: number) => (n / total) * VOLTA;

  return (
    <section
      data-slot="painel-motivos"
      aria-labelledby="painel-motivos-titulo"
      className={cn(cardVariants(), "flex min-w-0 flex-col px-[18px] py-4")}
    >
      <h3 id="painel-motivos-titulo" className="text-cartao text-ink">
        Por que a IA te chamou
      </h3>

      {total === 0 ? (
        <p className="m-auto py-6 text-center text-apoio text-ink-3">Ela não precisou te chamar {legenda.startsWith("últimas") ? "nas" : "nos"} {legenda}.</p>
      ) : (
        <div className="painel-rosca-caixa" onPointerLeave={() => setFoco(null)}>
          <div className="painel-rosca">
            <svg viewBox="0 0 176 176" aria-hidden data-foco={acesa ? "sim" : undefined} className="size-full -rotate-90 overflow-visible">
              {fatias.map((f, i) => (
                <circle
                  key={f.chave}
                  cx="88"
                  cy="88"
                  r={RAIO}
                  className="painel-traca"
                  stroke={`var(--chart-motivo-${f.tom})`}
                  strokeDasharray={`${Math.max(1, tamanho(f.n) - vao)} ${VOLTA}`}
                  strokeDashoffset={-fatias.slice(0, i).reduce((s, x) => s + tamanho(x.n), 0)}
                  data-foco={f.chave === foco ? "sim" : undefined}
                  onPointerEnter={() => setFoco(f.chave)}
                />
              ))}
            </svg>
            <p
              data-slot="painel-motivos-total"
              className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center text-legenda text-ink-3"
            >
              <span className="text-numero text-ink">{acesa ? acesa.n : total}</span>{" "}
              <span className="max-w-14">
                {acesa ? `de ${total} pedidos` : `${plural(total, "pedido", "pedidos")} de ajuda`}
              </span>
            </p>
          </div>
          <ul data-slot="painel-motivos-lista" className="flex min-h-28 w-full flex-col justify-center">
            {fatias.map((f) => (
              <li
                key={f.chave}
                data-motivo={f.chave}
                data-n={f.n}
                onPointerEnter={() => setFoco(f.chave)}
                className={cn("-mx-2 flex h-7 items-center gap-2 rounded-[7px] px-2 text-apoio text-ink", f.chave === foco && "bg-bloco")}
              >
                <Amostra style={{ background: `var(--chart-motivo-${f.tom})` }} />
                <span className="truncate">{f.rotulo}</span>
                <b className="ml-auto font-bold tabular-nums">{f.n}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
