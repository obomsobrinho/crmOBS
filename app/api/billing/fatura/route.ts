import { NextResponse } from "next/server";
import { erroDaRota, sessaoDaRota } from "@/lib/rota";
import { createServiceClient } from "@/lib/supabase/service";
import { cobrancaEstaEmAberto } from "@/lib/billing";
import { AsaasError, erroDeCredencialDoAsaas, openPayment } from "@/lib/asaas";

// A fatura em aberto da assinatura (B2 do relatório de 02/12/2026): a conta em
// atraso não tinha como pagar pelo app, e o único botão que levava ao Asaas era a
// troca de plano (um PUT na assinatura). Esta rota SÓ LÊ: devolve a `invoiceUrl`
// da cobrança que a pessoa tem que pagar (`openPayment`: a em atraso mais antiga,
// senão a a vencer de menor vencimento) e não escreve nada, nem aqui nem no gateway.
//
// Só o dono (é ele quem paga). Sem `ativa`: é justamente a conta bloqueada que
// precisa chegar aqui. A assinatura vem do banco por service_role, escopada ao
// próprio tenant (a coluna não está no select do getMyClient).

export async function GET() {
  const r = await sessaoDaRota({ dono: "só o dono pode pagar a assinatura" });
  if ("erro" in r) return r.erro;
  const { mine } = r;

  const svc = createServiceClient();
  const { data: atual, error: readErr } = await svc
    .from("clients")
    .select("billing_subscription_id")
    .eq("id", mine.id)
    .maybeSingle();
  if (readErr) return erroDaRota(500, "falha ao ler a conta");
  const subscriptionId = atual?.billing_subscription_id ?? null;
  if (!subscriptionId) return erroDaRota(409, "não há assinatura com fatura a pagar");

  try {
    const pagamento = await openPayment(subscriptionId);
    if (!pagamento || !cobrancaEstaEmAberto(pagamento) || !pagamento.invoiceUrl) {
      return erroDaRota(404, "não encontramos fatura em aberto. Se você acabou de pagar, o acesso volta em instantes.");
    }
    // Valor e vencimento vão junto: o modal de cobrança mostra a fatura antes de mandar pagar.
    return NextResponse.json({ invoiceUrl: pagamento.invoiceUrl, valor: pagamento.value, vencimento: pagamento.dueDate });
  } catch (e) {
    if (e instanceof AsaasError) {
      const credencial = erroDeCredencialDoAsaas(e, "GET /api/billing/fatura");
      if (credencial) return erroDaRota(credencial.status, credencial.error);
      console.error("erro do Asaas ao buscar a fatura em aberto:", e.status, e.message);
      return erroDaRota(502, "não foi possível abrir a fatura agora. Tente de novo em alguns minutos.");
    }
    console.error("erro inesperado ao buscar a fatura em aberto:", e);
    return erroDaRota(500, "erro inesperado ao buscar a fatura");
  }
}
