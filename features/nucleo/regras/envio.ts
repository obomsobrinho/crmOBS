// The sender rules (spec 10.3; D24, D25, D30; F2). The SQL claim (`nucleo_pegar_parte`) repeats the order.
import type { Parte } from "./tipos";

/** F2: a part in `enviando` for longer than this is abandoned: `desconhecida`, never resent. */
export const ENVIANDO_ABANDONADA_MS = 60_000;
/** D25: waits before the 3 retries of a refused send. */
const ESPERAS_DA_RECUSA = [10_000, 60_000, 300_000];
export const JANELA_DO_ECO_MS = 2 * 60_000;

/** `recusas` = refusals so far. null = gave up: tell the company. */
export function esperaAposRecusa(recusas: number): number | null {
  return ESPERAS_DA_RECUSA[recusas - 1] ?? null;
}

export function abandonada(parte: Pick<Parte, "estado" | "enviandoEm">, agoraMs: number): boolean {
  return parte.estado === "enviando" && parte.enviandoEm !== null && agoraMs - parte.enviandoEm > ENVIANDO_ABANDONADA_MS;
}

/** A `fromMe` message that is one of our own parts is not "a person answered". */
export function ehNossoEco(
  mensagem: { whatsappId: string | null; texto: string },
  partes: readonly Parte[],
  agoraMs: number,
): boolean {
  return partes.some((p) => {
    if (p.estado !== "enviando" && p.estado !== "aceita") return false;
    if (mensagem.whatsappId && p.whatsappId) return mensagem.whatsappId === p.whatsappId;
    if (p.enviandoEm === null || agoraMs - p.enviandoEm > JANELA_DO_ECO_MS) return false;
    return p.conteudo === mensagem.texto;
  });
}

/** The "digitando" delay of today (spec 4.2) and the pause between parts. */
export function atrasoDaParte(p: { indice: number; tipo: "texto" | "midia"; deOrientacao: boolean }): {
  antesMs: number;
  digitandoMs: number;
} {
  if (p.deOrientacao) return { antesMs: 0, digitandoMs: 0 };
  return { antesMs: p.indice > 0 ? 1000 : 0, digitandoMs: p.tipo === "midia" ? 1500 : 2500 };
}
