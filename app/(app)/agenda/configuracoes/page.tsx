import { redirect } from "next/navigation";
import ConfiguracaoDoBanco from "@/features/agenda/components/ConfiguracaoDoBanco";
import { getMyClient } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/service";
import { AGENDA_PADRAO } from "@/lib/agenda";
import { agendaDoTenant } from "@/lib/agenda-servidor";
import { horarioCadastrado } from "@/lib/horarios";
import { agoraMs } from "@/lib/periodo";

export const dynamic = "force-dynamic";

// CONFIGURAÇÕES DA AGENDA (revisão do dono, 28/10/2026). Só o dono: atendente
// vai para as conversas (a rota `PUT /api/agenda/config` também barra).
// PENDENTE: onde isto mora no menu; hoje se chega pela engrenagem da agenda e
// pelo bloco "Agenda" do agente.
export default async function ConfiguracoesDaAgendaPage() {
  const client = await getMyClient();
  if (!client) redirect("/login");
  if (client.role !== "dono") redirect("/inbox");
  const svc = createServiceClient();
  const [agenda, { data: c }, { data: precos }] = await Promise.all([
    agendaDoTenant(svc, client.id),
    svc.from("clients").select("agent_config").eq("id", client.id).maybeSingle(),
    // At most 20 active services. A failed read hides the price field.
    svc.from("agenda_servicos").select("id, preco").eq("client_id", client.id).eq("ativo", true).limit(20),
  ]);
  return (
    <ConfiguracaoDoBanco
      clientId={client.id}
      configInicial={agenda?.config ?? AGENDA_PADRAO}
      servicosIniciais={agenda?.servicos ?? []}
      horarioAtendimento={horarioCadastrado(c?.agent_config ?? null)}
      hrefHorario="/agente"
      hrefAgenda="/agenda"
      agora={agoraMs()}
      precosIniciais={precos ? Object.fromEntries(precos.map((s) => [s.id, s.preco])) : undefined}
    />
  );
}
