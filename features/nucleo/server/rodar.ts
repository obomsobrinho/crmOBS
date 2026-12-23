// One call of the core: workers and senders side by side, then the sends with no known result.
import { avisarODono } from "./alertas";
import { ORCAMENTO_DA_CHAMADA_MS } from "../regras/falhas";
import { enviarPendentes, resolverDesconhecidas } from "./enviar";
import type { Portas } from "./portas";
import { reconciliar } from "./reconciliar";
import { rodarConversas, type OpcoesDaRodada } from "./worker";

export async function rodarNucleo(p: Portas, o: OpcoesDaRodada & { reconciliar?: boolean } = {}) {
  const inicio = p.agora();
  if (o.reconciliar) {
    // Measured before this call empties the queue; a failed alert never stops the attendance.
    await avisarODono(p).catch((e) => console.error("nucleo: alertas:", e instanceof Error ? e.message : e));
    // The instance being down never stops the queue.
    await reconciliar(p).catch((e) => console.error("nucleo: reconciliação:", e instanceof Error ? e.message : e));
  }
  const orcamentoMs = (o.orcamentoMs ?? ORCAMENTO_DA_CHAMADA_MS) - (p.agora() - inicio);
  let acabou = false;
  const [conversas, partes] = await Promise.all([
    rodarConversas(p, { orcamentoMs, esperar: o.esperar }).finally(() => {
      acabou = true;
    }),
    enviarPendentes(p, { orcamentoMs, maisPorVir: () => !acabou }),
  ]);
  await resolverDesconhecidas(p);
  return { conversas, partes };
}
