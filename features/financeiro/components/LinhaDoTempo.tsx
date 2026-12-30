"use client";

import { useState } from "react";
import { CalendarDays, Check, CircleAlert, Clock, Receipt, Sparkles, UserRound, X, type LucideIcon } from "lucide-react";
import { BLOCO_DA_FICHA, CabecalhoBloco } from "@/components/ContactFields";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { chaveDoDia, faixaHoraria } from "@/lib/agenda";
import { DAY_LABEL } from "@/lib/agent-prompt";
import { agendadoNaLinha, dinheiro, podeIncluirNoServico, rotuloDaSituacao, situacaoDaLinha, type SituacaoDaLinha, type SituacaoDoHorario } from "@/lib/financeiro";
import { diaIsoSP, diaMes, mesAnoDoDia } from "@/lib/fuso";
import { agoraMs } from "@/lib/periodo";
import { cn } from "@/lib/utils";
import type { LinhaDoTempo as Linha } from "../api/fonte";
import { useLinhaDoTempo, useResolverHorario } from "../hooks/useFinanceiro";
import AcoesDoAtendimento, { IncluirEmServico, fraseDoHorario } from "./AcoesDoAtendimento";
import AmbienteDaFicha, { type PreviaDoBloco } from "./AmbienteDaFicha";
import { FaixaDeErro, useFinanceiro } from "./contexto";
import FichaDoCliente from "./FichaDoCliente";
import NovaCobranca, { type InicioDaCobranca } from "./NovaCobranca";

/**
 * The "Linha do tempo" of the contact card (both surfaces): appointments and charges together, newest
 * first, on one vertical line, 10 at a time (docs/plano-financeiro-tabelas.md, 5 and 8). The open
 * balance is the block "Financeiro" (`FinanceiroDoContato`).
 */
export default function LinhaDoTempo({
  phone,
  nome,
  preview,
  onAbrirCobranca,
}: {
  phone: string;
  nome: string | null;
  preview?: PreviaDoBloco;
  /** Where the charge of a row opens; without it, in the customer sheet. */
  onAbrirCobranca?: (cobrancaId: number) => void;
}) {
  return (
    <AmbienteDaFicha preview={preview}>
      <Bloco key={phone} phone={phone} nome={nome} onAbrirCobranca={onAbrirCobranca} />
    </AmbienteDaFicha>
  );
}

function Bloco({ phone, nome, onAbrirCobranca }: { phone: string; nome: string | null; onAbrirCobranca?: (cobrancaId: number) => void }) {
  const { fonte, hoje, leitura, avisar, limpar, confirmar } = useFinanceiro();
  const q = useLinhaDoTempo(fonte, phone);
  const resolver = useResolverHorario(fonte, avisar);
  const [aberta, setAberta] = useState<number | null>(null);
  // Outside the rows: the row that asked may change under the dialog.
  const [nova, setNova] = useState<InicioDaCobranca | null>(null);

  function marcar(id: number, situacao: SituacaoDoHorario | null, cobrancaId?: number) {
    limpar();
    resolver.mutate({ id, situacao, cobrancaId }, { onSuccess: () => confirmar(fraseDoHorario(situacao)) });
  }

  return (
    <div data-slot="linha-do-tempo">
      <div className={cn("flex flex-col gap-2", BLOCO_DA_FICHA)}>
        <CabecalhoBloco
          rotulo="Linha do tempo"
          frase={!q.isPending && !q.isError && q.itens.length === 0 ? "Nada registrado ainda." : undefined}
        />
        <FaixaDeErro />
        {q.isError && !q.itens.length ? (
          <ErroDoBloco frase="Não deu para carregar a linha do tempo." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
        ) : q.isPending ? (
          <Esqueleto forma="bloco" className="h-24" />
        ) : q.itens.length === 0 ? null : (
          <ol className="flex flex-col">
            {marcos(q.itens, hoje).map((m, indice, todos) => {
              // The line runs from the first node to the last one, and stops there.
              const segue = todos.slice(indice + 1).some((x) => x.tipo === "evento");
              const comecou = todos.slice(0, indice).some((x) => x.tipo === "evento");
              if (m.tipo === "evento") {
                return (
                  <Evento
                    key={`${m.linha.tipo}:${m.linha.id}`}
                    linha={m.linha}
                    segue={segue}
                    // A month or "Hoje" right after asks for more air than the next event.
                    antesDeMarco={todos[indice + 1]?.tipo !== "evento"}
                    phone={phone}
                    nome={nome}
                    leitura={leitura}
                    onAbrir={onAbrirCobranca ?? setAberta}
                    onLancar={setNova}
                    onMarcar={marcar}
                  />
                );
              }
              return (
                <li key={m.chave} data-slot={`linha-do-tempo-${m.tipo}`} className="relative grid grid-cols-[20px_minmax(0,1fr)] items-center gap-x-3 pb-3">
                  {comecou && segue && <span aria-hidden className="absolute bottom-0 left-[9px] top-0 w-0.5 bg-line" />}
                  {m.tipo === "hoje" ? (
                    <>
                      <span aria-hidden className="relative mx-auto size-2 rounded-full bg-ink ring-[3px] ring-line-strong" />
                      <span className="flex items-center gap-2 text-rotulo text-ink">
                        Hoje
                        <span aria-hidden className="h-px flex-1 bg-line-strong" />
                      </span>
                    </>
                  ) : (
                    <h4 className="col-start-2 text-rotulo text-ink-3">{m.rotulo}</h4>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        {q.isFetchNextPageError ? (
          <ErroDoBloco frase="Não deu para carregar o resto da lista." aoTentar={() => void q.fetchNextPage()} tentando={q.isFetchingNextPage} />
        ) : (
          q.hasNextPage && (
            <Button
              variant="ghost"
              size="chrome"
              className="ml-6 self-start max-md:h-11"
              carregando={q.isFetchingNextPage}
              onClick={() => void q.fetchNextPage()}
            >
              Ver mais
            </Button>
          )
        )}
      </div>
      <FichaDoCliente cobrancaId={aberta} onFechar={() => setAberta(null)} />
      {nova && <NovaCobranca inicio={nova} onFechar={() => setNova(null)} />}
    </div>
  );
}

type Marco = { tipo: "mes"; chave: string; rotulo: string } | { tipo: "hoje"; chave: string } | { tipo: "evento"; linha: Linha };

/**
 * The rows (newest first) with a month before each month's first one, and "Hoje" between what is
 * still to come (after today) and the rest, only when both sides are on screen.
 */
function marcos(linhas: Linha[], hoje: string): Marco[] {
  const saida: Marco[] = [];
  let mes = "";
  let futuro = false;
  for (const linha of linhas) {
    const dia = diaIsoSP(new Date(linha.em));
    if (dia > hoje) futuro = true;
    else if (futuro) {
      saida.push({ tipo: "hoje", chave: "hoje" });
      futuro = false;
    }
    if (dia.slice(0, 7) !== mes) {
      mes = dia.slice(0, 7);
      const nome = mesAnoDoDia(dia);
      saida.push({ tipo: "mes", chave: `mes:${mes}`, rotulo: nome.charAt(0).toUpperCase() + nome.slice(1) });
    }
    saida.push({ tipo: "evento", linha });
  }
  return saida;
}

/** An appointment shows its day and time; a charge with no appointment, the day it was made. */
function quando(l: Linha): string {
  const dia = diaIsoSP(new Date(l.em));
  if (l.tipo === "cobranca" || !l.fim) return diaMes(dia);
  const semana = DAY_LABEL[chaveDoDia(dia)].slice(0, 3);
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)}, ${diaMes(dia)}, ${faixaHoraria(Date.parse(l.em), Date.parse(l.fim))}`;
}

/** What is at the right of the service: the charge, or what the appointment is expected to be worth. */
function valorDaLinha(l: Linha, s: SituacaoDaLinha): string | null {
  if (l.total !== null) {
    if (l.canceladaEm) return dinheiro((l.valorBruto ?? 0) - (l.desconto ?? 0));
    return l.total > 0 || s.tipo === "cortesia" ? dinheiro(l.total) : null;
  }
  if (s.tipo !== "previsto" && s.tipo !== "a_confirmar") return null;
  return l.preco === null ? "Sem valor" : dinheiro(l.preco);
}

interface No {
  icone: LucideIcon;
  /** The text equivalent of the icon. */
  nome: string;
  tom: string;
}

const FEITO = "border-line-strong bg-bloco text-ink-3";

/** The node on the line. Color only for late, to confirm and to come; what is done is gray. */
function noDaLinha(l: Linha, s: SituacaoDaLinha, porVir: boolean): No {
  if (s.tipo === "cancelado") return { icone: X, nome: "Cancelado", tom: FEITO };
  if (s.tipo === "faltou") return { icone: X, nome: "Faltou", tom: FEITO };
  if (s.tipo === "atrasado") return { icone: CircleAlert, nome: "Pagamento atrasado", tom: "border-danger-line bg-danger-surface text-danger-ink" };
  if (s.tipo === "a_confirmar") return { icone: Clock, nome: "A confirmar", tom: "border-warn-line bg-warn-surface text-warn-ink" };
  if (porVir) return { icone: CalendarDays, nome: "Agendamento por vir", tom: "border-brand-ink text-brand-ink" };
  if (l.tipo === "cobranca" && (s.tipo === "falta" || s.tipo === "exito")) {
    return { icone: Receipt, nome: "Cobrança em aberto", tom: "border-ink-3 text-ink-2" };
  }
  return { icone: Check, nome: s.tipo === "pago" ? "Pago" : "Feito", tom: FEITO };
}

function Evento({
  linha: l,
  segue,
  antesDeMarco,
  phone,
  nome,
  leitura,
  onAbrir,
  onLancar,
  onMarcar,
}: {
  linha: Linha;
  /** There is an event below: the line goes on. */
  segue: boolean;
  antesDeMarco: boolean;
  phone: string;
  nome: string | null;
  leitura: boolean;
  onAbrir: (cobrancaId: number) => void;
  onLancar: (inicio: InicioDaCobranca) => void;
  onMarcar: (agendamentoId: number, situacao: SituacaoDoHorario | null, cobrancaId?: number) => void;
}) {
  const agora = agoraMs();
  const s = situacaoDaLinha(l, agora);
  const porVir = l.tipo === "horario" && !!l.fim && Date.parse(l.fim) > agora;
  const no = noDaLinha(l, s, porVir);
  const cobranca = l.cobrancaId ?? l.inclusoCobrancaId;
  const valor = valorDaLinha(l, s);
  const apagada = s.tipo === "cancelado";
  // The ordinary state (still to come, in no charge) says nothing.
  const detalhe = s.tipo === "previsto" || apagada ? null : rotuloDaSituacao(s);
  const agendado = agendadoNaLinha(s, porVir);
  const presenca = !!l.confirmadoEm && !apagada && (porVir || s.tipo === "a_confirmar");
  const desfazer = !leitura && s.tipo === "faltou";
  const incluivel = !leitura && porVir && podeIncluirNoServico(l);
  const atendimento = { id: l.id, phone, nome, servicoNome: l.servico, preco: l.preco };
  const Origem = l.origem === "ia" ? Sparkles : UserRound;

  const conteudo = apagada ? (
    // A canceled one is a single gray line.
    <span className="flex items-start justify-between gap-3 text-apoio font-normal leading-5 text-ink-3">
      <span className="min-w-0 break-words">
        <span className="line-through">{l.servico}</span>
        {" · "}
        <span className="whitespace-nowrap text-legenda tabular-nums">
          <span data-financeiro="situacao">Cancelado</span>
          {" · "}
          {diaMes(diaIsoSP(new Date(l.em)))}
        </span>
      </span>
      {valor && (
        <span className="shrink-0 tabular-nums line-through" data-financeiro="valor">
          {valor}
        </span>
      )}
    </span>
  ) : (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className="line-clamp-2 min-w-0 break-words text-corpo font-semibold text-ink">{l.servico}</span>
        {valor && (
          <span
            className={cn("shrink-0 text-apoio font-medium leading-5 tabular-nums", valor === "Sem valor" ? "text-ink-3" : "text-ink-2")}
            data-financeiro="valor"
          >
            {valor}
          </span>
        )}
      </span>
      <span className="text-legenda font-normal tabular-nums text-ink-3">
        {quando(l)}
        {l.origem && (
          <>
            <Origem size={11} className="ml-1.5 inline-block align-[-1px]" aria-hidden />
            <span className="sr-only">{l.origem === "ia" ? "Marcado pela IA" : "Marcado pela equipe"}</span>
          </>
        )}
      </span>
      {(agendado || detalhe || presenca) && !desfazer && (
        <span className="flex flex-wrap items-center gap-x-2.5 text-legenda font-normal tabular-nums text-ink-2">
          {(agendado || detalhe) && (
            <span className="min-w-0 break-words" data-financeiro="situacao">
              {agendado}
              {agendado && detalhe && " · "}
              {detalhe && (
                <span
                  className={cn(
                    s.tipo === "atrasado" && "font-semibold text-danger-ink",
                    s.tipo === "a_confirmar" && "font-semibold text-warn-ink"
                  )}
                >
                  {detalhe}
                </span>
              )}
            </span>
          )}
          {presenca && (
            <span className="flex items-center gap-1">
              <Check size={12} aria-hidden />
              Confirmou presença
            </span>
          )}
        </span>
      )}
    </>
  );

  // The tint bleeds 8px past the text on both sides, so text keeps the block's alignment.
  const caixa = "-mx-2 -my-1 flex flex-col items-stretch gap-0.5 rounded-md px-2 py-1";

  return (
    <li
      data-slot="linha-do-tempo-item"
      data-tipo={l.tipo}
      data-situacao={s.tipo}
      className={cn("relative grid grid-cols-[20px_minmax(0,1fr)] items-start gap-x-3", segue && (antesDeMarco ? "pb-6" : "pb-4"))}
    >
      {segue && <span aria-hidden className="absolute bottom-0 left-[9px] top-5 w-0.5 bg-line" />}
      <span role="img" aria-label={no.nome} className={cn("flex size-5 items-center justify-center rounded-full border-[1.5px]", no.tom)}>
        <no.icone size={11} strokeWidth={2.5} aria-hidden />
      </span>
      <div className="flex min-w-0 flex-col">
        {cobranca !== null ? (
          <Button variant="linha" size="none" className={cn(caixa, "text-left", apagada && "max-md:min-h-11 max-md:justify-center")} onClick={() => onAbrir(cobranca)}>
            {conteudo}
          </Button>
        ) : (
          <div className={caixa}>{conteudo}</div>
        )}
        {desfazer && (
          <span className="mt-0.5 flex items-center gap-2.5 text-legenda text-ink-2">
            <span data-financeiro="situacao">{detalhe}</span>
            <Button variant="link-discreto" size="link" className="text-legenda underline max-md:-my-3 max-md:h-11" onClick={() => onMarcar(l.id, null)}>
              Desfazer
            </Button>
          </span>
        )}
        {!leitura && s.tipo === "a_confirmar" && (
          <AcoesDoAtendimento
            className="mt-2"
            atendimento={atendimento}
            onLancar={onLancar}
            onMarcar={(situacao, cobrancaId) => onMarcar(l.id, situacao, cobrancaId)}
          />
        )}
        {incluivel && <IncluirEmServico atendimento={atendimento} onIncluir={(id) => onMarcar(l.id, "incluso", id)} />}
      </div>
    </li>
  );
}
