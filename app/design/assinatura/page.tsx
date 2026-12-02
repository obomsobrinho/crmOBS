import SubscriptionPanel from "@/components/SubscriptionPanel";
import BillingCheckout from "@/components/BillingCheckout";
import { accessState } from "@/lib/billing";

// Preview de design da tela de assinatura (dev-only, liberado pelo proxy).
// Mostra o pior caso, que é o que o gate produz: teste gratuito vencido.
// `?estado=atraso`: assinatura com pagamento em atraso, já bloqueada (B2 do
// relatório de 02/12/2026: a tela oferece a fatura em aberto).
export const dynamic = "force-dynamic";

const TRIAL_VENCIDO = accessState({
  subscription_status: "trialing",
  trial_ends_at: "2026-08-01T12:00:00.000Z",
  grace_until: null,
  vitalicio_desde: null,
  bloqueado_em: null,
  desativada_em: null,
});

const ATRASADO = accessState({
  subscription_status: "past_due",
  trial_ends_at: null,
  grace_until: "2026-08-01T12:00:00.000Z",
  vitalicio_desde: null,
  bloqueado_em: null,
  desativada_em: null,
});

export default async function DesignAssinaturaPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  if ((await searchParams).estado === "atraso") {
    return (
      <SubscriptionPanel
        companyName="Ótica Vision"
        email="dono@oticavision.com.br"
        access={ATRASADO}
        status="past_due"
        trialEndsAt={null}
        graceUntil="2026-08-01T12:00:00.000Z"
        seats={3}
        billingPlan="essencial"
        isOwner
      >
        <BillingCheckout
          planoAtual="essencial"
          temAssinatura
          nomePadrao="Ótica Vision"
          emailPadrao="dono@oticavision.com.br"
          planoSugerido={null}
          faturaEmAtraso
        />
      </SubscriptionPanel>
    );
  }

  return (
    <SubscriptionPanel
      companyName="Ótica Vision"
      email="dono@oticavision.com.br"
      access={TRIAL_VENCIDO}
      status="trialing"
      trialEndsAt="2026-08-01T12:00:00.000Z"
      graceUntil={null}
      seats={3}
      billingPlan={null}
      isOwner
    >
      <BillingCheckout
        planoAtual={null}
        temAssinatura={false}
        nomePadrao="Ótica Vision"
        emailPadrao="dono@oticavision.com.br"
        planoSugerido="profissional"
      />
    </SubscriptionPanel>
  );
}
