"use client";

import { Button } from "@/components/ui/button";
import { dinheiro, rotuloDaParcela } from "@/lib/financeiro";
import { diaBR, diaIsoSP } from "@/lib/fuso";
import { cn } from "@/lib/utils";
import type { LinhaDeParcela } from "../api/fonte";
import { useFinanceiro } from "./contexto";
import { nomeNaTela, prazo } from "./pecas";

/** One installment of the list: who, what, how much is left, when. A click opens the customer. */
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
  const paga = l.saldo === 0;
  const quando = paga ? { atrasada: false, texto: l.quitadaEm ? `Paga em ${diaBR(diaIsoSP(Date.parse(l.quitadaEm)))}` : "Paga" } : prazo(l.vencimento, hoje);
  const complemento = [l.descricao, rotuloDaParcela(l.tipo, l.ordem, l.ordemTotal), l.referencia]
    .filter(Boolean)
    .join(" · ");
  // With more than one part or a partial payment, the value missing is not the whole: say of how much.
  const deQuanto = !paga && l.total > l.saldo;

  return (
    <li className="flex flex-wrap items-center gap-x-2 rounded-lg border border-line-soft pr-2" data-financeiro="linha">
      <Button variant="linha" size="linha-alta" className="min-w-0 flex-1 basis-56 flex-row items-center rounded-lg py-2.5" onClick={onAbrir}>
        <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
          <span className="w-full truncate text-corpo font-semibold">{nomeNaTela(l.contatoNome, l.phone)}</span>
          <span className="w-full truncate text-legenda font-normal text-ink-3">{complemento}</span>
          <span className={cn("text-legenda font-normal", quando.atrasada ? "text-danger-ink" : "text-ink-2")}>{quando.texto}</span>
        </span>
        <span className="shrink-0 text-right text-corpo font-semibold tabular-nums">
          {deQuanto && <span className="block text-legenda font-normal text-ink-3">Falta</span>}
          {dinheiro(paga ? l.pago : l.saldo)}
          {deQuanto && <span className="block text-legenda font-normal text-ink-3">de {dinheiro(l.total)}</span>}
        </span>
      </Button>
      {!paga && !leitura && (
        <Button variant="outline" size="control" className="ml-auto shrink-0 max-sm:mb-2 max-md:h-11" onClick={onPagar}>
          Registrar pagamento
        </Button>
      )}
    </li>
  );
}
