"use client";

import { memo, useState } from "react";
import { RotateCw, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { custoCurto, notaDoCambio, type Cambio } from "@/lib/cambio";
import {
  duracaoCurta,
  estadoDaConsolidacao,
  estadoDoEnvio,
  resultadoDaExecucao,
  rotuloDoModo,
  rotuloDoPasso,
  textoDoMotivoDaExecucao,
  textoDosTokens,
  type Execucao,
} from "@/lib/admin-execucoes";
import { prettyPhone } from "@/lib/format";
import { diaMesHoraSP } from "@/lib/fuso";
import { useFimDaLista } from "@/lib/use-fim-da-lista";
import type { FonteDoCliente } from "@/features/central/api/fonte";
import { useConsolidacoesDaCentral, useExecucoesDaCentral } from "@/features/central/hooks/useCentral";
import { useConversaNaUrl } from "./na-url";

// ABA "EXECUÇÕES" (docs/plano-core-agente-v6.md, 15.3; fase 1): o que o núcleo fez, execução por
// execução, da mais nova para a mais antiga, 10 por vez. Tocar no número filtra a lista pela conversa
// (uma linha do tempo por conversa). Só leitura: não há botão de modo (seção 18). Os rótulos e as
// frases são de `lib/admin-execucoes.ts`. Sem realtime: "Atualizar" e a volta do foco releem.

function Detalhes({ e }: { e: Execucao }) {
  return (
    <div data-slot="execucao-detalhes" className="mt-2 flex flex-col gap-3 pl-3">
      <div>
        <h3 className="text-legenda font-semibold text-ink-2">Passos</h3>
        {e.passos.length === 0 ? (
          <p className="mt-1 text-apoio text-ink-3">Nenhum passo registrado.</p>
        ) : (
          <ol className="mt-1 flex flex-col gap-1.5">
            {e.passos.map((p) => (
              <li key={p.ordem} data-slot="execucao-passo" data-tipo={p.tipo} className="text-apoio text-ink-2">
                <span className="font-semibold text-ink">{rotuloDoPasso(p.tipo)}</span>
                {p.ms !== null && <span className="tabular-nums text-ink-3"> · {duracaoCurta(p.ms)}</span>}
                {p.linhas.map((linha, i) => (
                  <p key={i} className="break-words">
                    {linha}
                  </p>
                ))}
                {p.erro && <p className="break-words text-danger-ink">{p.erro}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>

      <div>
        <h3 className="text-legenda font-semibold text-ink-2">Envios</h3>
        {e.envios.length === 0 ? (
          <p className="mt-1 text-apoio text-ink-3">Nada foi para a fila de envio.</p>
        ) : (
          <ul className="mt-1 flex flex-col gap-1.5">
            {e.envios.map((s) => {
              const estado = estadoDoEnvio(s.estado);
              return (
                <li key={s.id} data-slot="execucao-envio" data-estado={s.estado} className="text-apoio text-ink-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Badge variant={`estado-${estado.tom}`}>{estado.rotulo}</Badge>
                    <span className="text-legenda text-ink-3">
                      {s.destino === "aviso" ? "Aviso à empresa" : "Ao contato"} · parte {s.parte + 1}
                      {s.tipo === "midia" ? " · mídia" : ""}
                      {s.em ? ` · ${diaMesHoraSP(s.em)}` : ""}
                      {s.recusas > 0 ? ` · ${s.recusas} ${s.recusas === 1 ? "recusa" : "recusas"}` : ""}
                    </span>
                  </div>
                  {s.conteudo && <p className="mt-0.5 whitespace-pre-wrap break-words">{s.conteudo}</p>}
                  {s.erro && <p className="break-words text-danger-ink">{s.erro}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {e.atual.length > 0 && (
        <div data-slot="execucao-atual">
          <h3 className="text-legenda font-semibold text-ink-2">O motor atual respondeu</h3>
          {e.atual.map((t, i) => (
            <p key={i} className="mt-1 whitespace-pre-wrap break-words text-apoio text-ink-2">
              {t}
            </p>
          ))}
        </div>
      )}

      {e.copia !== null && (
        <div data-slot="execucao-copia">
          <h3 className="text-legenda font-semibold text-ink-2">O que o modelo leu</h3>
          <p className="mt-1 whitespace-pre-wrap break-words text-apoio text-ink-2">{e.copia}</p>
        </div>
      )}
    </div>
  );
}

function Linha({ e, cambio, aoFiltrar }: { e: Execucao; cambio: Cambio | null; aoFiltrar: (() => void) | null }) {
  const [aberta, setAberta] = useState(false);
  const resultado = resultadoDaExecucao(e.resultado);
  const custo = custoCurto(e.custoUsd, cambio);
  const total = e.fim ? Date.parse(e.fim) - Date.parse(e.inicio) : null;
  return (
    <li
      data-slot="execucao"
      data-execucao={e.id}
      data-resultado={e.resultado ?? ""}
      className="border-b border-line-soft py-3 last:border-b-0"
    >
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span data-slot="execucao-quando" className="text-apoio font-semibold tabular-nums text-ink">
            {diaMesHoraSP(e.inicio)}
          </span>
          {aoFiltrar ? (
            <Button variant="link" size="link" className="max-md:min-h-11" data-slot="execucao-conversa" title="Ver só esta conversa" onClick={aoFiltrar}>
              {prettyPhone(e.phone)}
            </Button>
          ) : (
            <span data-slot="execucao-conversa" className="text-apoio text-ink-2">
              {prettyPhone(e.phone)}
            </span>
          )}
          <Badge variant="motivo" data-slot="execucao-modo">
            {rotuloDoModo(e.modo)}
          </Badge>
          <Badge variant={`estado-${resultado.tom}`} data-slot="execucao-resultado">
            {resultado.rotulo}
          </Badge>
        </div>
        {e.motivo && (
          <p data-slot="execucao-motivo" className="mt-1 break-words text-apoio text-ink-2">
            Motivo: {textoDoMotivoDaExecucao(e.motivo)}
          </p>
        )}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
          <p data-slot="execucao-medida" className="min-w-0 text-legenda text-ink-3">
            {custo ?? "sem custo medido"} · {textoDosTokens(e.tokens)}
            {total !== null ? ` · ${duracaoCurta(total)} no total` : ""} · {e.motor}
          </p>
          <Button
            variant="link"
            size="link"
            className="max-md:min-h-11"
            aria-expanded={aberta}
            data-slot="execucao-abrir"
            onClick={() => setAberta((a) => !a)}
          >
            {aberta ? "Ocultar detalhes" : "Ver passos e envios"}
          </Button>
        </div>
        {aberta && <Detalhes e={e} />}
    </li>
  );
}

/** Phase 3 (T3-25): o registro do job de consolidação desta conversa. */
function Consolidacoes({ id, conversa, fonte, cambio }: { id: string; conversa: string; fonte: FonteDoCliente; cambio: Cambio | null }) {
  const lista = useConsolidacoesDaCentral(id, conversa, fonte.consolidacoes);
  if (lista.isPending) return <p className="text-legenda text-ink-3">Carregando as consolidações…</p>;
  if (lista.isError || lista.itens.length === 0) return null;
  return (
    <div data-slot="consolidacoes-lista">
      <h3 className="text-legenda font-semibold text-ink-2">Consolidações desta conversa</h3>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {lista.itens.map((c) => {
          const estado = estadoDaConsolidacao(c.estado);
          const custo = custoCurto(c.custoUsd, cambio);
          return (
            <li key={c.id} data-slot="consolidacao" data-estado={c.estado} className="text-apoio text-ink-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Badge variant={`estado-${estado.tom}`}>{estado.rotulo}</Badge>
                <span className="tabular-nums text-ink-3">{diaMesHoraSP(c.criadoEm)}</span>
                <span className="text-legenda text-ink-3">
                  {custo ?? "sem custo medido"} · {textoDosTokens(c.tokens)}
                  {c.ms !== null ? ` · ${duracaoCurta(c.ms)}` : ""}
                  {c.tentativas > 1 ? ` · ${c.tentativas} tentativas` : ""}
                </span>
              </div>
              {c.erro && <p className="mt-0.5 break-words text-danger-ink">{c.erro}</p>}
            </li>
          );
        })}
      </ul>
      {lista.hasNextPage && (
        <Button variant="link" size="link" onClick={() => void lista.fetchNextPage()} carregando={lista.isFetchingNextPage}>
          Mostrar mais
        </Button>
      )}
    </div>
  );
}

function AbaExecucoes({ id, fonte, cambio }: { id: string; fonte: FonteDoCliente; cambio: Cambio | null }) {
  const [conversa, setConversa] = useConversaNaUrl();
  const lista = useExecucoesDaCentral(id, conversa, fonte.execucoes);
  const { itens, hasNextPage, isFetchingNextPage } = lista;
  // Falha de uma página seguinte não se repete sozinha: fica o "Tentar de novo".
  const fimRef = useFimDaLista(hasNextPage && !lista.isFetchNextPageError, isFetchingNextPage, () =>
    void lista.fetchNextPage()
  );
  // Enquanto o filtro novo não chega, a lista anterior fica na tela; o rótulo espera a resposta dele.
  const telefone = conversa && !lista.isPlaceholderData ? itens[0]?.phone : null;

  return (
    <div data-slot="central-aba-execucoes" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-legenda text-ink-3">O que o núcleo novo fez em cada conversa, da mais nova para a mais antiga.</p>
        <Button
          variant="outline"
          size="control"
          onClick={() => void lista.refetch()}
          carregando={lista.isRefetching && !isFetchingNextPage}
        >
          <RotateCw size={14} aria-hidden />
          Atualizar
        </Button>
      </div>

      {conversa && (
        <div data-slot="execucoes-filtro" className="flex flex-wrap items-center gap-2 text-apoio text-ink-2">
          <span>{telefone ? `Só a conversa ${prettyPhone(telefone)}` : "Só uma conversa"}</span>
          <Button variant="outline" size="control" onClick={() => void setConversa(null)}>
            <X size={14} aria-hidden />
            Ver todas
          </Button>
        </div>
      )}
      {conversa && <Consolidacoes id={id} conversa={conversa} fonte={fonte} cambio={cambio} />}

      {lista.isError && itens.length === 0 ? (
        <ErroDoBloco frase={lista.error.message} aoTentar={() => void lista.refetch()} tentando={lista.isFetching} />
      ) : lista.isPending ? (
        <p data-slot="execucoes-carregando" className="px-1 text-legenda text-ink-3">
          Carregando as execuções…
        </p>
      ) : itens.length === 0 ? (
        <EstadoVazio
          tamanho="compacto"
          data-slot="execucoes-vazio"
          texto={conversa ? "Nenhuma execução desta conversa." : "Nenhuma execução registrada para este cliente."}
        />
      ) : (
        <>
          {/* One card, a hairline between runs. */}
          <Card variant="secao" className="px-4 py-1">
            <ul data-slot="execucoes-lista">
              {itens.map((e) => (
                <Linha key={e.id} e={e} cambio={cambio} aoFiltrar={conversa ? null : () => void setConversa(e.id)} />
              ))}
            </ul>
            {hasNextPage && <div ref={fimRef} aria-hidden className="h-px" />}
          </Card>
          {isFetchingNextPage && <p className="text-legenda text-ink-3">Carregando mais…</p>}
          {lista.isFetchNextPageError && (
            <ErroDoBloco frase={lista.error?.message ?? ""} aoTentar={() => void lista.fetchNextPage()} />
          )}
          <p className="text-legenda text-ink-3">{notaDoCambio(cambio)}</p>
        </>
      )}
    </div>
  );
}

export default memo(AbaExecucoes);
