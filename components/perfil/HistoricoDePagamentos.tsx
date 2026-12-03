"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ROTULO_DA_FORMA, ROTULO_DA_SITUACAO, type SituacaoDaCobranca } from "@/lib/billing";
import type { LinhaDoHistorico } from "@/lib/billing-respostas";
import type { FonteDaCobranca } from "@/lib/cobranca-fonte";
import { diaBR } from "@/lib/fuso";
import { reais } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";

// Histórico de pagamentos do Perfil: 10 por vez, do mais recente para o mais antigo,
// lido do Asaas sob demanda (`GET /api/billing/pagamentos`). A próxima página entra
// quando o fim da lista aparece (rolagem infinita), com o botão como saída de teclado.
// Situação sempre em texto, nunca só pela cor.

const TOM: Record<SituacaoDaCobranca, "estado-bom" | "estado-aviso" | "estado-perigo" | "estado-neutro"> = {
  paga: "estado-bom",
  em_aberto: "estado-aviso",
  vencida: "estado-perigo",
  estornada: "estado-neutro",
  outra: "estado-neutro",
};

function forma(l: LinhaDoHistorico): string {
  if (!l.forma) return "Não informada";
  if (l.forma === "CREDIT_CARD" && l.finalDoCartao) return `Cartão final ${l.finalDoCartao}`;
  return ROTULO_DA_FORMA[l.forma];
}

export default function HistoricoDePagamentos({ fonte }: { fonte: FonteDaCobranca }) {
  const [itens, setItens] = useState<LinhaDoHistorico[]>([]);
  const [pagina, setPagina] = useState(0);
  const [temMais, setTemMais] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const fim = useRef<HTMLDivElement>(null);

  // Só muda estado na resposta: quem chama marca o "carregando" antes (`pedir`).
  const buscar = useCallback(
    (p: number) => {
      fonte
        .pagamentos(p)
        .then((r) => {
          setItens((cur) => (p === 0 ? r.itens : [...cur, ...r.itens.filter((n) => !cur.some((c) => c.id === n.id))]));
          setTemMais(r.temMais);
          setPagina(p);
        })
        .catch((e: unknown) => setErro(e instanceof Error ? e.message : "não foi possível ler os pagamentos."))
        .finally(() => setCarregando(false));
    },
    [fonte],
  );

  const ler = useCallback(
    (p: number) => {
      setCarregando(true);
      setErro(null);
      buscar(p);
    },
    [buscar],
  );

  useEffect(() => {
    buscar(0);
  }, [buscar]);

  useEffect(() => {
    const el = fim.current;
    if (!el || !temMais || carregando) return;
    const obs = new IntersectionObserver((e) => {
      if (e[0]?.isIntersecting) ler(pagina + 1);
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [temMais, carregando, pagina, ler]);

  if (erro && itens.length === 0) {
    return <ErroDoBloco frase={erro} aoTentar={() => ler(0)} tentando={carregando} />;
  }
  if (!carregando && itens.length === 0) {
    return (
      <p data-slot="historico-vazio" className="p-6 text-center text-apoio text-ink-2">
        Nenhum pagamento ainda. A primeira fatura aparece aqui quando você assinar.
      </p>
    );
  }

  return (
    <div data-slot="historico-pagamentos">
      <table className="w-full text-left text-apoio">
        <thead className="text-legenda text-ink-2 max-md:sr-only">
          <tr>
            <th className="px-4 py-2 font-medium">Vencimento</th>
            <th className="px-4 py-2 font-medium">Descrição</th>
            <th className="px-4 py-2 font-medium">Valor</th>
            <th className="px-4 py-2 font-medium">Forma</th>
            <th className="px-4 py-2 font-medium">Situação</th>
            <th className="px-4 py-2">
              <span className="sr-only">Ação</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {itens.map((l) => (
            <tr key={l.id} data-slot="historico-linha" className="border-t border-line max-md:grid max-md:grid-cols-2 max-md:gap-1 max-md:py-2">
              <td className="px-4 py-2.5 tabular-nums">{diaBR(l.vencimento)}</td>
              <td className="px-4 py-2.5 text-ink-2">{l.descricao ?? "Assinatura"}</td>
              <td className="px-4 py-2.5 font-semibold tabular-nums">{reais(l.valor)}</td>
              <td className="px-4 py-2.5 text-ink-2">{forma(l)}</td>
              <td className="px-4 py-2.5">
                <Badge variant={TOM[l.situacao]}>{ROTULO_DA_SITUACAO[l.situacao]}</Badge>
              </td>
              <td className="px-4 py-2.5 text-right">
                {l.pagar ? (
                  <Button asChild variant="link" size="link">
                    <a href={l.pagar} target="_blank" rel="noreferrer">
                      Pagar
                    </a>
                  </Button>
                ) : l.recibo ? (
                  <Button asChild variant="link" size="link">
                    <a href={l.recibo} target="_blank" rel="noreferrer">
                      Ver recibo
                    </a>
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div ref={fim} className="flex flex-col items-center gap-2 border-t border-line p-3">
        {erro && <p className="text-legenda text-danger-ink">{erro}</p>}
        {temMais ? (
          <Button variant="ghost" size="control" carregando={carregando} onClick={() => ler(pagina + 1)}>
            {carregando ? "Carregando…" : "Mostrar mais"}
          </Button>
        ) : (
          <p className="text-legenda text-ink-2">Mostrando os mais recentes, 10 por vez.</p>
        )}
      </div>
    </div>
  );
}
