"use client";

import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { useDebounce } from "@/lib/use-debounce";
import { useFimDaLista } from "@/lib/use-fim-da-lista";
import { useParcelas } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import LinhaDaParcela from "./LinhaDaParcela";
import { useFinanceiroNaUrl } from "./na-url";

const FILTROS = [
  [null, "Em aberto"],
  ["atrasadas", "Atrasadas"],
  ["a_vencer", "A vencer"],
  ["pagas", "Pagas"],
] as const;

const VAZIO = {
  aberto: "Nada a receber por enquanto. Lance uma cobrança em Nova cobrança.",
  atrasadas: "Nenhuma parcela atrasada.",
  a_vencer: "Nenhuma parcela a vencer.",
  pagas: "Nenhuma parcela paga ainda.",
};

export default function AReceber({ onReceber }: { onReceber: (cobrancaId: number, parcelaId: number) => void }) {
  const { fonte } = useFinanceiro();
  const { filtro, q, setU } = useFinanceiroNaUrl();
  const busca = useDebounce(q.trim(), 300);
  // "Em aberto" is two keyset lists in a row: every late page first, then the ones to come.
  const atrasadas = useParcelas(fonte, filtro === null ? "atrasadas" : filtro, busca);
  const depois = useParcelas(fonte, "a_vencer", busca, filtro === null && !atrasadas.isPending && !atrasadas.hasNextPage);
  const itens = filtro === null ? [...atrasadas.itens, ...depois.itens] : atrasadas.itens;
  const atual = filtro === null && !atrasadas.hasNextPage ? depois : atrasadas;
  const carregando = atrasadas.isPending || (filtro === null && !atrasadas.hasNextPage && depois.isPending);
  const falhou = atrasadas.isError || (filtro === null && depois.isError);
  const temMais = !!atual.hasNextPage;
  const fim = useFimDaLista(temMais, atual.isFetchingNextPage, () => void atual.fetchNextPage());

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <CampoBusca
          valor={q}
          aoMudar={(v) => void setU({ q: v || null })}
          placeholder="Buscar por nome ou referência"
          rotulo="Buscar"
          className="w-full sm:w-64 max-md:h-11"
        />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtro">
          {FILTROS.map(([valor, rotulo]) => (
            <Button
              key={rotulo}
              variant="alternavel"
              size="chip"
              className="max-md:h-11"
              aria-pressed={filtro === valor}
              onClick={() => void setU({ filtro: valor })}
            >
              {rotulo}
            </Button>
          ))}
        </div>
      </div>
      {falhou ? (
        <ErroDoBloco
          frase="Não deu para carregar as cobranças."
          aoTentar={() => {
            void atrasadas.refetch();
            if (filtro === null) void depois.refetch();
          }}
          tentando={atrasadas.isFetching}
        />
      ) : itens.length === 0 ? (
        carregando ? (
          <Esqueleto forma="bloco" className="h-40" />
        ) : (
          <EstadoVazio
            icone={Wallet}
            texto={busca ? "Nada encontrado com essa busca." : VAZIO[filtro ?? "aberto"]}
          />
        )
      ) : (
        <ul className="flex flex-col gap-2" data-financeiro="lista">
          {itens.map((l) => (
            <LinhaDaParcela
              key={l.id}
              linha={l}
              onAbrir={() => void setU({ cobranca: l.cobrancaId })}
              onReceber={() => onReceber(l.cobrancaId, l.id)}
            />
          ))}
        </ul>
      )}
      {temMais && <div ref={fim} className="h-6" aria-hidden />}
    </div>
  );
}
