"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { ROTULO_DO_HORARIO, dinheiro, type SituacaoDoHorario } from "@/lib/financeiro";
import { diaBR, diaIsoSP } from "@/lib/fuso";
import { cn } from "@/lib/utils";
import type { Lancamento } from "../api/fonte";
import { useLancamentos } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import type { InicioDaCobranca } from "./NovaCobranca";
import { FimDaLista } from "./pecas";

// The actions of a past appointment nobody answered (docs/plano-financeiro-servico-unico.md, 3), the
// same in the list, in the agenda detail and in the contact's timeline. It only asks: the caller owns
// the write (`useResolverHorario`) and renders `NovaCobranca` outside whatever row may leave.

export interface AtendimentoDaAcao {
  /** Of the appointment. */
  id: number;
  phone: string;
  nome: string | null;
  servicoNome: string;
  /** Suggested value, null = the field starts empty. */
  preco: number | null;
}

export const fraseDoHorario = (s: SituacaoDoHorario | null) => (s ? `Marcado: ${ROTULO_DO_HORARIO[s].toLowerCase()}` : "Desfeito");

/** What "Atendido" (and, at zero, "Não cobrei") fills "Nova cobrança" with. */
export const inicioDaCobranca = (a: AtendimentoDaAcao, cortesia = false): InicioDaCobranca => ({
  contato: { phone: a.phone, nome: a.nome },
  agendamentoId: a.id,
  item: { nome: a.servicoNome, valor: cortesia ? 0 : a.preco },
});

const diaDaCobranca = (c: Lancamento) => diaBR(diaIsoSP(new Date(c.criadoEm)));
const viva = (c: Lancamento) => !c.canceladaEm;

export default function AcoesDoAtendimento({
  atendimento,
  onLancar,
  onMarcar,
  largo = false,
  medio = false,
  className,
}: {
  atendimento: AtendimentoDaAcao;
  onLancar: (inicio: InicioDaCobranca) => void;
  /** `cobrancaId` goes with `incluso`. */
  onMarcar: (situacao: SituacaoDoHorario, cobrancaId?: number) => void;
  /** A detail panel: "Atendido" and "Faltou" share the width and "Atendido" is its primary. */
  largo?: boolean;
  /** 32px, beside other actions of that height. */
  medio?: boolean;
  className?: string;
}) {
  const { leitura } = useFinanceiro();
  const [aberto, setAberto] = useState(false);
  const [escolhendo, setEscolhendo] = useState(false);
  if (leitura) return null;
  // In the table and in the timeline the actions are quiet: the primary color is someone else's there.
  const tamanho = largo ? "field" : medio ? "control" : "chrome";
  const botao = cn("justify-center max-md:h-11", largo && "flex-1");
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)} data-financeiro="atendimento-acoes">
      <Button variant={largo ? "brand" : "outline"} size={tamanho} className={botao} onClick={() => onLancar(inicioDaCobranca(atendimento))}>
        Atendido
      </Button>
      <Button variant="outline" size={tamanho} className={botao} onClick={() => onMarcar("faltou")}>
        Faltou
      </Button>
      <DropdownMenu open={aberto} onOpenChange={setAberto} modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size={tamanho} className="max-md:h-11">
            Mais
            <ChevronDown size={14} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {/* Mounted with the menu: the charges are read only when it opens. */}
          <JaIncluso phone={atendimento.phone} onIncluir={(id) => onMarcar("incluso", id)} onEscolher={() => setEscolhendo(true)} />
          <DropdownMenuItem className="h-11" onSelect={() => onLancar(inicioDaCobranca(atendimento, true))}>
            Não cobrei
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {escolhendo && (
        <EscolherCobranca
          atendimento={atendimento}
          onFechar={() => setEscolhendo(false)}
          onIncluir={(id) => {
            setEscolhendo(false);
            onMarcar("incluso", id);
          }}
        />
      )}
    </div>
  );
}

/** "Incluir em um serviço": an appointment still to come, put in a live charge the person picks. */
export function IncluirEmServico({ atendimento, onIncluir }: { atendimento: AtendimentoDaAcao; onIncluir: (cobrancaId: number) => void }) {
  const { fonte, leitura } = useFinanceiro();
  const q = useLancamentos(fonte, atendimento.phone);
  const [escolhendo, setEscolhendo] = useState(false);
  if (leitura || !q.itens.some(viva)) return null;
  return (
    <>
      <Button variant="link" size="link" className="self-start text-legenda max-md:-my-2 max-md:h-11" onClick={() => setEscolhendo(true)}>
        Incluir em um serviço
      </Button>
      {escolhendo && (
        <EscolherCobranca
          titulo="Em qual serviço entra?"
          atendimento={atendimento}
          onFechar={() => setEscolhendo(false)}
          onIncluir={(id) => {
            setEscolhendo(false);
            onIncluir(id);
          }}
        />
      )}
    </>
  );
}

/** The same height while loading, failed, with and without a charge, so the menu never jumps. */
const LINHA = "h-16 flex-col items-start justify-center gap-0";

function JaIncluso({ phone, onIncluir, onEscolher }: { phone: string; onIncluir: (id: number) => void; onEscolher: () => void }) {
  const { fonte } = useFinanceiro();
  const q = useLancamentos(fonte, phone);
  const vivas = q.itens.filter(viva);
  const resumo = (texto: string) => <span className="w-full truncate text-ink-3">{texto}</span>;

  if (q.isError && !q.data) {
    return (
      <DropdownMenuItem
        className={cn("flex", LINHA)}
        onSelect={(e) => {
          e.preventDefault();
          void q.refetch();
        }}
      >
        <span>Tentar de novo</span>
        {resumo("Não deu para ver as cobranças")}
      </DropdownMenuItem>
    );
  }
  if (q.isPending) {
    return (
      <DropdownMenuItem className={cn("flex", LINHA)} disabled>
        <span>Já incluso</span>
        {resumo("Vendo as cobranças…")}
      </DropdownMenuItem>
    );
  }
  if (!vivas.length && !q.hasNextPage) {
    return (
      <div className={cn("flex px-2 text-legenda", LINHA)} data-financeiro="sem-cobranca">
        {resumo("Sem cobrança para incluir")}
      </div>
    );
  }
  const unica = vivas.length === 1 && !q.hasNextPage ? vivas[0] : null;
  return (
    <DropdownMenuItem className={cn("flex", LINHA)} onSelect={() => (unica ? onIncluir(unica.id) : onEscolher())}>
      <span>Já incluso</span>
      {resumo(unica ? unica.descricao : "Escolher a cobrança")}
      {unica && resumo(`${dinheiro(unica.total)} · ${diaDaCobranca(unica)}`)}
    </DropdownMenuItem>
  );
}

/** More than one live charge: which one the appointment is part of, 10 at a time. */
function EscolherCobranca({
  atendimento,
  onIncluir,
  onFechar,
  titulo = "Em qual cobrança está incluso?",
}: {
  titulo?: string;
  atendimento: AtendimentoDaAcao;
  onIncluir: (id: number) => void;
  onFechar: () => void;
}) {
  const { fonte } = useFinanceiro();
  const q = useLancamentos(fonte, atendimento.phone);
  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent aria-describedby={undefined} data-financeiro="escolher-cobranca">
        <DialogTitle>{titulo}</DialogTitle>
        <DialogDescription className="mt-1 line-clamp-2 break-words">{atendimento.servicoNome}</DialogDescription>
        <AreaRolavel className="mt-3 max-h-[50dvh]">
          {q.isError && !q.itens.length ? (
            <ErroDoBloco frase="Não deu para ver as cobranças." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
          ) : (
            <ul className="flex flex-col gap-2">
              {q.itens.filter(viva).map((c) => (
                <li key={c.id} className="rounded-lg border border-line-soft">
                  <Button variant="linha" size="linha-alta" className="w-full flex-row items-center gap-3 rounded-lg" onClick={() => onIncluir(c.id)}>
                    <span className="flex min-w-0 flex-1 flex-col items-start">
                      <span className="line-clamp-2 break-words text-corpo font-semibold">{c.descricao}</span>
                      <span className="text-legenda font-normal text-ink-3">{diaDaCobranca(c)}</span>
                    </span>
                    <span className="shrink-0 text-corpo font-semibold tabular-nums">{dinheiro(c.total)}</span>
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

/** An appointment already answered ("Faltou", "Já incluso"): the situation and "Desfazer". */
export function RespostaDoAtendimento({
  situacao,
  onDesfazer,
  carregando,
  children,
}: {
  situacao: SituacaoDoHorario;
  onDesfazer: () => void;
  carregando?: boolean;
  /** An extra link, as "Ver cobrança". */
  children?: React.ReactNode;
}) {
  const { leitura } = useFinanceiro();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <span className="text-apoio text-ink-2">{ROTULO_DO_HORARIO[situacao]}</span>
      <div className="flex items-center gap-3">
        {children}
        {!leitura && (
          <Button variant="link" size="link" className="max-md:h-11" carregando={carregando} onClick={onDesfazer}>
            Desfazer
          </Button>
        )}
      </div>
    </div>
  );
}
