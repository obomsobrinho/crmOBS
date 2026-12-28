"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ROTULO_DO_HORARIO, type SituacaoDoHorario } from "@/lib/financeiro";
import { useDoHorario, usePrecos, useResolverHorario } from "../hooks/useFinanceiro";
import { FaixaDeErro, ProvedorDoFinanceiro, useFinanceiro, type AmbienteDoFinanceiro } from "./contexto";
import NovaCobranca from "./NovaCobranca";
import { useChave } from "./pecas";
import Receber from "./Receber";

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
  const { fonte, leitura, avisar, limpar } = useFinanceiro();
  const q = useDoHorario(fonte, horario.id);
  const precos = usePrecos(fonte);
  const resolver = useResolverHorario(fonte, avisar);
  const chave = useChave();
  const [lancando, setLancando] = useState(false);
  const [recebendo, setRecebendo] = useState<number | null>(null);
  const [vez, setVez] = useState(0);
  if (!q.data) return null;
  const { cobrancaId, situacao } = q.data;

  function marcar(s: SituacaoDoHorario | null) {
    limpar();
    setVez((v) => v + 1);
    resolver.mutate({ id: horario.id, situacao: s, chave: `${chave}-${vez}` });
  }

  return (
    <div className="flex flex-col gap-2 border-t border-line px-6 py-3" data-financeiro="horario-acoes">
      <FaixaDeErro />
      {cobrancaId ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-apoio text-ink-2">Cobrança lançada.</span>
          <Button variant="link" size="link" className="max-md:h-11" asChild>
            <Link href={`/financeiro?cobranca=${cobrancaId}`}>Ver cobrança</Link>
          </Button>
        </div>
      ) : situacao ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-apoio text-ink-2">{ROTULO_DO_HORARIO[situacao]}</span>
          {!leitura && (
            <Button variant="link" size="link" className="max-md:h-11" onClick={() => marcar(null)}>
              Desfazer
            </Button>
          )}
        </div>
      ) : (
        !leitura && (
          <>
            <Button size="field" className="justify-center max-md:h-11" onClick={() => setLancando(true)}>
              Lançar valor
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="field" className="justify-center max-md:h-11" onClick={() => marcar("faltou")}>
                Faltou
              </Button>
              <Button variant="ghost" size="field" className="justify-center max-md:h-11" onClick={() => marcar("sem_cobranca")}>
                Sem cobrança
              </Button>
            </div>
          </>
        )
      )}
      {lancando && (
        <NovaCobranca
          inicio={{
            contato: { phone: horario.phone, nome: horario.nome },
            agendamentoId: horario.id,
            descricao: horario.servicoNome,
            valor: horario.servicoId ? precos.data?.[horario.servicoId] : null,
          }}
          onFechar={() => setLancando(false)}
          onSalvar={(id, receber) => receber && setRecebendo(id)}
        />
      )}
      {recebendo !== null && <Receber cobrancaId={recebendo} onFechar={() => setRecebendo(null)} />}
    </div>
  );
}
