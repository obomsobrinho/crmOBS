// Alerts to the product owner (spec 15.2), checked by the 5 minute cron call.
import { alertasDoNucleo, type MedidaDosAlertas } from "../regras/alertas";
import type { Portas } from "./portas";

export async function avisarODono(p: Portas): Promise<number> {
  const medida = (await p.rpc("nucleo_medir_alertas", {})) as MedidaDosAlertas;
  let enviados = 0;
  for (const alerta of alertasDoNucleo(medida)) {
    // Claimed before sending: two calls at the same time send one notice.
    if (!(await p.rpc("nucleo_reivindicar_alerta", { p_tipo: alerta.tipo }))) continue;
    if (await p.avisarDono(alerta.texto).catch(() => false)) enviados++;
    else await p.rpc("nucleo_liberar_alerta", { p_tipo: alerta.tipo });
  }
  return enviados;
}
