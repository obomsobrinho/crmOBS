"use client";

import { CalendarClock } from "lucide-react";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Paginacao } from "@/components/ui/paginacao";
import { PAGINA_FINANCEIRO, dinheiro } from "@/lib/financeiro";
import { diaMesCurtoHoraSP } from "@/lib/fuso";
import { usePrevistos, usePrevistosTotal } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import { nomeDoHorario } from "./FaltaLancar";
import { useFinanceiroNaUrl } from "./na-url";

/** Every future appointment, the nearest first, at the current price. Read only, and in no card. */
export default function Previstos({ busca }: { busca: string }) {
  const { fonte, hoje } = useFinanceiro();
  const { paginas } = useFinanceiroNaUrl(hoje);
  const q = usePrevistos(fonte, busca, paginas);
  const total = usePrevistosTotal(fonte, busca);
  if (q.isError && !q.itens.length) {
    return <ErroDoBloco frase="Não deu para carregar os previstos." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (q.isPending || (!q.itens.length && q.total > 0)) return <Esqueleto forma="bloco" className="h-40" />;
  if (!q.itens.length) {
    return <EstadoVazio icone={CalendarClock} texto={busca ? `Nada encontrado para "${busca}".` : "Nenhum horário marcado para a frente."} />;
  }
  return (
    <>
      {total.data && (
        <p className="flex flex-wrap items-baseline gap-x-3 text-apoio" data-financeiro="total-previsto">
          <span>
            Previsto: <strong className="tabular-nums">{dinheiro(total.data.soma)}</strong>
          </span>
          {total.data.semValor > 0 && <span className="text-ink-3">{total.data.semValor} sem valor</span>}
        </p>
      )}
      <ul className="flex flex-col gap-2" data-financeiro="lista">
        {q.itens.map((h) => (
          <li key={h.id} className="flex items-center gap-3 rounded-lg border border-line-soft px-3 py-2.5" data-financeiro="previsto">
            <div className="min-w-0 flex-1">
              <p className="truncate text-corpo font-semibold">{nomeDoHorario(h)}</p>
              <p className="line-clamp-2 break-words text-legenda text-ink-3">
                {h.servicoNome} · {diaMesCurtoHoraSP(h.inicio)}
              </p>
            </div>
            <span className={h.preco === null ? "shrink-0 text-legenda text-ink-3" : "shrink-0 text-corpo font-semibold tabular-nums"}>
              {h.preco === null ? "Sem valor" : dinheiro(h.preco)}
            </span>
          </li>
        ))}
      </ul>
      <Paginacao pagina={paginas.pagina} porPagina={PAGINA_FINANCEIRO} total={q.total} aoMudar={paginas.aoMudar} />
    </>
  );
}
