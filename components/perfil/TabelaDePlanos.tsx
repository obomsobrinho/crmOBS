"use client";

import { Check } from "lucide-react";
import { PLAN_ORDER, type PlanKey } from "@/lib/billing";
import {
  LINHA_DO_ATENDENTE_EXTRA,
  PLANO_EM_DESTAQUE,
  SELO_DO_PLANO,
  linhasDoPlano,
  resumoDoPlano,
} from "@/lib/planos-na-tela";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cardVariants } from "@/components/ui/card";

// A TABELA DE PREÇOS (decisão do dono, 03/12/2026): o formato da seção de planos do site
// (página /atenda): três cartões lado a lado, selo, nome, preço grande "/mês", a lista com
// check e o botão no pé. O do meio ("Mais vendido") é maior, com moldura e fundo da marca e
// o único botão cheio; os outros têm botão contornado. A lista é ACUMULADA (um plano maior
// nunca tem menos linhas) e o que cresce ou é novo sobre o anterior vem em negrito, com os
// textos do site e os números do código (`linhasDoPlano`, `lib/planos-na-tela.ts`). No
// celular os cartões empilham com o "Mais vendido" primeiro. O plano da assinatura viva é
// marcado no cartão dele. Usada pelo Perfil e pelo passo 1 do modal de cobrança.

export default function TabelaDePlanos({
  atual,
  rotuloDoBotao,
  aoEscolher,
}: {
  /** O plano da assinatura viva: marcado e sem botão de escolher de novo. */
  atual: PlanKey | null;
  rotuloDoBotao: (k: PlanKey) => string;
  aoEscolher: (k: PlanKey) => void;
}) {
  return (
    <div data-slot="tabela-de-planos">
      <div className="grid gap-5 pt-4 md:grid-cols-3 md:items-stretch md:gap-4 md:pt-8 md:pb-6">
        {PLAN_ORDER.map((k) => {
          const p = resumoDoPlano(k);
          const destaque = k === PLANO_EM_DESTAQUE;
          const eAtual = atual === k;
          return (
            <div
              key={k}
              data-slot="cartao-plano"
              data-plano={k}
              data-destaque={destaque || undefined}
              data-atual={eAtual || undefined}
              className={cn(
                cardVariants({ variant: destaque ? "conteudo" : "secao" }),
                "relative flex flex-col p-5",
                destaque &&
                  "z-10 border-2 border-brand-line bg-brand-surface max-md:order-first md:-my-4 md:px-6 md:py-9",
              )}
            >
              <Badge
                variant={destaque ? "nao-lidas" : "sugestao"}
                data-slot="selo-do-plano"
                className={cn(
                  "absolute -top-3 left-1/2 h-6 -translate-x-1/2 whitespace-nowrap px-3 text-legenda uppercase tracking-wide",
                  !destaque && "bg-raised",
                )}
              >
                {SELO_DO_PLANO[k]}
              </Badge>
              <div className="flex items-center justify-between gap-2">
                <h3 className={destaque ? "text-titulo font-semibold" : "text-cartao"}>{p.nome}</h3>
                {eAtual && (
                  <Badge variant="estado-bom" data-slot="plano-atual">
                    Seu plano
                  </Badge>
                )}
              </div>
              <p className="mt-2 flex items-baseline gap-1">
                <span className="text-pagina tabular-nums">R$ {p.preco}</span>
                <span className="text-apoio text-ink-2">/mês</span>
              </p>
              <ul className="mt-5 flex-1 space-y-2.5" data-slot="linhas-do-plano">
                {linhasDoPlano(k).map((l) => (
                  <li
                    key={l.texto}
                    data-novo={l.destaque || undefined}
                    className={cn("flex gap-2.5 text-apoio", l.destaque ? "font-semibold text-ink" : "text-ink-2")}
                  >
                    <Check size={15} strokeWidth={2.5} className="mt-0.5 shrink-0 text-brand-ink" />
                    <span>{l.texto}</span>
                  </li>
                ))}
              </ul>
              <Button
                className="mt-6 w-full justify-center"
                size="field"
                variant={destaque ? "brand" : "outline"}
                disabled={eAtual}
                onClick={() => aoEscolher(k)}
              >
                {eAtual ? "Seu plano atual" : rotuloDoBotao(k)}
              </Button>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-center text-legenda text-ink-2">{LINHA_DO_ATENDENTE_EXTRA}</p>
    </div>
  );
}
