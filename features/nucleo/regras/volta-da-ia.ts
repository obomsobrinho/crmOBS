// D5 (plan T2-42a, T12): after a person replied, the AI returns if the contact waits 10 minutes. Only for
// the pause born of a reply; the button pause never returns.
import { VOLTA_DA_IA_MS } from "./constantes";

/** When the AI returns, or null (no timer). */
export function voltaDaIaEm(a: {
  origem: "respondeu" | "botao" | null;
  ultimaDoClienteEm: number | null;
  ultimaDoTimeEm: number | null;
}): number | null {
  if (a.origem !== "respondeu" || a.ultimaDoClienteEm === null) return null;
  if (a.ultimaDoTimeEm !== null && a.ultimaDoTimeEm >= a.ultimaDoClienteEm) return null;
  return a.ultimaDoClienteEm + VOLTA_DA_IA_MS;
}
