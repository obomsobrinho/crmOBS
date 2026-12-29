"use client";

import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { dinheiro, rotuloDaForma, rotuloDasPartes } from "@/lib/financeiro";
import { diaBR, mesAnoDoDia } from "@/lib/fuso";
import { useDebounce } from "@/lib/use-debounce";
import { useParcelas, useRecebidos } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import LinhaDaParcela from "./LinhaDaParcela";
import { useFinanceiroNaUrl } from "./na-url";
import { FimDaLista, nomeNaTela } from "./pecas";

const FILTROS = [
  [null, "Em aberto"],
  ["atrasadas", "Atrasadas"],
  ["a_vencer", "A vencer"],
  ["recebidos", "Recebidos"],
] as const;

const VAZIO = {
  aberto: "Nada a receber por enquanto. Lance uma cobrança em Nova cobrança.",
  atrasadas: "Nenhuma parcela atrasada.",
  a_vencer: "Nenhuma parcela a vencer.",
};

export default function AReceber({ mes, onPagar }: { mes: string; onPagar: (cobrancaId: number, parcelaId: number) => void }) {
  const { filtro, q, setU } = useFinanceiroNaUrl();
  const busca = useDebounce(q.trim(), 300);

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
      {filtro === "recebidos" ? (
        <Recebidos mes={mes} busca={busca} />
      ) : (
        <EmAberto filtro={filtro} busca={busca} onPagar={onPagar} />
      )}
    </div>
  );
}

function EmAberto({
  filtro,
  busca,
  onPagar,
}: {
  filtro: "atrasadas" | "a_vencer" | null;
  busca: string;
  onPagar: (cobrancaId: number, parcelaId: number) => void;
}) {
  const { fonte } = useFinanceiro();
  const { setU } = useFinanceiroNaUrl();
  // "Em aberto" is two keyset lists in a row: every late page first, then the ones to come.
  const primeira = useParcelas(fonte, filtro ?? "atrasadas", busca);
  const acabou = filtro === null && !primeira.isPending && !primeira.hasNextPage;
  const depois = useParcelas(fonte, "a_vencer", busca, acabou);
  // A cached second list is not shown before the first one ends.
  const itens = acabou ? [...primeira.itens, ...depois.itens] : primeira.itens;
  const atual = acabou ? depois : primeira;
  const carregando = primeira.isPending || (acabou && depois.isPending);
  const falhou = (primeira.isError && !primeira.itens.length) || (acabou && depois.isError && !depois.itens.length);

  if (falhou) {
    return (
      <ErroDoBloco
        frase="Não deu para carregar as cobranças."
        aoTentar={() => {
          void primeira.refetch();
          if (acabou) void depois.refetch();
        }}
        tentando={primeira.isFetching || depois.isFetching}
      />
    );
  }
  if (itens.length === 0) {
    return carregando ? (
      <Esqueleto forma="bloco" className="h-40" />
    ) : (
      <EstadoVazio icone={Wallet} texto={busca ? "Nada encontrado com essa busca." : VAZIO[filtro ?? "aberto"]} />
    );
  }
  return (
    <>
      <ul className="flex flex-col gap-2" data-financeiro="lista">
        {itens.map((l) => (
          <LinhaDaParcela
            key={l.id}
            linha={l}
            onAbrir={() => void setU({ cobranca: l.cobrancaId })}
            onPagar={() => onPagar(l.cobrancaId, l.id)}
          />
        ))}
      </ul>
      <FimDaLista q={atual} />
    </>
  );
}

/** Every valid receipt of the month on screen, newest first: what "Entrou" is made of. */
function Recebidos({ mes, busca }: { mes: string; busca: string }) {
  const { fonte } = useFinanceiro();
  const { setU } = useFinanceiroNaUrl();
  const q = useRecebidos(fonte, mes, busca);
  if (q.isError && !q.itens.length) {
    return <ErroDoBloco frase="Não deu para carregar os recebimentos." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (q.isPending) return <Esqueleto forma="bloco" className="h-40" />;
  if (!q.itens.length) {
    return (
      <EstadoVazio icone={Wallet} texto={busca ? "Nada encontrado com essa busca." : `Nenhum recebimento em ${mesAnoDoDia(`${mes}-01`)}.`} />
    );
  }
  return (
    <>
      <ul className="flex flex-col gap-2" data-financeiro="lista">
        {q.itens.map((r) => (
          <li key={r.id} className="rounded-lg border border-line-soft" data-financeiro="recebido">
            <Button variant="linha" size="linha-alta" className="w-full flex-row items-center gap-3 rounded-lg py-2.5" onClick={() => void setU({ cobranca: r.cobrancaId })}>
              <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                <span className="w-full truncate text-corpo font-semibold">{nomeNaTela(r.contatoNome, r.phone)}</span>
                <span className="w-full truncate text-legenda font-normal text-ink-3">{r.descricao}</span>
                <span className="text-legenda font-normal text-ink-2">
                  {[diaBR(r.pagoEm), rotuloDaForma(r.forma, r.vezes), rotuloDasPartes(r.ordens, r.ordemTotal, r.comExito)].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="shrink-0 text-corpo font-semibold tabular-nums">{dinheiro(r.valor)}</span>
            </Button>
          </li>
        ))}
      </ul>
      <FimDaLista q={q} />
    </>
  );
}
