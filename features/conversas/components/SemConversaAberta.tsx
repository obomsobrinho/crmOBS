"use client";

import { useMemo } from "react";
import Link from "next/link";
import { haQuantoTempo, prettyPhone } from "@/lib/format";
import { useSessao } from "@/lib/sessao";
import type { ItemLista } from "@/lib/inbox-lista";
import type { QuemLe, RecorteDaLista } from "../api/chaves";
import { fonteDeConversasDoNavegador } from "../api/navegador";
import { useContagensDeConversas, useListaDeConversas } from "../hooks/useConversas";
import { useComRecorte, useConversasNaUrl } from "./na-url";

/** Quantas pessoas esperando cabem aqui sem virar uma segunda lista. */
const MOSTRADAS = 3;

/**
 * Nenhuma conversa aberta: diz quem espera e leva direto a ela (23/12/2026).
 *
 * Lê a MESMA chave do cache da lista ao lado, então não faz consulta a mais: quem espera
 * vem sempre no topo dela, em qualquer período.
 */
export default function SemConversaAberta() {
  const s = useSessao();
  const url = useConversasNaUrl();
  const fonte = useMemo(() => fonteDeConversasDoNavegador(s.clientId), [s.clientId]);
  const quem = useMemo<QuemLe>(() => ({ eu: s.userId ?? null, avisos: s.avisos }), [s.userId, s.avisos]);
  const recorte = useMemo<RecorteDaLista>(() => ({ janela: url.periodo, filtro: "all", busca: "" }), [url.periodo]);
  const { itens, semDados } = useListaDeConversas(fonte, quem, recorte);
  const { esperando } = useContagensDeConversas(fonte, quem, url.periodo);
  return <VazioDaConversa itens={itens} esperando={semDados ? null : esperando} />;
}

/** O desenho, sem dados: o preview `/design` usa este com a lista falsa. */
export function VazioDaConversa({ itens, esperando }: { itens: Pick<ItemLista, "phone" | "name" | "handoffAt" | "resumo">[]; esperando: number | null }) {
  const comRecorte = useComRecorte();
  const naFila = itens.filter((it) => it.handoffAt).slice(0, MOSTRADAS);
  return (
    <div data-inbox-vazio className="flex flex-1 flex-col items-center justify-center px-6 pb-[6vh] text-center">
      <h2 className="text-cartao">Selecione uma conversa</h2>
      {esperando !== null && (
        <p className="mt-0.5 text-apoio text-ink-2">
          {esperando === 0
            ? "Ninguém espera por você agora."
            : esperando === 1
              ? "Uma pessoa espera por você."
              : `${esperando} pessoas esperam por você.`}
        </p>
      )}
      {naFila.map((it) => (
        <Link
          key={it.phone}
          href={comRecorte(`/inbox/${encodeURIComponent(it.phone)}`)}
          data-slot="inbox-vazio-espera"
          className="mt-3 block w-full max-w-[440px] rounded-xl border border-warn-line bg-warn-surface px-4 py-3 text-left transition-[border-color] first-of-type:mt-[18px] hover:border-warn"
        >
          <span className="flex justify-between gap-3 text-legenda font-semibold text-warn-ink">
            <span className="truncate">{it.name || prettyPhone(it.phone)}</span>
            <span className="shrink-0" suppressHydrationWarning>
              {haQuantoTempo(it.handoffAt!)}
            </span>
          </span>
          {it.resumo && <span className="mt-0.5 block text-corpo font-bold text-ink">{it.resumo}</span>}
        </Link>
      ))}
    </div>
  );
}
