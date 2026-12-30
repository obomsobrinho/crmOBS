"use client";

import { CalendarClock } from "lucide-react";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { dinheiro } from "@/lib/financeiro";
import { diaMesCurtoHoraSP } from "@/lib/fuso";
import { usePrevistos, usePrevistosTotal } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import { nomeDoHorario } from "./FaltaLancar";
import { useFinanceiroNaUrl } from "./na-url";
import { Celula, Linha, NomeDaLinha, RodapeDaLista, Tabela, type Coluna } from "@/components/tabela";

const COLUNAS: Coluna[] = [
  { titulo: "Cliente", largura: "w-[26%]" },
  { titulo: "Serviço" },
  { titulo: "Horário", largura: "w-36" },
  { titulo: "Valor", largura: "w-32", direita: true },
];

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
      <Tabela rotulo="Previstos" colunas={COLUNAS} esmaecida={q.isPlaceholderData}>
        {q.itens.map((h) => (
          <Linha key={h.id} data-financeiro="previsto">
            <Celula papel="nome">
              <NomeDaLinha nome={nomeDoHorario(h)} />
            </Celula>
            <Celula papel="resto">
              <span className="block truncate text-apoio text-ink-2" title={h.servicoNome}>
                {h.servicoNome}
              </span>
            </Celula>
            <Celula papel="resto" className="text-apoio tabular-nums">
              {diaMesCurtoHoraSP(h.inicio)}
            </Celula>
            <Celula papel="valor" className={h.preco === null ? "text-legenda text-ink-3" : "text-corpo font-bold tabular-nums"}>
              {h.preco === null ? "Sem valor" : dinheiro(h.preco)}
            </Celula>
          </Linha>
        ))}
      </Tabela>
      <RodapeDaLista total={q.total} paginas={paginas} />
    </>
  );
}
