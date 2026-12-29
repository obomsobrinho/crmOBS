"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { CabecalhoBloco } from "@/components/ContactFields";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { dinheiro, ehCortesia, exitoAguardado, rotuloDoExito } from "@/lib/financeiro";
import { ProvedorDeDados } from "@/lib/query/provedor";
import { useSessaoOpcional } from "@/lib/sessao";
import { useHojeSP } from "@/lib/use-hoje";
import type { FonteFinanceiro, Lancamento } from "../api/fonte";
import { buscarContatosDoFinanceiro, fonteDoFinanceiroDoNavegador } from "../api/navegador";
import { useLancamentos, useResumoDoContato } from "../hooks/useFinanceiro";
import { FaixaDeErro, ProvedorDoFinanceiro, useFinanceiro, type AmbienteDoFinanceiro } from "./contexto";
import FichaDoCliente from "./FichaDoCliente";
import NovaCobranca from "./NovaCobranca";
import RegistrarPagamento from "./RegistrarPagamento";

/** `/design` only: the page passes the source in (this file never imports the memory one). */
export interface PreviaDoBloco {
  fonte: FonteFinanceiro;
  buscarContatos: AmbienteDoFinanceiro["buscarContatos"];
  hoje: string;
  dono?: boolean;
}

/**
 * The "Financeiro" block of the contact card (both surfaces): open balance, the last charges, 10 at a
 * time, and "Nova cobrança". Outside the app and with no preview, it draws nothing.
 */
export default function ContatoFinanceiro({ phone, nome, preview }: { phone: string; nome: string | null; preview?: PreviaDoBloco }) {
  const sessao = useSessaoOpcional();
  const hoje = useHojeSP();
  if (preview) return <ComPrevia phone={phone} nome={nome} preview={preview} />;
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

function ComPrevia({ phone, nome, preview }: { phone: string; nome: string | null; preview: PreviaDoBloco }) {
  return (
    <ProvedorDeDados identidade={`design-ficha:${phone}`}>
      <ProvedorDoFinanceiro
        ambiente={{ fonte: preview.fonte, buscarContatos: preview.buscarContatos, dono: preview.dono ?? true, leitura: false, hoje: preview.hoje }}
      >
        <Bloco key={phone} phone={phone} nome={nome} />
      </ProvedorDoFinanceiro>
    </ProvedorDeDados>
  );
}

function situacao(c: Lancamento): { texto: string; atrasado: boolean } {
  if (c.canceladaEm) return { texto: c.substituidaPor ? "Corrigida" : "Cancelada", atrasado: false };
  if (ehCortesia(c)) return { texto: "Cortesia", atrasado: false };
  const esperando = exitoAguardado(c);
  if (esperando) return { texto: esperando, atrasado: false };
  if (c.atrasado > 0) return { texto: `Atrasado ${dinheiro(c.atrasado)}`, atrasado: true };
  if (c.saldo > 0) return { texto: `Falta ${dinheiro(c.saldo)}`, atrasado: false };
  if (c.exitoPercentual !== null && c.exitoSituacao && c.exitoSituacao !== "definido") {
    return { texto: rotuloDoExito(c.exitoPercentual, c.exitoSituacao), atrasado: false };
  }
  return { texto: c.pago > 0 ? "Quitada" : "Sem saldo", atrasado: false };
}

function Bloco({ phone, nome }: { phone: string; nome: string | null }) {
  const { fonte, leitura } = useFinanceiro();
  const resumo = useResumoDoContato(fonte, phone);
  const q = useLancamentos(fonte, phone);
  const [aberta, setAberta] = useState<number | null>(null);
  const [nova, setNova] = useState(false);
  const [pagando, setPagando] = useState<number | null>(null);

  return (
    <div data-slot="painel-financeiro" className="mx-4 mt-[18px] flex flex-col gap-2 border-t border-line-soft pt-4">
      <CabecalhoBloco rotulo="Financeiro" />
      <FaixaDeErro />
      {resumo.data && resumo.data.saldo > 0 && (
        <p className="text-corpo" data-financeiro="aberto">
          Em aberto: <strong className="tabular-nums">{dinheiro(resumo.data.saldo)}</strong>
          {resumo.data.atrasado > 0 && <span className="text-danger-ink"> (atrasado {dinheiro(resumo.data.atrasado)})</span>}
        </p>
      )}
      {q.isError && !q.itens.length ? (
        <ErroDoBloco frase="Não deu para carregar as cobranças." aoTentar={() => void q.refetch()} tentando={q.isFetching} />
      ) : (
        !q.isPending && q.itens.length === 0 && <p className="text-legenda text-ink-3">Nenhuma cobrança deste contato.</p>
      )}
      <ul className="flex flex-col gap-1.5">
        {q.itens.filter((c) => c.substituidaPor === null).map((c) => {
          const s = situacao(c);
          return (
            <li key={c.id} className="rounded-lg border border-line-soft bg-bloco">
              <Button variant="linha" size="linha-alta" className="w-full flex-row items-center gap-2 rounded-lg" onClick={() => setAberta(c.id)}>
                <span className="flex min-w-0 flex-1 flex-col items-start">
                  <span className="line-clamp-2 w-full whitespace-normal break-words text-left text-apoio font-medium">{c.descricao}</span>
                  <span className={s.atrasado ? "text-legenda font-normal text-danger-ink" : "text-legenda font-normal text-ink-3"}>{s.texto}</span>
                </span>
                <span className="shrink-0 text-apoio tabular-nums">{c.total > 0 ? dinheiro(c.total) : ""}</span>
              </Button>
            </li>
          );
        })}
      </ul>
      {q.hasNextPage && (
        <Button variant="link" size="link" carregando={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          Ver mais
        </Button>
      )}
      {!leitura && (
        <Button variant="outline" size="control" className="self-start max-md:h-11" onClick={() => setNova(true)}>
          <Plus size={14} />
          Nova cobrança
        </Button>
      )}
      <FichaDoCliente cobrancaId={aberta} onFechar={() => setAberta(null)} />
      {nova && (
        <NovaCobranca
          inicio={{ contato: { phone, nome } }}
          onFechar={() => setNova(false)}
          onSalvar={(id, pagar) => pagar && setPagando(id)}
        />
      )}
      {pagando !== null && <RegistrarPagamento cobrancaId={pagando} onFechar={() => setPagando(null)} />}
    </div>
  );
}
