"use client";

import { CalendarCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { ROTULO_DO_HORARIO, dinheiro, type SituacaoDoHorario } from "@/lib/financeiro";
import { diaMesCurtoHoraSP } from "@/lib/fuso";
import type { HorarioPendente } from "../api/fonte";
import { useFaltaLancar, useResolverHorario } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import { FimDaLista, nomeNaTela } from "./pecas";

export type Resolvidos = Record<number, { item: HorarioPendente; situacao: SituacaoDoHorario }>;

export const nomeDoHorario = (h: HorarioPendente) =>
  nomeNaTela(h.displayName || h.nomeDoAgendamento || h.nomeWpp, h.phone);

export const fraseDoHorario = (s: SituacaoDoHorario | null) => (s ? `Marcado: ${ROTULO_DO_HORARIO[s].toLowerCase()}` : "Desfeito");

/**
 * Past confirmed appointments with no charge. "Faltou" is one click; the row
 * stays with "Desfazer" until the person leaves the screen (`resolvidos` lives in the screen).
 */
export default function FaltaLancar({
  resolvidos,
  setResolvidos,
  onLancar,
}: {
  resolvidos: Resolvidos;
  setResolvidos: (f: (r: Resolvidos) => Resolvidos) => void;
  /** `cortesia` = "Não cobrei": the same form, with the value at zero. */
  onLancar: (h: HorarioPendente, cortesia?: boolean) => void;
}) {
  const { fonte, leitura, avisar, limpar, confirmar } = useFinanceiro();
  const q = useFaltaLancar(fonte, true);
  const semO = (r: Resolvidos, id: number) => Object.fromEntries(Object.entries(r).filter(([k]) => Number(k) !== id));
  const resolver = useResolverHorario(fonte, (e, v) => {
    avisar(e);
    const item = resolvidos[v.id]?.item ?? q.itens.find((h) => h.id === v.id);
    setResolvidos((r) => (v.antes && item ? { ...r, [v.id]: { item, situacao: v.antes } } : semO(r, v.id)));
  });
  const itens = [...q.itens];
  for (const { item } of Object.values(resolvidos)) if (!itens.some((x) => x.id === item.id)) itens.push(item);
  itens.sort((a, b) => b.inicio.localeCompare(a.inicio) || b.id - a.id);

  function mudar(item: HorarioPendente, situacao: SituacaoDoHorario | null) {
    limpar();
    const antes = resolvidos[item.id]?.situacao ?? null;
    setResolvidos((r) => (situacao ? { ...semO(r, item.id), [item.id]: { item, situacao } } : semO(r, item.id)));
    resolver.mutate({ id: item.id, situacao, antes }, { onSuccess: () => confirmar(fraseDoHorario(situacao)) });
  }

  if (q.isError && !q.itens.length) {
    return <ErroDoBloco frase="Não deu para carregar os atendimentos." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (q.isPending) return <Esqueleto forma="bloco" className="h-40" />;
  if (itens.length === 0) return <EstadoVazio icone={CalendarCheck} texto="Todo atendimento já tem valor." />;

  return (
    <>
      <p className="text-apoio text-ink-2">
        Atendimentos da agenda que já passaram e ainda não têm valor. Informe o valor, ou diga que não cobrou ou que a pessoa faltou.
      </p>
      <ul className="flex flex-col gap-2" data-financeiro="lista">
        {itens.map((h) => {
          const feito = resolvidos[h.id]?.situacao;
          return (
            <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line-soft px-3 py-2.5" data-financeiro="horario">
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-corpo font-semibold">{nomeDoHorario(h)}</p>
                <p className="line-clamp-2 break-words text-legenda text-ink-3">
                  {h.servicoNome} · {diaMesCurtoHoraSP(h.inicio)}
                  {h.preco ? ` · ${dinheiro(h.preco)}` : ""}
                </p>
              </div>
              {feito ? (
                <div className="flex items-center gap-2">
                  <span className="text-apoio text-ink-2">{ROTULO_DO_HORARIO[feito]}</span>
                  {!leitura && (
                    <Button
                      variant="link"
                      size="link"
                      className="max-md:h-11"
                      carregando={resolver.isPending && resolver.variables?.id === h.id}
                      onClick={() => mudar(h, null)}
                    >
                      Desfazer
                    </Button>
                  )}
                </div>
              ) : (
                !leitura && (
                  <div className="flex flex-wrap gap-1.5">
                    <Button size="control" className="max-md:h-11" onClick={() => onLancar(h)}>
                      Informar valor
                    </Button>
                    <Button variant="outline" size="control" className="max-md:h-11" onClick={() => mudar(h, "faltou")}>
                      Faltou
                    </Button>
                    <Button variant="ghost" size="control" className="max-md:h-11" onClick={() => onLancar(h, true)}>
                      Não cobrei
                    </Button>
                  </div>
                )
              )}
            </li>
          );
        })}
      </ul>
      <FimDaLista q={q} />
    </>
  );
}
