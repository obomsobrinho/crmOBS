"use client";

import { Button } from "@/components/ui/button";
import { dinheiro } from "@/lib/financeiro";
import { diaBR, diaIsoSP } from "@/lib/fuso";
import { cn } from "@/lib/utils";
import type { LinhaDeParcela } from "../api/fonte";
import { useFinanceiro } from "./contexto";
import { nomeNaTela, prazo, rotuloDaParcela } from "./pecas";

/** One installment of the list: who, what, how much is left, when. A click opens the charge. */
export default function LinhaDaParcela({
  linha: l,
  onAbrir,
  onReceber,
}: {
  linha: LinhaDeParcela;
  onAbrir: () => void;
  onReceber: () => void;
}) {
  const { hoje, leitura } = useFinanceiro();
  const paga = l.saldo === 0;
  const quando = paga ? { atrasada: false, texto: l.quitadaEm ? `Paga em ${diaBR(diaIsoSP(Date.parse(l.quitadaEm)))}` : "Paga" } : prazo(l.vencimento, hoje);
  const complemento = [l.descricao, l.tipo === "unica" ? null : rotuloDaParcela(l, l.ordem, l.ordemTotal), l.referencia]
    .filter(Boolean)
    .join(" · ");
  const parcial = !paga && l.pago > 0;

  return (
    <li className="flex items-center gap-2 rounded-lg border border-line-soft pr-2" data-financeiro="linha">
      <Button variant="linha" size="linha-alta" className="min-w-0 flex-1 flex-row items-center rounded-lg py-2.5" onClick={onAbrir}>
        <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
          <span className="w-full truncate text-corpo font-semibold">{nomeNaTela(l.contatoNome, l.phone)}</span>
          <span className="w-full truncate text-legenda font-normal text-ink-3">{complemento}</span>
          <span className={cn("text-legenda font-normal", quando.atrasada ? "text-danger-ink" : "text-ink-2")}>{quando.texto}</span>
        </span>
        <span className="shrink-0 text-right text-corpo font-semibold tabular-nums">
          {parcial && <span className="block text-legenda font-normal text-ink-3">Falta</span>}
          {dinheiro(paga ? l.pago : l.saldo)}
        </span>
      </Button>
      {!paga && !leitura && (
        <Button variant="outline" size="control" className="shrink-0 max-md:h-11" onClick={onReceber}>
          Receber
        </Button>
      )}
    </li>
  );
}
