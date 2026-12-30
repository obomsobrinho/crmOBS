"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { diaMesHoraSP } from "@/lib/fuso";
import { cn } from "@/lib/utils";
import type { AcaoDoHistorico } from "../api/fonte";
import { useHistorico } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";

const FEZ: Record<AcaoDoHistorico, string> = {
  criar_cobranca: "Lançou a cobrança",
  receber: "Registrou um pagamento",
  estornar: "Desfez um pagamento",
  descontar: "Deu desconto",
  renegociar: "Dividiu de novo",
  cancelar_cobranca: "Cancelou a cobrança",
  corrigir_cobranca: "Corrigiu a cobrança",
  correcao_de: "Lançou como correção",
  definir_exito: "Definiu o êxito",
  anexar_comprovante: "Anexou um comprovante",
  contato_apagado: "Apagou o contato",
};

/** "Histórico" (who did what) of one charge: closed until asked for, owner only (the database refuses others). */
export default function Historico({ cobrancaId }: { cobrancaId: number }) {
  const { fonte } = useFinanceiro();
  const [aberto, setAberto] = useState(false);
  const q = useHistorico(fonte, cobrancaId, aberto);
  return (
    <div className="contents" data-financeiro="historico">
      <Button variant="ghost" size="control" className="max-md:h-11" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        Histórico
        <ChevronDown size={14} className={cn(aberto && "rotate-180")} aria-hidden />
      </Button>
      {aberto &&
        (q.isError && !q.itens.length ? (
          <ErroDoBloco frase="Não deu para carregar o histórico." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
        ) : q.isPending ? (
          <p className="basis-full text-legenda text-ink-3">Carregando…</p>
        ) : (
          <>
            <ul className="flex basis-full flex-col gap-0.5">
              {q.itens.map((e) => (
                <li key={e.id} className="flex flex-wrap justify-between gap-x-2 text-legenda text-ink-2">
                  <span>
                    {FEZ[e.acao]}
                    {e.porNome ? ` · ${e.porNome}` : ""}
                  </span>
                  <span className="tabular-nums text-ink-3">{diaMesHoraSP(e.criadoEm)}</span>
                </li>
              ))}
            </ul>
            {q.hasNextPage && (
              <Button variant="link" size="link" className="max-md:h-11" carregando={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
                Ver mais
              </Button>
            )}
          </>
        ))}
    </div>
  );
}
