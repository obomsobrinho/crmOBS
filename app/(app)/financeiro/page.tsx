import GuardaDaTela from "@/components/GuardaDaTela";
import TelaDoFinanceiro from "@/features/financeiro/components/TelaDoFinanceiro";

export const dynamic = "force-dynamic";

// Financeiro (docs/plano-financeiro.md). Both roles; a blocked company reads and does not act
// (the write routes answer 402), so there is no `ativa` on the guard.
export default function FinanceiroPage() {
  return (
    <GuardaDaTela>
      <TelaDoFinanceiro />
    </GuardaDaTela>
  );
}
