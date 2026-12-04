import NavRail from "@/components/NavRail";
import { FaixaDeAvisoDaConta } from "@/components/BillingBanner";
import { Card } from "@/components/ui/card";
import { avisoDoVencimento } from "@/lib/billing";

// Preview do aviso de fatura perto do vencimento (dev-only, liberado pelo proxy): a
// faixa do topo que o dono de uma conta ATIVA vê de 3 dias antes até o dia. Datas fixas,
// para a frase não mudar com o relógio. Pix pede pagamento; cartão só avisa a cobrança.
const PIX = avisoDoVencimento({ kind: "ativo", proximoVencimento: "2026-12-07", hoje: "2026-12-04", forma: "PIX" })!;
const CARTAO = avisoDoVencimento({ kind: "ativo", proximoVencimento: "2026-12-05", hoje: "2026-12-04", forma: "CREDIT_CARD" })!;

export default function DesignVencimentoPage() {
  return (
    <div className="flex h-dvh flex-col bg-canvas md:flex-row md:gap-3 md:p-3">
      <NavRail clientName="Ótica Vision" activeHref="/painel" role="dono" />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col md:gap-3">
        <FaixaDeAvisoDaConta texto={PIX} />
        <FaixaDeAvisoDaConta texto={CARTAO} />
        <Card className="flex-1 p-6 text-apoio text-ink-2">
          Em cima, a faixa como aparece no Pix (3 dias antes) e no cartão (na véspera). Na
          conta de verdade só uma aparece, a da forma de pagamento.
        </Card>
      </div>
    </div>
  );
}
