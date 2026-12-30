import { ehNumeroDeAvisos } from "@/lib/avisos";
import { foneDoEvento, type EventoBanco } from "@/lib/use-canal-ao-vivo";
import type { Mudanca } from "./sincronizar";

// What the bridge does before any read, outside React: which event is a contact change and how a
// burst becomes one batch. Light on purpose: it is in the JS of every route.

/** A burst of events becomes one batch. */
export const ATRASO_DO_CONTATO_MS = 400;

export function mudancaDoEvento(ev: EventoBanco, avisos: Parameters<typeof ehNumeroDeAvisos>[1]): Mudanca | null {
  // A DELETE carries only the id: it can only drop a contact that is on screen.
  if (ev.tipo === "DELETE") {
    const id = Number(ev.antigo?.id);
    return ev.tabela === "dados_cliente" && Number.isFinite(id) ? { qual: { id }, apagado: true } : null;
  }
  const phone = foneDoEvento(ev);
  if (!phone || ehNumeroDeAvisos(phone, avisos)) return null;
  return { qual: { phone }, novo: ev.tabela === "dados_cliente" && ev.tipo === "INSERT" };
}

/**
 * Groups changes by contact. The first one starts the timer and later ones never restart it (steady
 * traffic still flushes). Batches run one after another, so an older answer never lands last.
 */
export function criarFila(aplicar: (lote: Mudanca[]) => Promise<void>): (m: Mudanca) => void {
  const pendentes = new Map<string, Mudanca>();
  let relogio: ReturnType<typeof setTimeout> | null = null;
  let corrente = Promise.resolve();
  return (m) => {
    const chave = "id" in m.qual ? `id:${m.qual.id}` : m.qual.phone;
    const antes = pendentes.get(chave);
    pendentes.set(chave, { qual: m.qual, novo: m.novo || antes?.novo, apagado: m.apagado || antes?.apagado });
    relogio ??= setTimeout(() => {
      relogio = null;
      const lote = [...pendentes.values()];
      pendentes.clear();
      corrente = corrente.then(() => aplicar(lote)).catch((e) => console.error("contatos ao vivo:", e));
    }, ATRASO_DO_CONTATO_MS);
  };
}
