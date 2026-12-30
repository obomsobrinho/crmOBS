"use client";

import { useEffect, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { chaveDoDia } from "@/lib/agenda";
import { DAY_LABEL } from "@/lib/agent-prompt";
import { podeIncluirNoServico } from "@/lib/financeiro";
import { formatTime } from "@/lib/format";
import { diaBR, diaIsoSP, diaMes } from "@/lib/fuso";
import { agoraMs } from "@/lib/periodo";
import { cn } from "@/lib/utils";
import type { Atendimento, Lancamento, LinhaDoTempo } from "../api/fonte";
import { useLinhaDoTempo, useResolverHorario } from "../hooks/useFinanceiro";
import { fraseDoHorario } from "./AcoesDoAtendimento";
import { useFinanceiro } from "./contexto";
import { FimDaLista } from "./pecas";

/** "Qui, 31/12, 09:00". */
function quando(inicio: string, hoje: string): string {
  const dia = diaIsoSP(new Date(inicio));
  const semana = DAY_LABEL[chaveDoDia(dia)];
  const data = dia.slice(0, 4) === hoje.slice(0, 4) ? diaMes(dia) : diaBR(dia);
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1, 3)}, ${data}, ${formatTime(inicio)}`;
}

const situacao = (a: Atendimento, agora: number) =>
  a.status === "cancelado" ? "Cancelado" : Date.parse(a.fim) > agora ? "Marcado" : "Atendido";

/**
 * The appointments of one service. "Incluir agendamento" offers the contact's confirmed appointments
 * that belong to no charge (the timeline's own source). Hidden when there is nothing to show or include.
 */
export default function Agendamentos({ lancamento: c }: { lancamento: Lancamento }) {
  const { leitura } = useFinanceiro();
  const pode = !leitura && !c.canceladaEm && !c.anonimizadaEm && !!c.phone;
  if (pode) return <ComInclusao lancamento={c} phone={c.phone!} />;
  return c.atendimentos.length ? <Lista atendimentos={c.atendimentos} /> : null;
}

function ComInclusao({ lancamento: c, phone }: { lancamento: Lancamento; phone: string }) {
  const { fonte, avisar, limpar, confirmar } = useFinanceiro();
  const q = useLinhaDoTempo(fonte, phone);
  const [escolhendo, setEscolhendo] = useState(false);
  const resolver = useResolverHorario(fonte, avisar);
  const livres = q.itens.filter(podeIncluirNoServico);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q;
  // Older appointments are further down: read on until there is one to offer, or none at all.
  useEffect(() => {
    if (!livres.length && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [livres.length, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  function incluir(l: LinhaDoTempo) {
    setEscolhendo(false);
    limpar();
    resolver.mutate(
      {
        id: l.id,
        situacao: "incluso",
        cobrancaId: c.id,
        descricao: c.descricao,
        atendimento: { id: l.id, servico: l.servico, inicio: l.em, fim: l.fim ?? l.em, status: "confirmado", proprio: false },
      },
      { onSuccess: () => confirmar(fraseDoHorario("incluso")) }
    );
  }
  function tirar(a: Atendimento) {
    limpar();
    resolver.mutate({ id: a.id, situacao: null }, { onSuccess: () => confirmar("Agendamento tirado do serviço") });
  }

  if (!c.atendimentos.length && !livres.length) return null;
  return (
    <>
      <Lista atendimentos={c.atendimentos} onTirar={tirar} incluir={livres.length ? () => setEscolhendo(true) : undefined} />
      {escolhendo && <Escolher q={q} livres={livres} descricao={c.descricao} onIncluir={incluir} onFechar={() => setEscolhendo(false)} />}
    </>
  );
}

function Lista({
  atendimentos,
  onTirar,
  incluir,
}: {
  atendimentos: Atendimento[];
  onTirar?: (a: Atendimento) => void;
  incluir?: () => void;
}) {
  const { hoje } = useFinanceiro();
  return (
    <section data-financeiro="agendamentos">
      <h3 className="text-rotulo text-ink-3">Agendamentos</h3>
      {atendimentos.length > 0 && (
        <ul className="mt-1 flex flex-col divide-y divide-line-soft">
          {atendimentos.map((a) => (
            <li key={a.id} className={cn("flex min-h-11 items-center gap-3 py-1.5 text-apoio", a.status === "cancelado" && "text-ink-3")} data-financeiro="agendamento">
              <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
                <span className="tabular-nums">{quando(a.inicio, hoje)}</span>
                <span className="min-w-0 truncate text-ink-2" title={a.servico}>
                  {a.servico}
                </span>
              </div>
              <span className="shrink-0 text-legenda text-ink-3">{situacao(a, agoraMs())}</span>
              {onTirar && (
                <div className="flex w-[4.5rem] shrink-0 justify-end">
                  {!a.proprio && (
                    <Button variant="ghost" size="chrome" className="max-md:h-11" onClick={() => onTirar(a)}>
                      Tirar
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {incluir && (
        <Button variant="brand-ghost" size="chrome" className="-ml-2 mt-1 max-md:h-11" onClick={incluir}>
          <CalendarPlus size={14} />
          Incluir agendamento
        </Button>
      )}
    </section>
  );
}

function Escolher({
  q,
  livres,
  descricao,
  onIncluir,
  onFechar,
}: {
  q: ReturnType<typeof useLinhaDoTempo>;
  livres: LinhaDoTempo[];
  descricao: string;
  onIncluir: (l: LinhaDoTempo) => void;
  onFechar: () => void;
}) {
  const { hoje } = useFinanceiro();
  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent aria-describedby={undefined} data-financeiro="escolher-agendamento">
        <DialogTitle>Incluir agendamento</DialogTitle>
        <DialogDescription className="mt-1 line-clamp-2 break-words">{descricao}</DialogDescription>
        <AreaRolavel className="mt-3 max-h-[50dvh]">
          {q.isError && !q.itens.length ? (
            <ErroDoBloco frase="Não deu para ver os agendamentos." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
          ) : (
            <ul className="flex flex-col divide-y divide-line-soft">
              {livres.map((l) => (
                <li key={l.id}>
                  <Button variant="linha" size="linha-alta" className="w-full rounded-md" onClick={() => onIncluir(l)}>
                    <span className="block text-corpo font-semibold tabular-nums">{quando(l.em, hoje)}</span>
                    <span className="block truncate text-legenda font-normal text-ink-3">{l.servico}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <FimDaLista q={q} />
        </AreaRolavel>
        <div className="mt-4 flex justify-end">
          <Button variant="outline" size="field" className="px-4 max-md:h-11" onClick={onFechar}>
            Voltar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
