"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoData } from "@/components/ui/campo-data";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  MODOS_DE_PERIODO,
  ROTULO_DO_MODO,
  contem,
  periodoDe,
  periodoLivre,
  rotuloDoPeriodo,
  vizinho,
  type ModoDePeriodo,
  type PeriodoDoFinanceiro,
} from "@/lib/financeiro-periodo";

const NOME: Record<ModoDePeriodo, string> = { dia: "Dia", semana: "Semana", mes: "Mês", livre: "Período" };

/** One period for the whole screen: day, week, month or two chosen dates. The label opens the calendar. */
export default function SeletorDoPeriodo({
  periodo: p,
  hoje,
  aoMudar,
}: {
  periodo: PeriodoDoFinanceiro;
  hoje: string;
  aoMudar: (p: PeriodoDoFinanceiro) => void;
}) {
  const trocarModo = (modo: ModoDePeriodo) =>
    // Coming back from a past period stays in it; from the one of today, goes to today.
    aoMudar(modo === "livre" ? periodoLivre(p.de, p.ate) : periodoDe(modo, contem(p, hoje) ? hoje : p.de));
  const { modo } = p;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5" data-financeiro="periodo" role="group" aria-label="Período">
      <Tabs value={modo} onValueChange={(v) => trocarModo(v as ModoDePeriodo)}>
        <TabsList variant="painel" data-on-canvas="" aria-label="Período">
          {MODOS_DE_PERIODO.map((m) => (
            <TabsTrigger key={m} value={m} variant="painel" className="max-md:h-11 max-md:min-w-11 max-md:justify-center">
              {ROTULO_DO_MODO[m]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {modo === "livre" ? (
        <div className="flex items-center gap-1.5 text-apoio text-ink-3">
          <CampoData className="w-34" aria-label="De" value={p.de} onValueChange={(d) => aoMudar(periodoLivre(d, d > p.ate ? d : p.ate))} />
          a
          <CampoData className="w-34" aria-label="Até" value={p.ate} onValueChange={(d) => aoMudar(periodoLivre(d < p.de ? d : p.de, d))} />
        </div>
      ) : (
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="icon-control" className="max-md:size-11" aria-label={`${NOME[modo]} anterior`} onClick={() => aoMudar(vizinho(p, -1))}>
            <ChevronLeft size={16} />
          </Button>
          <CampoData
            className="w-auto min-w-40 font-semibold"
            value={p.de}
            texto={rotuloDoPeriodo(p, hoje)}
            onValueChange={(d) => aoMudar(periodoDe(modo, d))}
          />
          <Button variant="ghost" size="icon-control" className="max-md:size-11" aria-label={`${modo === "semana" ? "Próxima" : "Próximo"} ${NOME[modo].toLowerCase()}`} onClick={() => aoMudar(vizinho(p, 1))}>
            <ChevronRight size={16} />
          </Button>
        </div>
      )}
      {!contem(p, hoje) && (
        <Button variant="link" size="link" className="max-md:h-11" onClick={() => aoMudar(periodoDe(modo === "livre" ? "mes" : modo, hoje))}>
          Voltar para hoje
        </Button>
      )}
    </div>
  );
}
