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
/** O dinheiro que voltou: a cobrança estornada deixa de contar como paga. */
const EVENTO_ESTORNO = "PAYMENT_REFUNDED";

/**
 * Teto da leitura: as últimas cobranças pagas (dois eventos cada, CONFIRMED e RECEIVED, e o estorno quando houve),
 * do mais novo para o mais velho. Só a mais recente decide; o resto é folga para uma
 * troca de assinatura recente, cujos eventos antigos são descartados abaixo.
 */
const TETO = 12;

/**
 * O próximo vencimento da assinatura ATUAL do tenant: `dia` em `AAAA-MM-DD` e a forma do
 * último pagamento. `null` sem assinatura, sem pagamento confirmado dela ou em falha de
 * leitura: sem aviso, que é o comportamento de antes (um aviso que some não derruba
 * ninguém). Só para a conta `ativo` (quem chama decide). As duas leituras vão juntas, e a
 * assinatura não vem de `getMyClient` de propósito: ele roda em toda navegação, e esta
 * leitura fica no `Suspense` da faixa, sem segurar a tela.
 */
export async function proximoVencimentoDoTenant(
  clientId: string,
): Promise<{ dia: string; forma: FormaDePagamento | null } | null> {
  const svc = createServiceClient();
  const [conta, eventos] = await Promise.all([
    svc.from("clients").select("billing_subscription_id").eq("id", clientId).maybeSingle(),
    svc
      .from("billing_events")
      .select(
        "evento:event, cobranca:payload->payment->>id, assinatura:payload->payment->>subscription, status:payload->payment->>status, dueDate:payload->payment->>dueDate, forma:payload->payment->>billingType",
      )
      .eq("client_id", clientId)
      .in("event", [...EVENTOS_PAGOS, EVENTO_ESTORNO])
      .order("created_at", { ascending: false })
      .limit(TETO),
  ]);
  const erro = conta.error ?? eventos.error;
  if (erro) {
    console.error("falha ao ler o próximo vencimento:", erro.message);
    return null;
  }
  const assinatura = conta.data?.billing_subscription_id ?? null;
  if (!assinatura) return null;
  const linhas = (eventos.data ?? []).filter((l) => l.assinatura === assinatura);
  const estornadas = new Set(linhas.filter((l) => l.evento === EVENTO_ESTORNO).map((l) => l.cobranca));
  const pagos = linhas.flatMap((l) =>
    l.evento !== EVENTO_ESTORNO && !estornadas.has(l.cobranca) && typeof l.status === "string" && typeof l.dueDate === "string"
      ? [{ status: l.status, dueDate: l.dueDate, forma: l.forma }]
      : [],
  );
  const dia = fimDoPeriodoPago(pagos);
  if (!dia) return null;
  // A forma do pagamento mais recente: troca de Pix para cartão vale da próxima em diante.
  return { dia, forma: formaDePagamento(pagos[0]?.forma) };
}
