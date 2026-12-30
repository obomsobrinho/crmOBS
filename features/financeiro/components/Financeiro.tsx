"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CreditCard, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cardVariants } from "@/components/ui/card";
import { AreaRolavel, DISSOLVER_LISTA } from "@/components/ui/dissolver-rolagem";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { chavesDoFinanceiro } from "../api/chaves";
import { useFaltaLancarTotal, usePrevistosTotal } from "../hooks/useFinanceiro";
import APagar from "./APagar";
import AReceber from "./AReceber";
import ConfiguracoesDialogo from "./ConfiguracoesDialogo";
import { FaixaDeErro, ProvedorDoFinanceiro, useFinanceiro, type AmbienteDoFinanceiro } from "./contexto";
import FaltaLancar, { type Resolvidos } from "./FaltaLancar";
import FichaDoCliente from "./FichaDoCliente";
import NovaCobranca, { type InicioDaCobranca } from "./NovaCobranca";
import { useFinanceiroNaUrl, type Aba } from "./na-url";
import NumerosDoDono, { type DestinoDoNumero } from "./NumerosDoDono";
import Previstos from "./Previstos";
import RegistrarPagamento from "./RegistrarPagamento";
import SeletorDoPeriodo from "./SeletorDoPeriodo";

/** The Financeiro screen (docs/plano-financeiro.md, section 8). */
export default function Financeiro({ ambiente, agendaAtiva }: { ambiente: AmbienteDoFinanceiro; agendaAtiva: boolean }) {
  return (
    <ProvedorDoFinanceiro ambiente={ambiente}>
      <Tela agendaAtiva={agendaAtiva} />
    </ProvedorDoFinanceiro>
  );
}

function Tela({ agendaAtiva }: { agendaAtiva: boolean }) {
  const { fonte, dono, leitura, hoje } = useFinanceiro();
  const url = useFinanceiroNaUrl(hoje);
  const qc = useQueryClient();
  // Never of the typed text: the count of "A confirmar" is of everything.
  const total = useFaltaLancarTotal(fonte);
  const previstos = usePrevistosTotal(fonte, "");
  const [resolvidos, setResolvidos] = useState<Resolvidos>({});
  const [nova, setNova] = useState<InicioDaCobranca | null>(null);
  const [pagando, setPagando] = useState<{ cobrancaId: number; parcelaId?: number } | null>(null);
  const [configurando, setConfigurando] = useState(false);
  // Leaving the screen forgets the rows kept with "Desfazer": the next visit reads the list again.
  useEffect(() => () => qc.removeQueries({ queryKey: chavesDoFinanceiro.faltaLancarListas() }), [qc]);

  // With the agenda on, or with something in them.
  const mostraAConfirmar = agendaAtiva || (total.data ?? 0) > 0 || (url.filtro === "a_confirmar" && total.isPending);
  const mostraPrevistos = agendaAtiva || (previstos.data?.quantidade ?? 0) > 0 || (url.filtro === "previstos" && previstos.isPending);
  const aba: Aba = url.aba === "pagar" && !dono ? "receber" : url.aba;
  // The attendant picks a period only for the lists that are of a period.
  const comPeriodo = dono || url.filtro === "recebidos" || url.filtro === "no_periodo";

  const irPara = (d: DestinoDoNumero) =>
    void url.setU({
      q: null,
      aba: d === "a_pagar" || d === "pagas" ? "pagar" : null,
      contas: d === "pagas" ? "pagas" : d === "a_pagar" ? "no_periodo" : null,
      filtro: d === "recebidos" || d === "atrasadas" ? d : d === "a_receber" ? "no_periodo" : null,
    });

  const segmento = dono && (
    <Tabs value={aba} onValueChange={(v) => void url.setU({ aba: v === "receber" ? null : (v as Aba), q: null, filtro: null, contas: null })}>
      <TabsList variant="painel" aria-label="A receber ou a pagar" className="rounded-lg border border-line p-0.5 max-sm:w-full">
        <TabsTrigger variant="painel" value="receber" className="max-md:h-11 max-sm:flex-1 max-sm:justify-center">
          A receber
        </TabsTrigger>
        <TabsTrigger variant="painel" value="pagar" className="max-md:h-11 max-sm:flex-1 max-sm:justify-center">
          A pagar
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-financeiro="tela">
      <AreaRolavel tamanho={DISSOLVER_LISTA} className="flex min-h-0 flex-1 flex-col max-md:px-3 max-md:pb-6 max-md:pt-2 md:pb-3">
        <div className="painel-tela max-md:gap-2">
          <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1 md:min-h-[60px]">
            <h1 className="text-pagina">Financeiro</h1>
            {/* Hidden, it keeps its line on the phone, so the filters below do not move. */}
            <div className={cn("max-md:order-last max-md:w-full", !comPeriodo && "invisible md:hidden")} inert={!comPeriodo}>
              <SeletorDoPeriodo periodo={url.periodo} hoje={hoje} aoMudar={(p) => void url.setPeriodo(p)} />
            </div>
            {!leitura && (
              <div className="ml-auto flex items-center gap-2">
                {dono && (
                  <Button
                    variant="ghost"
                    size="field"
                    className="px-3 max-md:h-11 max-md:min-w-11"
                    aria-label="Formas de pagamento"
                    onClick={() => setConfigurando(true)}
                  >
                    <CreditCard size={15} />
                    <span className="max-md:hidden">Formas de pagamento</span>
                  </Button>
                )}
                <Button size="field" className="px-4 max-md:h-11" onClick={() => setNova({})}>
                  <Plus size={15} />
                  Nova cobrança
                </Button>
              </div>
            )}
          </header>
          {leitura && <p className="px-1 text-apoio text-ink-2">Conta em modo de leitura: nada muda até regularizar.</p>}
          {dono && <NumerosDoDono periodo={url.periodo} lado={aba} irPara={irPara} />}
          <section className={cn(cardVariants(), "flex min-w-0 flex-col gap-4 p-[18px] max-md:gap-2.5 max-md:p-3")} aria-label="Cobranças e contas">
            <FaixaDeErro />
            {aba === "receber" ? (
              <AReceber
                lado={segmento}
                periodo={url.periodo}
                aConfirmar={mostraAConfirmar ? (total.data ?? 0) : null}
                comPrevistos={mostraPrevistos}
                onPagar={(cobrancaId, parcelaId) => setPagando({ cobrancaId, parcelaId })}
                listaAConfirmar={(busca) => (
                  <FaltaLancar busca={busca} resolvidos={resolvidos} setResolvidos={setResolvidos} onLancar={setNova} />
                )}
                listaDePrevistos={(busca) => <Previstos busca={busca} />}
              />
            ) : (
              <APagar periodo={url.periodo} lado={segmento} />
            )}
          </section>
        </div>
      </AreaRolavel>
      <FichaDoCliente cobrancaId={url.cobranca} onFechar={() => void url.setU({ cobranca: null })} />
      {nova && <NovaCobranca inicio={nova} onFechar={() => setNova(null)} />}
      {pagando && <RegistrarPagamento {...pagando} onFechar={() => setPagando(null)} />}
      {configurando && dono && <ConfiguracoesDialogo onFechar={() => setConfigurando(false)} />}
    </div>
  );
}
