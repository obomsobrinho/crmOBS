"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import Balaozinho from "@/components/painel/Balaozinho";
import { ESPERA_AVISO_MS } from "@/lib/painel";
import { dataComDiaSP, saudacaoSP } from "@/lib/fuso";
import { agoraMs } from "@/lib/periodo";

/**
 * O topo do painel: a saudação, o dia e, ao lado, quem está esperando.
 *
 * A fila mora aqui porque `/painel` é onde o dono cai ao entrar, e o que ele precisa
 * saber primeiro é se tem gente esperando.
 */
export default function PainelTopo({ empresa, children }: { empresa: string; children: React.ReactNode }) {
  // O relógio é lido uma vez, na abertura: a saudação não muda no meio da leitura.
  const [agora] = React.useState(agoraMs);
  return (
    <header className="painel-topo">
      <div className="min-w-0">
        <h1 className="text-saudacao" suppressHydrationWarning>
          {saudacaoSP(agora)}, {empresa}
        </h1>
        <p className="mt-px text-apoio text-ink-3" suppressHydrationWarning>
          {dataComDiaSP(agora)}
        </p>
      </div>
      {children}
    </header>
  );
}

/**
 * Quem está esperando. A IDADE vem junto da contagem porque ela é a informação: "3" é
 * uma fila, "a mais antiga há 12 minutos" é um problema. Sem variação de propósito: é
 * foto de AGORA, e comparar com "agora da semana passada" não significa nada.
 *
 * Com fila, faixa âmbar (o âmbar é gente esperando). Depois de `ESPERA_AVISO_MS` o botão
 * também vira âmbar. Fila vazia ou sem medida: uma linha calma, sem faixa.
 */
export function PainelFila({
  quantas,
  esperaMs,
  espera,
  href = "/pedidos",
}: {
  /** Conversas com handoff em aberto agora. `null` = não foi possível medir. */
  quantas: number | null;
  /** Espera da mais antiga, em ms. `null` quando não há fila. */
  esperaMs: number | null;
  /** A mesma espera, já legível ("há 12 minutos"). */
  espera: string;
  href?: string;
}) {
  const urgente = !!quantas && esperaMs !== null && esperaMs >= ESPERA_AVISO_MS;
  const marcas = { "data-slot": "painel-fila", "data-urgente": urgente ? "sim" : "nao" };

  if (!quantas) {
    return (
      <p {...marcas} className="flex items-center gap-2 text-apoio text-ink-2 max-md:mt-2">
        {quantas === 0 && <CheckCircle2 size={16} className="shrink-0 text-ok-ink" aria-hidden />}
        {quantas === 0 ? "Ninguém está esperando você agora." : "Não foi possível medir a fila agora."}
      </p>
    );
  }

  return (
    <section {...marcas} className="painel-espera" aria-labelledby="painel-espera-titulo">
      <span className="flex shrink-0 gap-[3px] fill-warn">
        {Array.from({ length: Math.min(3, quantas) }, (_, i) => (
          <Balaozinho key={i} pontos className="h-[19px] w-5" />
        ))}
      </span>
      <div className="min-w-0 max-md:flex-1">
        <h2 id="painel-espera-titulo" className="text-cartao text-ink">
          <span className="tabular-nums">{quantas}</span> {quantas === 1 ? "pessoa esperando você" : "pessoas esperando você"}
        </h2>
        <p className="painel-espera-frase text-legenda">
          {espera ? `A mais antiga ${espera}. ` : ""}A IA avisou que ia verificar.
        </p>
      </div>
      <Button asChild variant={urgente ? "warn" : "brand"} className="justify-center md:ml-2.5 max-md:h-10 max-md:w-full">
        <Link href={href}>
          Ver quem está esperando
          <ArrowRight size={14} aria-hidden />
        </Link>
      </Button>
    </section>
  );
}
