import { redirect } from "next/navigation";
import { requireActiveTenant } from "@/lib/auth";
import TelaDosServicos from "@/features/financeiro/components/TelaDosServicos";

export const dynamic = "force-dynamic";

// Serviços (docs/plano-financeiro-tabelas.md, 6). Só o dono, com a mesma guarda de /agente.
// A página só espera a guarda: os dados são lidos no navegador.
export default async function ServicosPage() {
  const client = await requireActiveTenant();
  if (client.role !== "dono") redirect("/inbox");
  return <TelaDosServicos />;
}
