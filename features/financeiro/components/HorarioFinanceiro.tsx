"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import type { SituacaoDoHorario } from "@/lib/financeiro";
import { useDoHorario, usePrecoDoHorario, useResolverHorario } from "../hooks/useFinanceiro";
import AcoesDoAtendimento, { RespostaDoAtendimento, fraseDoHorario } from "./AcoesDoAtendimento";
import { FaixaDeErro, ProvedorDoFinanceiro, useFinanceiro, type AmbienteDoFinanceiro } from "./contexto";
import NovaCobranca, { type InicioDaCobranca } from "./NovaCobranca";

export interface HorarioDaAgenda {
  id: number;
  phone: string;
  nome: string | null;
  servicoId: number | null;
  servicoNome: string;
}

/** The Financeiro actions of a past confirmed appointment, in the agenda's detail sheet footer. */
export default function HorarioFinanceiro({ ambiente, horario }: { ambiente: AmbienteDoFinanceiro; horario: HorarioDaAgenda }) {
  return (
    <ProvedorDoFinanceiro ambiente={ambiente}>
      <Acoes key={horario.id} horario={horario} />
    </ProvedorDoFinanceiro>
  );
}

function Acoes({ horario }: { horario: HorarioDaAgenda }) {
  const { fonte, leitura, avisar, limpar, confirmar } = useFinanceiro();
  const q = useDoHorario(fonte, horario.id);
  const preco = usePrecoDoHorario(fonte, horario.servicoId, horario.servicoNome);
  const resolver = useResolverHorario(fonte, avisar);
  const [nova, setNova] = useState<InicioDaCobranca | null>(null);
  if (!q.data) {
    if (!q.isError) return null;
    return (
      <div className="border-t border-line px-6 py-3" data-financeiro="horario-acoes">
        <ErroDoBloco frase="Não deu para ver a cobrança deste horário." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
      </div>
    );
  }
  // "Atendido" never opens before the suggested value is known (a failed read leaves it empty).
  if (preco.isPending) return null;
  const { cobrancaId, situacao, inclusoEm } = q.data;
  // A blocked company only reads: nothing to show for an appointment nobody answered.
  if (leitura && !cobrancaId && !situacao) return null;

  function marcar(s: SituacaoDoHorario | null, inclusaEm?: number) {
    limpar();
    resolver.mutate({ id: horario.id, situacao: s, cobrancaId: inclusaEm }, { onSuccess: () => confirmar(fraseDoHorario(s)) });
  }
  const verCobranca = (id: number) => (
    <Button variant="link" size="link" className="max-md:h-11" asChild>
      <Link href={`/financeiro?cobranca=${id}`}>Ver cobrança</Link>
    </Button>
  );

  return (
    <div className="flex flex-col gap-2 border-t border-line px-6 py-3" data-financeiro="horario-acoes">
      <FaixaDeErro />
      {cobrancaId ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-apoio text-ink-2">Cobrança lançada.</span>
          {verCobranca(cobrancaId)}
        </div>
      ) : situacao ? (
        <RespostaDoAtendimento situacao={situacao} onDesfazer={() => marcar(null)}>
          {inclusoEm !== null && verCobranca(inclusoEm)}
        </RespostaDoAtendimento>
      ) : (
        <AcoesDoAtendimento
          largo
          atendimento={{ id: horario.id, phone: horario.phone, nome: horario.nome, servicoNome: horario.servicoNome, preco: preco.data ?? null }}
          onLancar={setNova}
          onMarcar={marcar}
        />
      )}
      {nova && <NovaCobranca inicio={nova} onFechar={() => setNova(null)} />}
    </div>
  );
}
