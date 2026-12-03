"use client";

import { Check } from "lucide-react";
import { PLAN_ORDER, type PlanKey } from "@/lib/billing";
import { degrauDoPlano, LINHA_DO_ATENDENTE_EXTRA, resumoDoPlano } from "@/lib/planos-na-tela";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cardVariants } from "@/components/ui/card";

// A TABELA DE PREÇOS (ajuste do dono, 03/12/2026, nas referências que ele mandou): cartões
// lado a lado, o destacado com moldura da marca e o único botão cheio, nome, preço grande,
// botão e "Tudo do <anterior> e mais:" com a lista. Só planos, preços e limites do código
// (`lib/planos-na-tela.ts`): nada de selo de venda, desconto ou plano anual. O único selo é
// "Seu plano", que é fato. No celular os cartões empilham. Usada pelo Perfil ("Escolher
// plano" / "Trocar de plano") e pelo passo 1 do modal de cobrança.

export default function TabelaDePlanos({
  atual,
  destaque,
  rotuloDoBotao,
  aoEscolher,
}: {
  /** O plano da assinatura viva, que ganha o selo e não se escolhe de novo. */
  atual: PlanKey | null;
  /** O cartão em evidência (o próximo degrau, ou o do link do site). */
  destaque: PlanKey;
  rotuloDoBotao: (k: PlanKey) => string;
  aoEscolher: (k: PlanKey) => void;
}) {
  return (
    <div data-slot="tabela-de-planos">
      <div className="grid gap-4 pt-3 md:grid-cols-3 md:items-stretch">
        {PLAN_ORDER.map((k) => {
          const p = resumoDoPlano(k);
          const degrau = degrauDoPlano(k);
          const eAtual = atual === k;
          const emDestaque = !eAtual && destaque === k;
          return (
            <div
              key={k}
              data-slot="cartao-plano"
              data-plano={k}
              data-destaque={emDestaque || undefined}
              className={cn(
                cardVariants({ variant: emDestaque ? "conteudo" : "secao" }),
                "relative flex flex-col p-5",
                emDestaque && "border-brand-line ring-1 ring-brand-line",
                eAtual && "border-brand-line",
              )}
            >
              {eAtual && (
                <Badge variant="sugestao" className="absolute -top-2.5 left-1/2 -translate-x-1/2">
                  Seu plano
                </Badge>
              )}
              <h3 className="text-cartao">{p.nome}</h3>
              <p className="mt-3 flex items-baseline gap-1">
                <span className="text-pagina tabular-nums">R$ {p.preco}</span>
                <span className="text-apoio text-ink-2">/mês</span>
              </p>
              <Button
                className="mt-4 w-full justify-center"
                size="field"
                variant={emDestaque ? "brand" : "outline"}
                disabled={eAtual}
                onClick={() => aoEscolher(k)}
              >
                {eAtual ? "Seu plano" : rotuloDoBotao(k)}
              </Button>
              <p className="mt-5 text-apoio text-ink-2">{degrau.titulo}</p>
              <ul className="mt-3 space-y-2.5">
                {degrau.itens.map((item) => (
                  <li key={item} className="flex gap-2.5 text-apoio">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand-surface text-brand-ink">
                      <Check size={11} strokeWidth={3} />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-center text-legenda text-ink-2">{LINHA_DO_ATENDENTE_EXTRA}</p>
    </div>
  );
}
