"use client";

import { CalendarCheck } from "lucide-react";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Paginacao } from "@/components/ui/paginacao";
import { PAGINA_FINANCEIRO, chaveDoServico, dinheiro, type SituacaoDoHorario } from "@/lib/financeiro";
import { diaMesCurtoHoraSP } from "@/lib/fuso";
import type { HorarioPendente } from "../api/fonte";
import { useFaltaLancar, useResolverHorario } from "../hooks/useFinanceiro";
import AcoesDoAtendimento, { RespostaDoAtendimento, fraseDoHorario } from "./AcoesDoAtendimento";
import { useFinanceiro } from "./contexto";
import type { InicioDaCobranca } from "./NovaCobranca";
import { useFinanceiroNaUrl } from "./na-url";
import { nomeNaTela } from "./pecas";

/** `pagina`: the page the row was answered on, where it stays. */
export type Resolvidos = Record<number, { item: HorarioPendente; situacao: SituacaoDoHorario; pagina: number }>;

export const nomeDoHorario = (h: HorarioPendente) =>
  nomeNaTela(h.displayName || h.nomeDoAgendamento || h.nomeWpp, h.phone);

/**
 * "A confirmar": past confirmed appointments nobody answered. An answered row stays with "Desfazer"
 * until the person leaves the screen (`resolvidos` lives in the screen).
 */
export default function FaltaLancar({
  busca,
  resolvidos,
  setResolvidos,
  onLancar,
}: {
  busca: string;
  resolvidos: Resolvidos;
  setResolvidos: (f: (r: Resolvidos) => Resolvidos) => void;
  onLancar: (inicio: InicioDaCobranca) => void;
}) {
  const { fonte, hoje, avisar, limpar, confirmar } = useFinanceiro();
  const { paginas } = useFinanceiroNaUrl(hoje);
  const q = useFaltaLancar(fonte, busca, paginas);
  const semO = (r: Resolvidos, id: number) => Object.fromEntries(Object.entries(r).filter(([k]) => Number(k) !== id));
  const resolver = useResolverHorario(fonte, (e, v) => {
    avisar(e);
    const item = resolvidos[v.id]?.item ?? q.itens.find((h) => h.id === v.id);
    const pagina = resolvidos[v.id]?.pagina ?? paginas.pagina;
    setResolvidos((r) => (v.antes && item ? { ...r, [v.id]: { item, situacao: v.antes, pagina } } : semO(r, v.id)));
  });
  const itens = [...q.itens];
  const procurado = chaveDoServico(busca);
  for (const { item, pagina } of Object.values(resolvidos)) {
    if (pagina !== paginas.pagina) continue;
    if (chaveDoServico(nomeDoHorario(item)).includes(procurado) && !itens.some((x) => x.id === item.id)) itens.push(item);
  }
  itens.sort((a, b) => b.inicio.localeCompare(a.inicio) || b.id - a.id);

  function mudar(item: HorarioPendente, situacao: SituacaoDoHorario | null, cobrancaId?: number) {
    limpar();
    const antes = resolvidos[item.id]?.situacao ?? null;
    setResolvidos((r) => (situacao ? { ...semO(r, item.id), [item.id]: { item, situacao, pagina: paginas.pagina } } : semO(r, item.id)));
    resolver.mutate({ id: item.id, situacao, cobrancaId, antes }, { onSuccess: () => confirmar(fraseDoHorario(situacao)) });
  }

  if (q.isError && !q.itens.length) {
    return <ErroDoBloco frase="Não deu para carregar os atendimentos." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (q.isPending || (!itens.length && q.total > 0)) return <Esqueleto forma="bloco" className="h-40" />;
  if (itens.length === 0) {
    return <EstadoVazio icone={CalendarCheck} texto={busca ? `Nada encontrado para "${busca}".` : "Nada para confirmar."} />;
  }

  return (
    <>
      <p className="text-apoio text-ink-2">Horários da agenda que já passaram. Diga se a pessoa foi atendida ou faltou.</p>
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
                <RespostaDoAtendimento
                  situacao={feito}
                  carregando={resolver.isPending && resolver.variables?.id === h.id}
                  onDesfazer={() => mudar(h, null)}
                />
              ) : (
                <AcoesDoAtendimento
                  atendimento={{ id: h.id, phone: h.phone, nome: nomeDoHorario(h), servicoNome: h.servicoNome, preco: h.preco }}
                  onLancar={onLancar}
                  onMarcar={(situacao, cobrancaId) => mudar(h, situacao, cobrancaId)}
                />
              )}
            </li>
          );
        })}
      </ul>
      <Paginacao pagina={paginas.pagina} porPagina={PAGINA_FINANCEIRO} total={q.total} aoMudar={paginas.aoMudar} />
    </>
  );
}
