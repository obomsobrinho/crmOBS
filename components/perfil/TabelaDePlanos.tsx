"use client";

import { Check, X } from "lucide-react";
import { PLAN_ORDER, type PlanKey } from "@/lib/billing";
import { BRAND } from "@/lib/brand";
import {
  PLANO_EM_DESTAQUE,
  SELO_DO_PLANO,
  linhasDoPlano,
  resumoDoPlano,
} from "@/lib/planos-na-tela";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";

// A TABELA DE PREÇOS (decisões do dono, 03/12/2026): o formato da seção de planos do site
// (página /atenda): três cartões de vidro lado a lado (`.cartao-vidro`, app/globals.css),
// selo, nome, preço grande "/mês", a lista e o botão no pé. A lista tem as MESMAS linhas
// nos três, na mesma ordem (`linhasDoPlano`, `lib/planos-na-tela.ts`): o que o plano tem
// leva o check verde num círculo verde-claro (tokens `ok`), o que não tem leva um X e
// a linha fica apagada; as linhas com número mostram o número de cada plano. O do meio
// ("Mais vendido") é maior, com o vidro tingido da marca e o botão premium do site; os
// outros têm botão contornado. No celular os cartões empilham com o "Mais vendido"
// primeiro. O plano da assinatura viva é marcado no cartão dele. Usada pelo Perfil e pelo
// passo 1 do modal de cobrança.

/**
 * O cabeçalho da escolha de planos, centralizado, igual no Perfil e no /regularizar (dono,
 * 03/12/2026, texto do site com "seu atendimento" no lugar de "sua clínica"). "entre em
 * contato" abre o WhatsApp da OBS (`BRAND.whatsappAjuda`, o mesmo número do site).
 */
export function CabecaDosPlanos({ passo }: { passo?: string }) {
  return (
    <div className="mx-auto max-w-3xl space-y-2 text-center" data-slot="cabeca-dos-planos">
      {passo && <p className="text-legenda text-ink-2">{passo}</p>}
      <DialogTitle className="text-pagina font-bold text-balance md:text-pagina">Confira o plano que melhor se encaixa na sua operação.</DialogTitle>
      <DialogDescription className="mx-auto max-w-xl text-balance">
        Se tiver dúvidas,{" "}
        <Button asChild variant="link" size="none" className="inline font-semibold">
          <a href={BRAND.whatsappAjuda} target="_blank" rel="noreferrer">
            entre em contato
          </a>
        </Button>{" "}
        com nossos especialistas. Estamos prontos para ajudar você a levar seu atendimento ao próximo nível.
      </DialogDescription>
    </div>
  );
}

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
      <div className="grid gap-6 pt-4 md:grid-cols-3 md:items-stretch md:gap-4 md:pt-6 md:pb-3">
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
                "cartao-vidro flex flex-col p-5",
                destaque && "cartao-vidro-destaque z-10 max-md:order-first md:-my-3 md:px-6 md:py-8",
              )}
            >
              <Badge
                variant={destaque ? "nao-lidas" : "sugestao"}
                data-slot="selo-do-plano"
                className={cn(
                  // eslint-disable-next-line atenda/aparencia -- a tabela de preços fica como o dono aprovou
                  "absolute -top-3 left-1/2 h-6 -translate-x-1/2 whitespace-nowrap px-3 text-legenda uppercase tracking-wide",
                  !destaque && "bg-raised",
                )}
              >
                {SELO_DO_PLANO[k]}
              </Badge>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-pagina font-bold">{p.nome}</h3>
                {eAtual && (
                  <Badge variant="estado-bom" data-slot="plano-atual">
                    Seu plano
                  </Badge>
                )}
              </div>
              <p className="mt-1 flex items-baseline gap-1">
                <span className="text-pagina tabular-nums">R$ {p.preco}</span>
                <span className="text-apoio text-ink-2">/mês</span>
              </p>
              <ul className="mt-4 flex-1 space-y-2" data-slot="linhas-do-plano">
                {linhasDoPlano(k).map((l) => (
                  <li
                    key={l.texto}
                    data-tem={l.tem ? "sim" : "nao"}
                    className={cn("flex gap-2 text-apoio font-normal", l.tem ? "text-ink-2" : "text-ink-3 opacity-60")}
                  >
                    {l.tem ? (
                      <span className="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-ok-surface text-ok-ink">
                        <Check size={12} strokeWidth={3} aria-hidden />
                      </span>
                    ) : (
                      <span className="mt-px flex size-[18px] shrink-0 items-center justify-center text-ink-3">
                        <X size={14} strokeWidth={2.5} aria-hidden />
                      </span>
                    )}
                    <span>
                      {l.texto}
                      {!l.tem && <span className="sr-only"> (não incluso)</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <Button
                className="mt-5 w-full justify-center rounded-full"
                size="field"
                variant={destaque ? "premium" : "outline"}
                disabled={eAtual}
                onClick={() => aoEscolher(k)}
              >
                {eAtual ? "Seu plano atual" : rotuloDoBotao(k)}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
