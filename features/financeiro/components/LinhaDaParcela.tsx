"use client";

import { Button } from "@/components/ui/button";
import { dinheiro, rotuloDaParcela } from "@/lib/financeiro";
import { diaBR, diaMes } from "@/lib/fuso";
import { cn } from "@/lib/utils";
import type { LinhaDeParcela } from "../api/fonte";
import { useFinanceiro } from "./contexto";
import { nomeNaTela, prazo } from "./pecas";
import { AcoesDaLinha, Celula, Linha, NomeDaLinha } from "@/components/tabela";

/** One installment of the list: who, what, when, how much is left. A click opens the customer. */
export default function LinhaDaParcela({
  linha: l,
  onAbrir,
  onPagar,
}: {
  linha: LinhaDeParcela;
  onAbrir: () => void;
  onPagar: () => void;
}) {
  const { hoje, leitura } = useFinanceiro();
  const quando = prazo(l.vencimento, hoje);
  const ordem = rotuloDaParcela(l.tipo, l.ordem, l.ordemTotal);
  const legenda = [ordem, l.referencia].filter(Boolean).join(" · ");
  const data = l.vencimento.slice(0, 4) === hoje.slice(0, 4) ? diaMes(l.vencimento) : diaBR(l.vencimento);
  const dias = quando.atrasada ? quando.texto.replace("Atrasada ", "") : quando.texto === "Vence hoje" ? "hoje" : null;
  // Only THIS installment partly paid: say of how much.
  const parcial = l.saldo < l.valor;

  return (
    <Linha data-financeiro="linha">
      <Celula papel="nome">
        <NomeDaLinha nome={nomeNaTela(l.contatoNome, l.phone)} aoAbrir={onAbrir} />
      </Celula>
      <Celula papel="resto">
        <span className="block truncate text-apoio text-ink-2" title={l.descricao}>
          {l.descricao}
        </span>
        {legenda && <span className="block truncate text-legenda text-ink-3">{legenda}</span>}
      </Celula>
      <Celula papel="resto" className="text-apoio tabular-nums">
        <span className="@xl:block">
          <span className="@xl:sr-only">{quando.atrasada ? "Venceu " : "Vence "}</span>
          {data}
        </span>
        {dias && (
          <span className={cn("text-legenda @xl:block", quando.atrasada ? "text-danger-ink" : "text-ink-3", "@max-xl:ml-1.5")}>
            {quando.atrasada && <span className="sr-only">Atrasada </span>}
            {dias}
          </span>
        )}
      </Celula>
      <Celula papel="valor" className="whitespace-nowrap">
        <span className="block text-corpo font-bold tabular-nums">{dinheiro(l.saldo)}</span>
        {parcial && <span className="block text-legenda tabular-nums text-ink-3">de {dinheiro(l.valor)}</span>}
      </Celula>
      {!leitura && (
        <Celula papel="acao">
          <AcoesDaLinha>
            <Button variant="outline" size="chrome" className="max-md:h-11 max-md:px-3" onClick={onPagar}>
              Receber
            </Button>
          </AcoesDaLinha>
        </Celula>
      )}
    </Linha>
  );
}
