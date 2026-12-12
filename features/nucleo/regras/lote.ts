// The batch of one round, joined like n8n's "Combina mensagens" (`semLoteAtual`, lib/mensagem.ts, relies
// on the format). No dedupe by text: only the same WhatsApp id is a repeat (F16), and the queue drops it.
export function juntarLote(textos: readonly string[]): string {
  return textos.filter((t) => t.trim() !== "").join(" \n ");
}
