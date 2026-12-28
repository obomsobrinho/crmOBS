"use client";

import { useState } from "react";
import { CalendarCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { ROTULO_DO_HORARIO, dinheiro, type SituacaoDoHorario } from "@/lib/financeiro";
import { diaMesCurtoHoraSP } from "@/lib/fuso";
import { useFimDaLista } from "@/lib/use-fim-da-lista";
import type { HorarioPendente } from "../api/fonte";
import { useFaltaLancar, useResolverHorario } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import { nomeNaTela } from "./pecas";

export type Resolvidos = Record<number, { item: HorarioPendente; situacao: SituacaoDoHorario }>;

export const nomeDoHorario = (h: HorarioPendente) =>
  nomeNaTela(h.displayName || h.nomeDoAgendamento || h.nomeWpp, h.phone);

/**
 * Past confirmed appointments with no charge. "Faltou" and "Sem cobrança" are one click; the row
 * stays with "Desfazer" until the person leaves the screen (`resolvidos` lives in the screen).
 */
export default function FaltaLancar({
  resolvidos,
  setResolvidos,
  onLancar,
}: {
  resolvidos: Resolvidos;
  setResolvidos: (f: (r: Resolvidos) => Resolvidos) => void;
  onLancar: (h: HorarioPendente) => void;
}) {
  const { fonte, leitura, avisar, limpar } = useFinanceiro();
  const q = useFaltaLancar(fonte, true);
  const resolver = useResolverHorario(fonte, (e, id) => {
    avisar(e);
    setResolvidos((r) => Object.fromEntries(Object.entries(r).filter(([k]) => Number(k) !== id)));
  });
  const temMais = !!q.hasNextPage;
  const fim = useFimDaLista(temMais, q.isFetchingNextPage, () => void q.fetchNextPage());
  // Ids already asked to be undone keep the row until the answer.
  const [chaves] = useState(() => new Map<string, string>());

  const itens = [...q.itens];
  for (const { item } of Object.values(resolvidos)) if (!itens.some((x) => x.id === item.id)) itens.push(item);
  itens.sort((a, b) => b.inicio.localeCompare(a.inicio) || b.id - a.id);

  function mudar(item: HorarioPendente, situacao: SituacaoDoHorario | null) {
    limpar();
    const k = `${item.id}:${situacao}`;
    if (!chaves.has(k)) chaves.set(k, crypto.randomUUID());
    setResolvidos((r) => {
      const resto = Object.fromEntries(Object.entries(r).filter(([id]) => Number(id) !== item.id));
      return situacao ? { ...resto, [item.id]: { item, situacao } } : resto;
    });
    resolver.mutate({ id: item.id, situacao, chave: chaves.get(k)! });
    // A new click after an undo is another send.
    chaves.delete(`${item.id}:${situacao ? null : "faltou"}`);
    chaves.delete(`${item.id}:${situacao ? null : "sem_cobranca"}`);
  }

  if (q.isError) return <ErroDoBloco frase="Não deu para carregar os horários." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  if (q.isPending) return <Esqueleto forma="bloco" className="h-40" />;
  if (itens.length === 0) return <EstadoVazio icone={CalendarCheck} texto="Nenhum horário esperando lançamento." />;

  return (
    <>
      <ul className="flex flex-col gap-2" data-financeiro="lista">
        {itens.map((h) => {
          const feito = resolvidos[h.id]?.situacao;
          return (
            <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line-soft px-3 py-2.5" data-financeiro="horario">
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-corpo font-semibold">{nomeDoHorario(h)}</p>
                <p className="truncate text-legenda text-ink-3">
                  {h.servicoNome} · {diaMesCurtoHoraSP(h.inicio)}
                  {h.preco ? ` · ${dinheiro(h.preco)}` : ""}
                </p>
              </div>
              {feito ? (
                <div className="flex items-center gap-2">
                  <span className="text-apoio text-ink-2">{ROTULO_DO_HORARIO[feito]}</span>
                  {!leitura && (
                    <Button variant="link" size="link" className="max-md:h-11" onClick={() => mudar(h, null)}>
                      Desfazer
                    </Button>
                  )}
                </div>
              ) : (
                !leitura && (
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="control" className="max-md:h-11" onClick={() => onLancar(h)}>
                      Lançar valor
                    </Button>
                    <Button variant="outline" size="control" className="max-md:h-11" onClick={() => mudar(h, "faltou")}>
                      Faltou
                    </Button>
                    <Button variant="ghost" size="control" className="max-md:h-11" onClick={() => mudar(h, "sem_cobranca")}>
                      Sem cobrança
                    </Button>
                  </div>
                )
              )}
            </li>
          );
        })}
      </ul>
      {temMais && <div ref={fim} className="h-6" aria-hidden />}
    </>
  );
}
