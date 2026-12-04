import "server-only";
import { createServiceClient } from "@/lib/supabase/service";
import { fimDoPeriodoPago, formaDePagamento, type FormaDePagamento } from "@/lib/billing";

// O PRÓXIMO VENCIMENTO DA ASSINATURA, lido do NOSSO histórico (04/12/2026, aviso de
// 3 dias antes da fatura). Nunca chama o Asaas: a faixa roda no layout do app, e uma
// ida ao gateway por página faria a tela esperar API de terceiro e gastaria a cota
// dele. Os pagamentos confirmados já chegam pelo webhook e ficam em `billing_events`
// com o vencimento (`payload.payment.dueDate`) e a forma (`billingType`); o próximo
// vencimento de uma assinatura mensal em dia é o fim do período pago, a MESMA regra
// do cancelamento (`fimDoPeriodoPago`). Por quê, no ADR
// `docs/adr/2026-12-04-grace-7-days-and-pre-due-warning.md`.

/** Os eventos de dinheiro que entrou: só eles mexem no período pago. */
const EVENTOS_PAGOS = ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"];

/**
 * Teto da leitura: um ano e pouco de mensalidades (dois eventos por mês, CONFIRMED e
 * RECEIVED). O mais recente é o que vale, e a leitura vem do mais novo para o mais velho.
 */
const TETO = 30;

export interface ProximoVencimento {
  /** `AAAA-MM-DD`, ou `null` sem nenhum pagamento confirmado desta assinatura. */
  dia: string | null;
  forma: FormaDePagamento | null;
}

/**
 * O próximo vencimento da assinatura ATUAL do tenant (sem assinatura, `null`). Falha de
 * leitura devolve `null`: sem aviso, que é o comportamento de antes (um aviso que some não
 * derruba ninguém). Duas leituras pequenas, e só para a conta `ativo` (quem chama decide).
 * A assinatura não vem de `getMyClient` de propósito: ele roda em toda navegação, e esta
 * leitura fica no `Suspense` da faixa, sem segurar a tela.
 */
export async function proximoVencimentoDoTenant(clientId: string): Promise<ProximoVencimento | null> {
  const svc = createServiceClient();
  const { data: conta, error: erroDaConta } = await svc
    .from("clients")
    .select("billing_subscription_id")
    .eq("id", clientId)
    .maybeSingle();
  if (erroDaConta) {
    console.error("falha ao ler a assinatura para o vencimento:", erroDaConta.message);
    return null;
  }
  const assinatura = conta?.billing_subscription_id ?? null;
  if (!assinatura) return null;
  const { data, error } = await svc
    .from("billing_events")
    .select("status:payload->payment->>status, dueDate:payload->payment->>dueDate, forma:payload->payment->>billingType")
    .eq("client_id", clientId)
    .eq("payload->payment->>subscription", assinatura)
    .in("event", EVENTOS_PAGOS)
    .order("created_at", { ascending: false })
    .limit(TETO);
  if (error) {
    console.error("falha ao ler o próximo vencimento:", error.message);
    return null;
  }
  const pagos = (data ?? []).flatMap((l) =>
    typeof l.status === "string" && typeof l.dueDate === "string"
      ? [{ status: l.status, dueDate: l.dueDate, forma: l.forma }]
      : [],
  );
  const dia = fimDoPeriodoPago(pagos);
  // A forma do pagamento mais recente: troca de Pix para cartão vale da próxima em diante.
  return { dia, forma: formaDePagamento(pagos[0]?.forma) };
}
