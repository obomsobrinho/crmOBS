"use client";

import { useState } from "react";
import { Check, Plus, Sparkles, UserRound } from "lucide-react";
import { CabecalhoBloco } from "@/components/ContactFields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { chaveDoDia, faixaHoraria } from "@/lib/agenda";
import { DAY_LABEL } from "@/lib/agent-prompt";
import { dinheiro, rotuloDaSituacao, situacaoDaLinha, type SituacaoDaLinha, type SituacaoDoHorario } from "@/lib/financeiro";
import { diaBR, diaIsoSP } from "@/lib/fuso";
import { agoraMs } from "@/lib/periodo";
import { ProvedorDeDados } from "@/lib/query/provedor";
import { useSessaoOpcional } from "@/lib/sessao";
import { useHojeSP } from "@/lib/use-hoje";
import { cn } from "@/lib/utils";
import type { FonteFinanceiro, LinhaDoTempo as Linha } from "../api/fonte";
import { buscarContatosDoFinanceiro, fonteDoFinanceiroDoNavegador } from "../api/navegador";
import { useLinhaDoTempo, useResolverHorario, useResumoDoContato } from "../hooks/useFinanceiro";
import AcoesDoAtendimento, { fraseDoHorario } from "./AcoesDoAtendimento";
import { FaixaDeErro, ProvedorDoFinanceiro, useFinanceiro, type AmbienteDoFinanceiro } from "./contexto";
import FichaDoCliente from "./FichaDoCliente";
import NovaCobranca, { type InicioDaCobranca } from "./NovaCobranca";
import { FimDaLista } from "./pecas";

/** `/design` only: the page passes the source in (this file never imports the memory one). */
export interface PreviaDoBloco {
  fonte: FonteFinanceiro;
  buscarContatos: AmbienteDoFinanceiro["buscarContatos"];
  hoje: string;
  dono?: boolean;
  leitura?: boolean;
}

/**
 * The "Linha do tempo" of the contact card (both surfaces): appointments and charges together, newest
 * first, 10 at a time (docs/plano-financeiro-servico-unico.md, 5). Outside the app and with no
 * preview, it draws nothing.
 */
export default function LinhaDoTempo({ phone, nome, preview }: { phone: string; nome: string | null; preview?: PreviaDoBloco }) {
  const sessao = useSessaoOpcional();
  const hoje = useHojeSP();
  if (preview) {
    return (
      <ProvedorDeDados identidade={`design-ficha:${phone}`}>
        <ProvedorDoFinanceiro
          ambiente={{
            fonte: preview.fonte,
            buscarContatos: preview.buscarContatos,
            dono: preview.dono ?? true,
            leitura: preview.leitura ?? false,
            hoje: preview.hoje,
          }}
        >
          <Bloco key={phone} phone={phone} nome={nome} />
        </ProvedorDoFinanceiro>
      </ProvedorDeDados>
    );
  }
  if (!sessao) return null;
  const ambiente: AmbienteDoFinanceiro = {
    fonte: fonteDoFinanceiroDoNavegador(sessao.clientId, sessao.avisos),
    buscarContatos: buscarContatosDoFinanceiro(sessao.clientId, sessao.avisos),
    dono: sessao.papel === "dono",
    leitura: sessao.access.blocked,
    hoje,
  };
  return (
    <ProvedorDoFinanceiro ambiente={ambiente}>
      <Bloco key={phone} phone={phone} nome={nome} />
    </ProvedorDoFinanceiro>
  );
}

function Bloco({ phone, nome }: { phone: string; nome: string | null }) {
  const { fonte, leitura, avisar, limpar, confirmar } = useFinanceiro();
  const resumo = useResumoDoContato(fonte, phone);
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
    <div data-slot="linha-do-tempo" className="mx-4 mt-[18px] flex flex-col gap-2 border-t border-line-soft pt-4">
      <CabecalhoBloco rotulo="Linha do tempo" />
      <FaixaDeErro />
      {resumo.data && resumo.data.saldo > 0 && (
        <p className="text-apoio" data-financeiro="aberto">
          Em aberto <strong className="whitespace-nowrap tabular-nums">{dinheiro(resumo.data.saldo)}</strong>
          {resumo.data.atrasado > 0 && (
            <>
              , <span className="inline-block tabular-nums text-danger-ink">atrasado {dinheiro(resumo.data.atrasado)}</span>
            </>
          )}
        </p>
      )}
      {q.isError && !q.itens.length ? (
        <ErroDoBloco frase="Não deu para carregar a linha do tempo." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
      ) : q.isPending ? (
        <Esqueleto forma="bloco" className="h-24" />
      ) : q.itens.length === 0 ? (
        <p className="text-legenda text-ink-3">Nada registrado ainda.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {q.itens.map((l) => (
            <Item
              key={`${l.tipo}:${l.id}`}
              linha={l}
              phone={phone}
              nome={nome}
              leitura={leitura}
              onAbrir={setAberta}
              onLancar={setNova}
              onMarcar={marcar}
            />
          ))}
        </ul>
      )}
      <FimDaLista q={q} />
      {!leitura && (
        <Button variant="outline" size="control" className="self-start max-md:h-11" onClick={() => setNova({ contato: { phone, nome } })}>
          <Plus size={14} />
          Nova cobrança
        </Button>
      )}
      <FichaDoCliente cobrancaId={aberta} onFechar={() => setAberta(null)} />
      {nova && <NovaCobranca inicio={nova} onFechar={() => setNova(null)} />}
    </div>
  );
}

/** An appointment shows its day and time; a charge with no appointment, the day it was made. */
function quando(l: Linha): string {
  if (l.tipo === "cobranca" || !l.fim) return diaBR(diaIsoSP(new Date(l.em)));
  const dia = diaIsoSP(new Date(l.em));
  const semana = DAY_LABEL[chaveDoDia(dia)];
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)}, ${diaBR(dia)}, ${faixaHoraria(Date.parse(l.em), Date.parse(l.fim))}`;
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

const TOM: Partial<Record<SituacaoDaLinha["tipo"], "estado-bom" | "estado-perigo">> = {
  pago: "estado-bom",
  atrasado: "estado-perigo",
};

function Item({
  linha: l,
  phone,
  nome,
  leitura,
  onAbrir,
  onLancar,
  onMarcar,
}: {
  linha: Linha;
  phone: string;
  nome: string | null;
  leitura: boolean;
  onAbrir: (cobrancaId: number) => void;
  onLancar: (inicio: InicioDaCobranca) => void;
  onMarcar: (agendamentoId: number, situacao: SituacaoDoHorario | null, cobrancaId?: number) => void;
}) {
  const s = situacaoDaLinha(l, agoraMs());
  const cobranca = l.cobrancaId ?? l.inclusoCobrancaId;
  const valor = valorDaLinha(l, s);
  const apagada = s.tipo === "cancelado";
  const presenca = !!l.confirmadoEm && (s.tipo === "previsto" || s.tipo === "a_confirmar");
  const desfazer = !leitura && l.total === null && !!l.resposta && !apagada;
  const Origem = l.origem === "ia" ? Sparkles : UserRound;

  const conteudo = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className={cn("line-clamp-2 min-w-0 break-words text-apoio font-medium", apagada && "text-ink-3 line-through")}>
          {l.servico}
        </span>
        {valor && (
          <span
            className={cn(
              "shrink-0 text-apoio tabular-nums",
              (apagada || valor === "Sem valor") && "text-ink-3",
              apagada && "line-through"
            )}
            data-financeiro="valor"
          >
            {valor}
          </span>
        )}
      </span>
      <span className="flex items-start gap-1 text-legenda font-normal tabular-nums text-ink-3">
        {l.origem && (
          <>
            <Origem size={11} className="mt-0.5 shrink-0" aria-hidden />
            <span className="sr-only">{l.origem === "ia" ? "Marcado pela IA" : "Marcado pela equipe"}</span>
          </>
        )}
        <span>{quando(l)}</span>
      </span>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge variant={TOM[s.tipo] ?? "estado-neutro"} className="whitespace-normal tabular-nums" data-financeiro="situacao">
          {rotuloDaSituacao(s)}
        </Badge>
        {presenca && (
          <span className="flex items-center gap-1 text-legenda font-normal text-ink-2">
            <Check size={12} aria-hidden />
            Confirmou presença
          </span>
        )}
      </span>
    </>
  );

  return (
    <li
      data-slot="linha-do-tempo-item"
      data-tipo={l.tipo}
      data-situacao={s.tipo}
      className="relative rounded-lg border border-line-soft bg-bloco"
    >
      {cobranca !== null ? (
        <Button
          variant="linha"
          size="linha-alta"
          className="w-full flex-col items-stretch gap-1 whitespace-normal rounded-lg text-left"
          onClick={() => onAbrir(cobranca)}
        >
          {conteudo}
        </Button>
      ) : (
        <div className="flex flex-col gap-1 px-3 py-2">{conteudo}</div>
      )}
      {!leitura && s.tipo === "a_confirmar" && (
        <AcoesDoAtendimento
          className="px-3 pb-2"
          atendimento={{ id: l.id, phone, nome, servicoNome: l.servico, preco: l.preco }}
          onLancar={onLancar}
          onMarcar={(situacao, cobrancaId) => onMarcar(l.id, situacao, cobrancaId)}
        />
      )}
      {desfazer && (
        <div className="flex justify-end px-3 pb-1">
          <Button variant="link" size="link" className="max-md:h-11" onClick={() => onMarcar(l.id, null)}>
            Desfazer
          </Button>
        </div>
      )}
    </li>
  );
}
