"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { CabecalhoBloco } from "@/components/ContactFields";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { dinheiro, quandoDoAberto, type LinhaEmAberto } from "@/lib/financeiro";
import { cn } from "@/lib/utils";
import { useAbertoDoContato } from "../hooks/useFinanceiro";
import AmbienteDaFicha, { type PreviaDoBloco } from "./AmbienteDaFicha";
import { useFinanceiro } from "./contexto";
import FichaDoCliente from "./FichaDoCliente";
import NovaCobranca from "./NovaCobranca";

const LINHAS_A_VISTA = 3;

/**
 * The block "Financeiro" of the contact card (docs/plano-financeiro-tabelas.md, 9.3): how much is
 * open and what it is made of, one row per charge, adding up to the lead. A row opens the customer
 * sheet with that service open.
 */
export default function FinanceiroDoContato({ phone, nome, preview }: { phone: string; nome: string | null; preview?: PreviaDoBloco }) {
  return (
    <AmbienteDaFicha preview={preview}>
      <Bloco key={phone} phone={phone} nome={nome} />
    </AmbienteDaFicha>
  );
}

function Bloco({ phone, nome }: { phone: string; nome: string | null }) {
  const { fonte, leitura } = useFinanceiro();
  const q = useAbertoDoContato(fonte, phone);
  const [aberta, setAberta] = useState<number | null>(null);
  const [nova, setNova] = useState(false);
  const [todas, setTodas] = useState(false);

  const linhas = q.data?.linhas ?? [];
  // The lead is the sum of the rows, never another read: they cannot disagree.
  const saldo = linhas.reduce((s, l) => s + l.saldo, 0);
  const atrasado = linhas.reduce((s, l) => s + l.atrasado, 0);
  const daPessoa = linhas[0]?.cobrancaId ?? q.data?.ultima ?? null;
  const escondidas = todas ? 0 : Math.max(0, linhas.length - LINHAS_A_VISTA);
  // Empty block in one line: the sentence beside the title, or the only action there is.
  const semSaldo = !q.data || linhas.length > 0 ? undefined : daPessoa !== null ? "Nada em aberto" : leitura ? "Nenhuma cobrança" : undefined;
  const semCobranca = !!q.data && linhas.length === 0 && daPessoa === null;
  const novaCobranca = (
    <Button variant="outline" size="chrome" className="max-md:h-11" onClick={() => setNova(true)}>
      <Plus size={14} />
      Nova cobrança
    </Button>
  );

  return (
    <div data-slot="ficha-financeiro" className="mt-4 px-4">
      <div className="flex flex-col gap-2 border-t border-line-soft pt-4">
        <CabecalhoBloco rotulo="Financeiro" frase={semSaldo}>
          {semCobranca && !leitura && novaCobranca}
        </CabecalhoBloco>
        {!q.data ? (
          q.isError ? (
            <ErroDoBloco frase="Não deu para carregar o financeiro." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
          ) : (
            <Esqueleto forma="bloco" className="h-16" />
          )
        ) : (
          <>
            {linhas.length > 0 ? (
              <>
                <p className="flex flex-col" data-financeiro="aberto">
                  <span className="text-pagina tabular-nums">
                    Em aberto <span className="whitespace-nowrap">{dinheiro(saldo)}</span>
                  </span>
                  {atrasado > 0 && <span className="text-apoio tabular-nums text-danger-ink">{dinheiro(atrasado)} atrasado</span>}
                </p>
                <ul className="flex flex-col divide-y divide-line-soft">
                  {linhas.slice(0, linhas.length - escondidas).map((l) => (
                    <Linha key={l.cobrancaId} linha={l} onAbrir={() => setAberta(l.cobrancaId)} />
                  ))}
                </ul>
                {escondidas > 0 && (
                  <Button variant="ghost" size="chrome" className="-ml-2 self-start max-md:h-11" onClick={() => setTodas(true)}>
                    Ver mais {escondidas}
                  </Button>
                )}
              </>
            ) : null}
            {!semCobranca && (daPessoa !== null || !leitura) && (
              <div className="flex flex-wrap items-center gap-2">
                {!leitura && novaCobranca}
                {daPessoa !== null && (
                  <Button variant="ghost" size="chrome" className="max-md:h-11" onClick={() => setAberta(daPessoa)}>
                    Ver financeiro
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </div>
      <FichaDoCliente cobrancaId={aberta} onFechar={() => setAberta(null)} />
      {nova && <NovaCobranca inicio={{ contato: { phone, nome } }} onFechar={() => setNova(false)} />}
    </div>
  );
}

function Linha({ linha: l, onAbrir }: { linha: LinhaEmAberto; onAbrir: () => void }) {
  const { hoje } = useFinanceiro();
  const quando = quandoDoAberto(l, hoje);
  return (
    <li data-financeiro="em-aberto">
      {/* The tint bleeds 8px past the text on both sides, so text keeps the block's alignment. */}
      <Button variant="linha" size="none" className="-mx-2 flex w-[calc(100%+1rem)] flex-col items-stretch gap-0.5 rounded-md px-2 py-2 text-left max-md:min-h-11" onClick={onAbrir}>
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="line-clamp-2 min-w-0 flex-1 basis-28 break-words text-corpo font-semibold text-ink">{l.descricao}</span>
          <span className="ml-auto whitespace-nowrap text-apoio font-medium tabular-nums text-ink-2" data-financeiro="falta">
            Falta {dinheiro(l.saldo)}
          </span>
        </span>
        <span className={cn("text-legenda font-normal tabular-nums", quando.atrasada ? "text-danger-ink" : "text-ink-3")} data-financeiro="quando">
          {quando.texto}
        </span>
      </Button>
    </li>
  );
}
