"use client";

import { Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CampoBusca } from "@/components/ui/campo-busca";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Esqueleto } from "@/components/ui/esqueleto";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dinheiro, rotuloDaForma, rotuloDasPartes } from "@/lib/financeiro";
import { noPeriodo, type PeriodoDoFinanceiro } from "@/lib/financeiro-periodo";
import { diaBR } from "@/lib/fuso";
import { useDebounce } from "@/lib/use-debounce";
import { useParcelas, useRecebidos } from "../hooks/useFinanceiro";
import { useFinanceiro } from "./contexto";
import LinhaDaParcela from "./LinhaDaParcela";
import { useFinanceiroNaUrl, type FiltroDaLista } from "./na-url";
import { nomeNaTela } from "./pecas";
import { Celula, Linha, NomeDaLinha, RodapeDaLista, Tabela, type Coluna } from "@/components/tabela";

const VAZIO = {
  aberto: "Nada a receber por enquanto. Lance uma cobrança em Nova cobrança.",
  atrasadas: "Nenhuma parcela atrasada.",
};

const COLUNAS_EM_ABERTO: Coluna[] = [
  { titulo: "Cliente", largura: "w-[26%]" },
  { titulo: "Serviço" },
  { titulo: "Vencimento", largura: "w-28" },
  { titulo: "Falta", largura: "w-40", direita: true },
  { titulo: "Ação", largura: "w-24", direita: true, oculto: true },
];
const COLUNAS_DE_RECEBIDOS: Coluna[] = [
  { titulo: "Cliente", largura: "w-[24%]" },
  { titulo: "Serviço" },
  { titulo: "Data", largura: "w-28" },
  { titulo: "Forma", largura: "w-40" },
  { titulo: "Valor", largura: "w-32", direita: true },
];

/**
 * The search and the one filter of the list. At the far right, the list's own action and `lado`, the
 * "A receber | A pagar" of the owner, which on a phone leads the card in a line of its own.
 */
export function BarraDaLista({ children, acao, lado }: { children: React.ReactNode; acao?: React.ReactNode; lado?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      {(acao || lado) && (
        <div className="ml-auto flex items-center gap-3 max-sm:contents">
          {acao && <div className="max-sm:ml-auto">{acao}</div>}
          {lado && <div className="max-sm:order-first max-sm:w-full">{lado}</div>}
        </div>
      )}
    </div>
  );
}

export default function AReceber({
  periodo,
  aConfirmar,
  comPrevistos,
  onPagar,
  listaAConfirmar,
  listaDePrevistos,
  lado,
}: {
  periodo: PeriodoDoFinanceiro;
  /** The count of "A confirmar"; null hides the filter. */
  aConfirmar: number | null;
  comPrevistos: boolean;
  onPagar: (cobrancaId: number, parcelaId: number) => void;
  listaAConfirmar: (busca: string) => React.ReactNode;
  listaDePrevistos: (busca: string) => React.ReactNode;
  lado?: React.ReactNode;
}) {
  const { hoje } = useFinanceiro();
  const { filtro: naUrl, q, setU } = useFinanceiroNaUrl(hoje);
  const filtro = (naUrl === "a_confirmar" && aConfirmar === null) || (naUrl === "previstos" && !comPrevistos) ? null : naUrl;
  const busca = useDebounce(q.trim(), 300);
  // A list of a period starts over with it: the rows of another one never stand under this one.
  const doPeriodo = `${periodo.de}:${periodo.ate}`;
  const contagem = !aConfirmar ? "" : aConfirmar >= 100 ? "99+" : String(aConfirmar);
  const opcoes: [FiltroDaLista | "aberto", string][] = [
    ["aberto", "Em aberto"],
    ["atrasadas", "Atrasadas"],
    ...(aConfirmar === null ? [] : [["a_confirmar", "A confirmar"] as [FiltroDaLista, string]]),
    ...(comPrevistos ? [["previstos", "Previstos"] as [FiltroDaLista, string]] : []),
    ["no_periodo", "Do período"],
    ["recebidos", "Recebidos"],
  ];

  return (
    <div className="flex flex-col gap-3">
      <BarraDaLista lado={lado}>
        <CampoBusca
          valor={q}
          aoMudar={(v) => void setU({ q: v || null })}
          placeholder="Buscar por nome ou referência"
          rotulo="Buscar"
          className="w-full sm:min-w-56 sm:max-w-72 sm:flex-1 max-md:h-11"
        />
        <Select value={filtro ?? "aberto"} onValueChange={(v) => void setU({ filtro: v === "aberto" ? null : (v as FiltroDaLista) })}>
          <SelectTrigger aria-label="Mostrar" className="min-w-40 max-md:h-11">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {opcoes.map(([valor, rotulo]) => (
              <SelectItem key={valor} value={valor} className="max-md:h-11">
                {rotulo}
                {valor === "a_confirmar" && contagem && <span className="ml-1.5 tabular-nums text-ink-3">{contagem}</span>}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {contagem && filtro !== "a_confirmar" && (
          <Button variant="brand-ghost" size="control" className="max-md:h-11" onClick={() => void setU({ filtro: "a_confirmar" })}>
            {contagem} a confirmar
          </Button>
        )}
      </BarraDaLista>
      {filtro === "a_confirmar" ? (
        listaAConfirmar(busca)
      ) : filtro === "previstos" ? (
        listaDePrevistos(busca)
      ) : filtro === "recebidos" ? (
        <Recebidos key={doPeriodo} periodo={periodo} busca={busca} />
      ) : (
        <EmAberto key={filtro === "no_periodo" ? doPeriodo : (filtro ?? "aberto")} filtro={filtro} periodo={periodo} busca={busca} onPagar={onPagar} />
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
  const { fonte, hoje, leitura } = useFinanceiro();
  const { setU, paginas } = useFinanceiroNaUrl(hoje);
  const q = useParcelas(fonte, filtro ?? "aberto", busca, paginas, filtro === "no_periodo" ? periodo : undefined);
  const { itens } = q;

  if (q.isError && !itens.length) {
    return <ErroDoBloco frase="Não deu para carregar as cobranças." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (itens.length === 0) {
    // A page past the end is on its way to the last one.
    return q.isPending || q.total > 0 ? (
      <Esqueleto forma="bloco" className="h-40" />
    ) : (
      <EstadoVazio icone={Wallet} texto={busca ? `Nada encontrado para "${busca}".` : filtro === "no_periodo" ? `Nada a receber ${noPeriodo(periodo, hoje)}.` : VAZIO[filtro ?? "aberto"]} />
    );
  }
  return (
    <>
      <Tabela rotulo="A receber" colunas={leitura ? COLUNAS_EM_ABERTO.slice(0, -1) : COLUNAS_EM_ABERTO} esmaecida={q.isPlaceholderData}>
        {itens.map((l) => (
          <LinhaDaParcela key={l.id} linha={l} onAbrir={() => void setU({ cobranca: l.cobrancaId })} onPagar={() => onPagar(l.cobrancaId, l.id)} />
        ))}
      </Tabela>
      <RodapeDaLista total={q.total} paginas={paginas} />
    </>
  );
}

/** Every valid receipt of the period on screen, newest first: what "Entrou" is made of. */
function Recebidos({ periodo, busca }: { periodo: PeriodoDoFinanceiro; busca: string }) {
  const { fonte, hoje } = useFinanceiro();
  const { setU, paginas } = useFinanceiroNaUrl(hoje);
  const q = useRecebidos(fonte, periodo, busca, paginas);
  if (q.isError && !q.itens.length) {
    return <ErroDoBloco frase="Não deu para carregar os recebimentos." aoTentar={() => void q.refetch()} tentando={q.isFetching} />;
  }
  if (q.isPending || (!q.itens.length && q.total > 0)) return <Esqueleto forma="bloco" className="h-40" />;
  if (!q.itens.length) {
    return (
      <EstadoVazio icone={Wallet} texto={busca ? `Nada encontrado para "${busca}".` : `Nenhum recebimento ${noPeriodo(periodo, hoje)}.`} />
    );
  }
  return (
    <>
      <Tabela rotulo="Recebidos" colunas={COLUNAS_DE_RECEBIDOS} esmaecida={q.isPlaceholderData}>
        {q.itens.map((r) => {
          const partes = rotuloDasPartes(r.ordens, r.ordemTotal, r.comExito);
          const legenda = [partes, r.referencia].filter(Boolean).join(" · ");
          return (
            <Linha key={r.id} data-financeiro="recebido">
              <Celula papel="nome">
                <NomeDaLinha nome={nomeNaTela(r.contatoNome, r.phone)} aoAbrir={() => void setU({ cobranca: r.cobrancaId })} />
              </Celula>
              <Celula papel="resto">
                <span className="block truncate text-apoio text-ink-2" title={r.descricao}>
                  {r.descricao}
                </span>
                {legenda && <span className="block truncate text-legenda text-ink-3">{legenda}</span>}
              </Celula>
              <Celula papel="resto" className="text-apoio tabular-nums">
                {diaBR(r.pagoEm)}
              </Celula>
              <Celula papel="resto" className="truncate text-apoio text-ink-2">
                {rotuloDaForma(r.forma, r.vezes, r.formaNome)}
              </Celula>
              <Celula papel="valor" className="text-corpo font-bold tabular-nums">
                {dinheiro(r.valor)}
              </Celula>
            </Linha>
          );
        })}
      </Tabela>
      <RodapeDaLista total={q.total} paginas={paginas} />
    </>
  );
}
