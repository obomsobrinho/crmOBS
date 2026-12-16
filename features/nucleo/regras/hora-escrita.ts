// The written time of a customer message (spec 8.1, C06): relative dates count from when the person
// wrote, not from when the round runs. The mark goes only when the message is old or from another
// Sao Paulo day, so a fresh message reads exactly as it did before. The calendar arithmetic is code
// (agent-ai.md): the mark already says which day "hoje" and "amanhã" meant for the writer.
import { diaFalado, quandoFalado } from "../../../lib/agenda";
import { diaIsoSP, inicioDoDiaSP, somarDias } from "../../../lib/fuso";
import { MARCA_DA_HORA_ESCRITA_MS } from "./constantes";

const MEIO_DIA_MS = 12 * 60 * 60_000;

export function marcaDaHoraEscrita(escritaMs: number | null, agoraMs: number): string {
  if (escritaMs === null || !Number.isFinite(escritaMs)) return "";
  const antiga = agoraMs - escritaMs > MARCA_DA_HORA_ESCRITA_MS;
  const outroDia = diaIsoSP(escritaMs) !== diaIsoSP(agoraMs);
  if (!antiga && !outroDia) return "";
  if (!outroDia) return `[escrita ${quandoFalado(escritaMs, agoraMs)}] `;
  const dia = diaIsoSP(escritaMs);
  const falado = (d: string) => diaFalado(inicioDoDiaSP(d) + MEIO_DIA_MS, agoraMs);
  return `[escrita ${quandoFalado(escritaMs, agoraMs)}; para quem escreveu, "hoje" era ${falado(dia)} e "amanhã" era ${falado(somarDias(dia, 1))}] `;
}
