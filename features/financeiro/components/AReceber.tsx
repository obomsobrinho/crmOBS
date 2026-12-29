"use client";

import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { dinheiro, rotuloDaForma, rotuloDasPartes } from "@/lib/financeiro";
import { noPeriodo, type PeriodoDoFinanceiro } from "@/lib/financeiro-periodo";
import { diaBR } from "@/lib/fuso";
import { useDebounce } from "@/lib/use-debounce";
import { useParcelas, useRecebidos } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import LinhaDaParcela from "./LinhaDaParcela";
import { useFinanceiroNaUrl, type FiltroDaLista } from "./na-url";
import { FimDaLista, nomeNaTela } from "./pecas";

const VAZIO = {
  aberto: "Nada a receber por enquanto. Lance uma cobrança em Nova cobrança.",
  atrasadas: "Nenhuma parcela atrasada.",
};

export default function AReceber({
  periodo,
  semValor,
  onPagar,
  children,
}: {
  periodo: PeriodoDoFinanceiro;
  /** Past appointments with no value yet; null hides the filter (no agenda). */
  semValor: number | null;
  onPagar: (cobrancaId: number, parcelaId: number) => void;
  /** The list of those appointments. */
  children: React.ReactNode;
}) {
  const { hoje } = useFinanceiro();
  const { filtro: naUrl, q, setU } = useFinanceiroNaUrl(hoje);
  const filtro = naUrl === "sem_valor" && semValor === null ? null : naUrl;
  const busca = useDebounce(q.trim(), 300);
  const filtros: [FiltroDaLista | null, string][] = [
    [null, "Em aberto"],
    // Second, so a phone shows it without scrolling the row.
    ...(semValor === null ? [] : [["sem_valor", "Sem valor"] as [FiltroDaLista, string]]),
    ["atrasadas", "Atrasadas"],
    ["no_periodo", "Vencem no período"],
    ["recebidos", "Recebidos"],
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {filtro !== "sem_valor" && (
          <CampoBusca
            valor={q}
            aoMudar={(v) => void setU({ q: v || null })}
            placeholder="Buscar por nome ou referência"
            rotulo="Buscar"
            className="w-full sm:w-64 max-md:h-11"
          />
        )}
        <div
          className="flex gap-1.5 max-md:-mx-3 max-md:w-[calc(100%+1.5rem)] max-md:overflow-x-auto max-md:px-3 max-md:[scrollbar-width:none]"
          role="group"
          aria-label="Filtro"
        >
          {filtros.map(([valor, rotulo]) => (
            <Button
              key={rotulo}
              variant="alternavel"
              size="chip"
              className="shrink-0 max-md:h-11"
              aria-pressed={filtro === valor}
              onClick={() => void setU({ filtro: valor })}
            >
              {rotulo}
              {valor === "sem_valor" && !!semValor && <span className="tabular-nums">{semValor >= 100 ? "99+" : semValor}</span>}
            </Button>
          ))}
        </div>
      </div>
      {filtro === "sem_valor" ? (
        children
      ) : filtro === "recebidos" ? (
        <Recebidos periodo={periodo} busca={busca} />
      ) : (
        <EmAberto key={filtro ?? "aberto"} filtro={filtro} periodo={periodo} busca={busca} onPagar={onPagar} />
      )}
    </div>
  );
}

function EmAberto({
  filtro,
  periodo,
  busca,
  onPagar,
}: {
  filtro: "atrasadas" | "no_periodo" | null;
  periodo: PeriodoDoFinanceiro;
  busca: string;
  onPagar: (cobrancaId: number, parcelaId: number) => void;
}) {
  const { fonte, hoje } = useFinanceiro();
  const { setU } = useFinanceiroNaUrl(hoje);
  // "Em aberto" is two keyset lists in a row: every late page first, then the ones to come.
  const primeira = useParcelas(fonte, filtro ?? "atrasadas", busca, true, filtro === "no_periodo" ? periodo : undefined);
  const acabou = filtro === null && !primeira.isPending && !primeira.hasNextPage;
  const depois = useParcelas(fonte, "a_vencer", busca, acabou);
  // A cached second list is not shown before the first one ends.
  const itens = acabou ? [...primeira.itens, ...depois.itens] : primeira.itens;
  const atual = acabou ? depois : primeira;
  // The rows of another period never stand under this one.
  const trocando = filtro === "no_periodo" && primeira.isPlaceholderData;
  const carregando = trocando || primeira.isPending || (acabou && depois.isPending);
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
  if (trocando || itens.length === 0) {
    return carregando ? (
      <Esqueleto forma="bloco" className="h-40" />
    ) : (
      <EstadoVazio icone={Wallet} texto={busca ? "Nada encontrado com essa busca." : filtro === "no_periodo" ? `Nada em aberto que vença ${noPeriodo(periodo, hoje)}.` : VAZIO[filtro ?? "aberto"]} />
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

/** Every valid receipt of the period on screen, newest first: what "Entrou" is made of. */
function Recebidos({ periodo, busca }: { periodo: PeriodoDoFinanceiro; busca: string }) {
  const { fonte, hoje } = useFinanceiro();
  const { setU } = useFinanceiroNaUrl(hoje);
  const q = useRecebidos(fonte, periodo, busca);
  if (q.isError && !q.itens.length) {
    return <ErroDoBloco frase="Não deu para carregar os recebimentos." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  // The rows of another period never stand under this one.
  if (q.isPending || q.isPlaceholderData) return <Esqueleto forma="bloco" className="h-40" />;
  if (!q.itens.length) {
    return (
      <EstadoVazio icone={Wallet} texto={busca ? "Nada encontrado com essa busca." : `Nenhum recebimento ${noPeriodo(periodo, hoje)}.`} />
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
