import { useCallback, useEffect, useRef } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ehNumeroDeAvisos } from "@/lib/avisos";
import { ouvirContato } from "@/lib/contato-bus";
import { foraDaLista } from "@/lib/inbox-lista";
import type { SessaoDoApp } from "@/lib/sessao";
import { foneDoEvento, useCanalTenant } from "@/lib/use-canal-ao-vivo";
import { chavesDeContatos } from "./chaves";
import type { Mudanca } from "./sincronizar";

/** A burst of events of the same contact becomes one read. */
const ATRASO_DO_CONTATO_MS = 400;

/** Reconnect or focus: everything of Contatos is stale (the page on screen is one read). */
function revalidarContatos(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: chavesDeContatos.listas() });
  void qc.invalidateQueries({ queryKey: chavesDeContatos.contagens() });
  void qc.invalidateQueries({ queryKey: chavesDeContatos.fichas() });
}

/**
 * A PONTE DE CONTATOS (lib/realtime/PonteDoRealtime.tsx). Um evento do canal do tenant, ou o que se
 * grava NESTA aba (`contato-bus`), muda só a linha daquele contato (`sincronizar.ts`). Voltar o foco
 * e reconectar releem a página na tela.
 */
export function usePonteDeContatos(sessao: SessaoDoApp): void {
  const qc = useQueryClient();
  const pendentes = useRef(new Map<string, Mudanca>());
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { clientId, avisos } = sessao;

  const anotar = useCallback(
    (m: Mudanca) => {
      // Nothing of Contatos was read in this tab: nothing to move (the list reads when it opens).
      if (!qc.getQueryCache().findAll({ queryKey: chavesDeContatos.contatos }).length) return;
      const chave = "id" in m.qual ? `id:${m.qual.id}` : m.qual.phone;
      const antes = pendentes.current.get(chave);
      pendentes.current.set(chave, { qual: m.qual, novo: m.novo || antes?.novo, apagado: m.apagado || antes?.apagado });
      if (relogio.current) clearTimeout(relogio.current);
      relogio.current = setTimeout(() => {
        const todas = [...pendentes.current.values()];
        pendentes.current.clear();
        // The source and the placement rules only load with the first event (B8).
        void Promise.all([import("./sincronizar"), import("./navegador")]).then(async ([s, n]) => {
          const fonte = n.fonteDeContatosDoNavegador(clientId);
          for (const uma of todas) {
            await s.sincronizarContato(qc, fonte, foraDaLista(avisos), uma).catch((e) => console.error("contatos ao vivo:", e));
          }
        });
      }, ATRASO_DO_CONTATO_MS);
    },
    [qc, clientId, avisos],
  );

  useCanalTenant({
    clientId,
    tabelas: ["conversations", "dados_cliente"],
    aoEvento: (ev) => {
      // A DELETE carries only the id: it can only drop a contact that is on screen.
      if (ev.tipo === "DELETE") {
        const id = Number(ev.antigo?.id);
        if (ev.tabela === "dados_cliente" && Number.isFinite(id)) anotar({ qual: { id }, apagado: true });
        return;
      }
      const phone = foneDoEvento(ev);
      if (!phone || ehNumeroDeAvisos(phone, avisos)) return;
      anotar({ qual: { phone }, novo: ev.tabela === "dados_cliente" && ev.tipo === "INSERT" });
    },
    revalidar: () => revalidarContatos(qc),
  });

  useEffect(
    () =>
      ouvirContato((d) => {
        void qc.invalidateQueries({ queryKey: chavesDeContatos.fichas() });
        const qual = d.id !== undefined ? { id: d.id } : d.phone ? { phone: d.phone } : null;
        if (qual) anotar({ qual, novo: d.novo, apagado: d.apagado });
      }),
    [qc, anotar],
  );
}
