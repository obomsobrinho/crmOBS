"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ROTULO_DA_FORMA, ROTULO_DA_SITUACAO, type SituacaoDaCobranca } from "@/lib/billing";
import type { LinhaDoHistorico } from "@/lib/billing-respostas";
import type { FonteDaCobranca } from "@/lib/cobranca-fonte";
import { diaBR } from "@/lib/fuso";
import { reais } from "@/lib/format";
import { Celula, Linha, Tabela } from "@/components/tabela";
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
      {/* 14px + os 4px da linha = o respiro de 18px dos outros cartões. */}
      <div className="px-3.5">
        <Tabela
          corte="larga"
          rotulo="Histórico de pagamentos"
          colunas={[
            { titulo: "Vencimento", largura: "w-28" },
            { titulo: "Descrição" },
            { titulo: "Valor", largura: "w-28", direita: true },
            { titulo: "Forma", largura: "w-40" },
            { titulo: "Situação", largura: "w-28" },
            { titulo: "Ação", largura: "w-24", oculto: true },
          ]}
        >
          {itens.map((l) => {
            const link = l.pagar ? { href: l.pagar, texto: "Pagar" } : l.recibo ? { href: l.recibo, texto: "Ver recibo" } : null;
            return (
              <Linha key={l.id} corte="larga" data-slot="historico-linha" className="gap-y-1 hover:bg-transparent">
                <Celula papel="nome" corte="larga" className="text-corpo font-semibold tabular-nums @3xl:text-apoio @3xl:font-normal">
                  {diaBR(l.vencimento)}
                </Celula>
                <Celula papel="resto" corte="larga" className="text-apoio text-ink-2 [overflow-wrap:anywhere]">
                  {l.descricao ?? "Assinatura"}
                </Celula>
                <Celula papel="valor" corte="larga" className="whitespace-nowrap text-corpo font-bold tabular-nums">
                  {reais(l.valor)}
                </Celula>
                {/* Empilhada, a forma anda junto da situação; na tabela ela tem coluna. */}
                <Celula papel="resto" corte="larga" className="hidden text-apoio text-ink-2 @3xl:table-cell">
                  {forma(l)}
                </Celula>
                <Celula papel="resto" corte="larga">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Badge variant={TOM[l.situacao]}>{ROTULO_DA_SITUACAO[l.situacao]}</Badge>
                    <span className="text-legenda text-ink-2 @3xl:hidden">{forma(l)}</span>
                  </span>
                </Celula>
                <Celula papel="acao" corte="larga" className="whitespace-nowrap">
                  {link && (
                    <Button asChild variant="link" size="link" className="inline-flex min-h-11 items-center @3xl:min-h-0">
                      <a href={link.href} target="_blank" rel="noreferrer">
                        {link.texto}
                      </a>
                    </Button>
                  )}
                </Celula>
              </Linha>
            );
          })}
        </Tabela>
      </div>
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
