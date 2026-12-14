// D6: when the team is back, over the company's business hours. No hours = nothing is said, never invented.
import { expedienteDoDia, quandoFalado } from "../../../lib/agenda";
import type { BusinessHours } from "../../../lib/agent-prompt";
import { diaIsoSP, somarDias } from "../../../lib/fuso";
import { FRASE_DA_VOLTA } from "./textos";

export function abertoAgora(hours: BusinessHours, agora: number): boolean {
  const hoje = diaIsoSP(agora);
  // Yesterday too: hours that cross midnight.
  return [somarDias(hoje, -1), hoje].some((dia) => {
    const e = expedienteDoDia(dia, hours);
    return !!e && agora >= e.inicio && agora < e.fim;
  });
}

export function proximaAbertura(hours: BusinessHours, agora: number): number | null {
  for (let i = 0; i <= 7; i++) {
    const e = expedienteDoDia(somarDias(diaIsoSP(agora), i), hours);
    if (e && e.inicio > agora) return e.inicio;
  }
  return null;
}

/** "amanhã, segunda, às 9h"; null inside business hours or with no hours. */
export function quandoOTimeVolta(hours: BusinessHours | null, agora: number): string | null {
  if (!hours || abertoAgora(hours, agora)) return null;
  const abre = proximaAbertura(hours, agora);
  return abre === null ? null : quandoFalado(abre, agora);
}

export function fraseDaVolta(hours: BusinessHours | null, agora: number, modelo: string | null = FRASE_DA_VOLTA): string | null {
  const quando = quandoOTimeVolta(hours, agora);
  return quando && modelo ? modelo.replace("{quando}", quando) : null;
}
