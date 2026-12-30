import { useCallback, useEffect, useMemo } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ouvirContato } from "@/lib/contato-bus";
import { foraDaLista } from "@/lib/inbox-lista";
import type { SessaoDoApp } from "@/lib/sessao";
import { useCanalTenant } from "@/lib/use-canal-ao-vivo";
import { chavesDeContatos } from "./chaves";
import { criarFila, mudancaDoEvento } from "./fila";
import type { Mudanca } from "./sincronizar";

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
  const { clientId, avisos } = sessao;

  const fila = useMemo(
    () =>
      criarFila(async (lote) => {
        // The source and the placement rules only load with the first event (B8).
        const [s, n] = await Promise.all([import("./sincronizar"), import("./navegador")]);
        const fonte = n.fonteDeContatosDoNavegador(clientId);
        await s.sincronizarLote(qc, fonte, foraDaLista(avisos), lote, document.visibilityState === "hidden");
      }),
    [qc, clientId, avisos],
  );
  const anotar = useCallback(
    (m: Mudanca) => {
      // Nothing of Contatos was read in this tab: nothing to move (the list reads when it opens).
      if (qc.getQueryCache().findAll({ queryKey: chavesDeContatos.contatos }).length) fila(m);
    },
    [qc, fila],
  );

  useCanalTenant({
    clientId,
    tabelas: ["conversations", "dados_cliente"],
    aoEvento: (ev) => {
      const m = mudancaDoEvento(ev, avisos);
      if (m) anotar(m);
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
