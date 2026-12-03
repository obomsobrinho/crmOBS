import { redirect } from "next/navigation";
import { getMyClient } from "@/lib/auth";
import { planFor } from "@/lib/billing";
import TelaTravada from "@/components/TelaTravada";

export const dynamic = "force-dynamic";

// Para onde vai a conta bloqueada que abre uma tela travada (`ROTA_DA_COBRANCA`,
// `requireActiveTenant` e `GuardaDaTela ativa`): dentro da casca do app, com o menu e a
// faixa, e o modal de cobrança que NÃO fecha por cima (decisão do dono, 02/12/2026). A
// saída é sempre Conversas (leitura) ou o Perfil. Conta em dia que cai aqui volta à entrada.
export default async function RegularizarPage() {
  const client = await getMyClient();
  if (!client) redirect("/login");
  if (!client.access.blocked) redirect("/");
  return (
    <TelaTravada
      access={client.access}
      papel={client.role}
      plano={planFor(client.billingPlan)?.key ?? null}
    />
  );
}
