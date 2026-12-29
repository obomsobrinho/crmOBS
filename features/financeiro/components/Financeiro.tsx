"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cardVariants } from "@/components/ui/card";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Stat, StatLegenda, StatRotulo, StatValor } from "@/components/ui/stat";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { dinheiro } from "@/lib/financeiro";
import { mesAnoDoDia, somarMes } from "@/lib/fuso";
import { cn } from "@/lib/utils";
import { chavesDoFinanceiro } from "../api/chaves";
import type { HorarioPendente } from "../api/fonte";
import { useFaltaLancarTotal, useResumo } from "../hooks/useFinanceiro";
import APagar from "./APagar";
import AReceber from "./AReceber";
import { FaixaDeErro, ProvedorDoFinanceiro, useFinanceiro, type AmbienteDoFinanceiro } from "./contexto";
import FaltaLancar, { nomeDoHorario, type Resolvidos } from "./FaltaLancar";
import FichaDoCliente from "./FichaDoCliente";
import NovaCobranca, { type InicioDaCobranca } from "./NovaCobranca";
import { useFinanceiroNaUrl, type Aba } from "./na-url";
import RegistrarPagamento from "./RegistrarPagamento";
import ServicosDialogo from "./ServicosDialogo";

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
  const url = useFinanceiroNaUrl();
  const qc = useQueryClient();
  const total = useFaltaLancarTotal(fonte);
  const [resolvidos, setResolvidos] = useState<Resolvidos>({});
  const [nova, setNova] = useState<InicioDaCobranca | null>(null);
  const [pagando, setPagando] = useState<{ cobrancaId: number; parcelaId?: number } | null>(null);
  const [servicos, setServicos] = useState(false);
  // Leaving the screen forgets the rows kept with "Desfazer": the next visit reads the list again.
  useEffect(() => () => qc.removeQueries({ queryKey: chavesDoFinanceiro.faltaLancar() }), [qc]);

  const mostraFalta = agendaAtiva || (total.data ?? 0) > 0;
  const aba: Aba = (url.aba === "pagar" && !dono) || (url.aba === "falta" && !mostraFalta && !total.isPending) ? "receber" : url.aba;
  const mes = url.mes ?? hoje.slice(0, 7);
  // The attendant picks a month only to see what was received in it.
  const comMes = dono || (aba === "receber" && url.filtro === "recebidos");

  const lancar = (h: HorarioPendente) =>
    setNova({
      contato: { phone: h.phone, nome: nomeDoHorario(h) },
      agendamentoId: h.id,
      item: { nome: h.servicoNome, valor: h.preco },
    });

  return (
    <div
      className={cn(cardVariants({ variant: "pagina" }), "flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden")}
      data-financeiro="tela"
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3 max-md:px-4">
        <h1 className="text-pagina">Financeiro</h1>
        {comMes && (
          <div className="flex items-center gap-1" role="group" aria-label="Mês">
            <Button variant="ghost" size="icon-control" className="max-md:size-11" aria-label="Mês anterior" onClick={() => void url.setU({ mes: somarMes(mes, -1) })}>
              <ChevronLeft size={16} />
            </Button>
            <span className="min-w-32 text-center text-apoio font-semibold first-letter:uppercase" data-financeiro="mes">
              {mesAnoDoDia(`${mes}-01`)}
            </span>
            <Button variant="ghost" size="icon-control" className="max-md:size-11" aria-label="Próximo mês" onClick={() => void url.setU({ mes: somarMes(mes, 1) })}>
              <ChevronRight size={16} />
            </Button>
          </div>
        )}
        {!leitura && (
          <div className="ml-auto flex items-center gap-2">
            {dono && (
              <Button variant="ghost" size="field" className="px-3 max-md:h-11" onClick={() => setServicos(true)}>
                Serviços
              </Button>
            )}
            <Button size="field" className="px-4 max-md:h-11" onClick={() => setNova({})}>
              <Plus size={15} />
              Nova cobrança
            </Button>
          </div>
        )}
      </header>
      <AreaRolavel className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 p-5 max-md:p-4">
          {leitura && <p className="text-apoio text-ink-2">Conta em modo de leitura: nada muda até regularizar.</p>}
          {dono && <Totais mes={mes} onEntrou={() => void url.setU({ aba: null, filtro: "recebidos", q: null, contas: null })} />}
          <FaixaDeErro />
          <Tabs value={aba} onValueChange={(v) => void url.setU({ aba: v === "receber" ? null : (v as Aba), q: null, filtro: null, contas: null })}>
            <TabsList variant="filtro" className="justify-start gap-5 border-b border-line">
              <TabsTrigger variant="filtro" value="receber">
                A receber
              </TabsTrigger>
              {mostraFalta && (
                <TabsTrigger variant="filtro" value="falta">
                  Falta lançar
                  {!!total.data && <span className="tabular-nums text-ink-3">{total.data >= 100 ? "99+" : total.data}</span>}
                </TabsTrigger>
              )}
              {dono && (
                <TabsTrigger variant="filtro" value="pagar">
                  A pagar
                </TabsTrigger>
              )}
            </TabsList>
          </Tabs>
          {aba === "receber" && <AReceber mes={mes} onPagar={(cobrancaId, parcelaId) => setPagando({ cobrancaId, parcelaId })} />}
          {aba === "falta" && <FaltaLancar resolvidos={resolvidos} setResolvidos={setResolvidos} onLancar={lancar} />}
          {aba === "pagar" && <APagar />}
        </div>
      </AreaRolavel>
      <FichaDoCliente cobrancaId={url.cobranca} onFechar={() => void url.setU({ cobranca: null })} />
      {nova && (
        <NovaCobranca
          inicio={nova}
          onFechar={() => setNova(null)}
          onSalvar={(cobrancaId, pagar) => pagar && setPagando({ cobrancaId })}
        />
      )}
      {pagando && <RegistrarPagamento {...pagando} onFechar={() => setPagando(null)} />}
      {servicos && <ServicosDialogo onFechar={() => setServicos(false)} />}
    </div>
  );
}

const PRINCIPAIS: readonly string[] = ["Entrou", "Atrasado", "Em aberto"];

/** The owner's numbers of the month. "Atrasado" and "Em aberto" are of today, whatever the month on screen. */
function Totais({ mes, onEntrou }: { mes: string; onEntrou: () => void }) {
  const { fonte } = useFinanceiro();
  const q = useResumo(fonte, mes, true);
  const [mais, setMais] = useState(false);
  if (q.isError && !q.data) return <ErroDoBloco frase="Não deu para carregar os totais." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  const r = q.data;
  const periodo = `em ${mesAnoDoDia(`${mes}-01`)}`;
  const linhas = [
    ["Entrou", r?.entrou, `${periodo} · ver recebidos`],
    ["A receber", r?.aReceber, `vence ${periodo}`],
    ["Atrasado", r?.atrasado, "até hoje"],
    ["Em aberto", r?.emAberto, "tudo o que falta receber"],
    ["Contas pagas", r?.contasPagas, r ? `a pagar no mês: ${dinheiro(r.contasAPagar)}` : periodo],
    ["Sobra", r?.sobra, "entrou menos contas pagas"],
  ] as const;
  // Phones show the three that ask for action, so the list stays on the first screen. Millions do not
  // fit three in a row: then each takes a line, label and number side by side.
  const grande = linhas.some(([, valor]) => Math.abs(valor ?? 0) >= 100_000_000);
  return (
    <div className="flex flex-col gap-1">
      <div
        className={cn("grid grid-cols-3 gap-1.5 md:gap-2", grande && "max-md:grid-cols-1")}
        data-financeiro="totais"
      >
        {linhas.map(([rotulo, valor, legenda]) => {
          const extra = !PRINCIPAIS.includes(rotulo) && !mais;
          const cartao = (
            <Stat
              key={rotulo}
              tamanho="compacto"
              data-financeiro="total"
              className={cn(
                "min-w-0 max-md:p-2",
                grande && "max-md:flex-row max-md:items-baseline max-md:justify-between max-md:gap-2",
                extra && "max-md:hidden"
              )}
            >
              <StatRotulo>{rotulo}</StatRotulo>
              <StatValor
                tamanho="compacto"
                className={cn("break-words max-md:text-apoio max-md:font-semibold", rotulo === "Atrasado" && !!valor && "text-danger-ink")}
              >
                {valor === undefined ? "…" : dinheiro(valor)}
              </StatValor>
              <StatLegenda className="max-md:hidden">{legenda}</StatLegenda>
            </Stat>
          );
          if (rotulo !== "Entrou") return cartao;
          return (
            <Button key={rotulo} variant="nu" size="none" className="min-w-0 flex-col items-stretch text-left hover:opacity-80" onClick={onEntrou}>
              {cartao}
            </Button>
          );
        })}
      </div>
      <Button variant="link-discreto" size="link" className="self-end py-1.5 md:hidden" aria-expanded={mais} onClick={() => setMais(!mais)}>
        {mais ? "Ver menos" : "Ver mais"}
      </Button>
    </div>
  );
}
