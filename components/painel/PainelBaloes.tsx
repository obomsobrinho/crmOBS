"use client";

import * as React from "react";
import Balaozinho from "@/components/painel/Balaozinho";
import { ItemDaLegenda } from "@/components/painel/grafico";
import { baloesDaAutonomia } from "@/lib/painel";
import { numeroBR } from "@/lib/format";

/** A altura de um balão em relação à largura, e o maior que ele fica. */
const PROPORCAO = 0.92;
const MAIOR = 42;

/** O maior balão que faz `n` caberem em `largura` x `altura`. */
function caber(n: number, largura: number, altura: number): { colunas: number; lado: number } {
  let melhor = { colunas: Math.min(n, 10), lado: 0 };
  for (let colunas = 1; colunas <= n; colunas++) {
    const lado = Math.min(largura / colunas, MAIOR);
    if (Math.ceil(n / colunas) * lado * PROPORCAO <= altura && lado >= melhor.lado) melhor = { colunas, lado };
  }
  return melhor;
}

/** Um balão por conversa: lilás quando seguiu sozinha, contorno quando alguém do time entrou. */
export default function PainelBaloes({ sozinha, total }: { sozinha: number; total: number }) {
  const caixa = React.useRef<HTMLDivElement>(null);
  const [so, setSo] = React.useState<"ia" | "time" | undefined>();
  const [espaco, setEspaco] = React.useState({ largura: 0, altura: 0 });
  const { ia, time, proporcional } = baloesDaAutonomia(sozinha, total);
  const { colunas, lado } = caber(ia + time, espaco.largura, espaco.altura);

  React.useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const mede = () => setEspaco({ largura: el.clientWidth, altura: el.clientHeight });
    mede();
    const ob = new ResizeObserver(mede);
    ob.observe(el);
    return () => ob.disconnect();
  }, []);

  return (
    <>
      <div
        ref={caixa}
        role="img"
        aria-label={`${sozinha} de ${total} conversas seguiram sem ninguém do time`}
        data-slot="painel-baloes"
        data-so={so}
        className="painel-baloes"
        style={{ gridTemplateColumns: `repeat(${colunas}, ${lado}px)`, gridAutoRows: lado * PROPORCAO }}
      >
        {Array.from({ length: ia + time }, (_, i) => (
          <Balaozinho key={i} quem={i < ia ? "ia" : "time"} />
        ))}
      </div>
      <ul className="mt-auto flex flex-wrap gap-x-3.5 gap-y-0.5 text-legenda text-ink-2">
        <ItemDaLegenda
          amostra={<Balaozinho quem="ia" className="h-[13px] w-3.5" />}
          onPointerEnter={() => setSo("ia")}
          onPointerLeave={() => setSo(undefined)}
        >
          Seguiu sem ninguém do time
        </ItemDaLegenda>
        <ItemDaLegenda
          amostra={<Balaozinho quem="time" className="h-[13px] w-3.5" />}
          onPointerEnter={() => setSo("time")}
          onPointerLeave={() => setSo(undefined)}
        >
          Alguém do time entrou
        </ItemDaLegenda>
        {proporcional && (
          <li className="text-ink-3">
            Em proporção: {ia + time} balões para {numeroBR(total)} conversas
          </li>
        )}
      </ul>
    </>
  );
}
