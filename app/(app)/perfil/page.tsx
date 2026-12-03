import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getMyClient } from "@/lib/auth";
import { fetchMembers, memberName } from "@/lib/team";
import { formatarNumero } from "@/lib/avisos";
import { percentualDaIaNoMes } from "@/lib/consumo-ia";
import { agoraMs } from "@/lib/periodo";
import { frasesDeValor, type FraseValor } from "@/lib/valor";
import { resumoDeValorAgregado } from "@/lib/painel-agregado";
import { carregarAgregadoDoPainel } from "@/lib/painel-dados";
import { horarioDaConfig } from "@/lib/horarios";
import type { PlanKey } from "@/lib/billing";
import Perfil from "@/components/perfil/Perfil";
import type { DadosDoPerfil } from "@/components/perfil/tipos";

export const dynamic = "force-dynamic";

// O Perfil com a cobrança dentro (decisão do dono, 02/12/2026: acertar, trocar de plano,
// pagar e cancelar acontecem aqui; `/assinatura` só redireciona para `?aba=plano`). Fica
// ABERTO para a conta bloqueada (nada de `requireActiveTenant`): é onde se paga.
//
// O servidor lê só o que é do banco, em paralelo: a pessoa, a equipe, o uso de IA do mês
// e, para o dono, o acumulado de valor do passo de cancelar. O que mora no Asaas
// (assinatura, pagador, histórico) a aba lê sob demanda no browser.

function planoDaUrl(v: string | string[] | undefined): PlanKey | null {
  const s = Array.isArray(v) ? v[0] : v;
  return s === "essencial" || s === "profissional" || s === "avancado" ? s : null;
}

function capitalizar(nome: string): string {
  return nome
    .split(" ")
    .map((p) => (p ? p[0].toUpperCase() + p.slice(1) : p))
    .join(" ");
}

function textoDosAvisos(jid: string | null): string | null {
  if (!jid) return null;
  if (jid.endsWith("@g.us")) return "Um grupo do WhatsApp";
  return formatarNumero(jid.split("@")[0] ?? jid);
}

async function acumuladoDeValor(clientId: string, avisos: string | null): Promise<FraseValor[]> {
  // Mesmo agregado do /painel (o banco soma). Falhar aqui nunca trava o Perfil: sem o
  // acumulado, só some o argumento do passo de cancelar.
  try {
    const supabase = await createClient();
    const [agregado, { data: cfg }] = await Promise.all([
      carregarAgregadoDoPainel(supabase, { clientId, avisos, agora: agoraMs(), janelas: [], mes: null }),
      supabase
        .from("clients")
        .select("hours:agent_config->hours, hoursConfirmed:agent_config->hoursConfirmed")
        .eq("id", clientId)
        .maybeSingle(),
    ]);
    const acumulado = resumoDeValorAgregado({
      janela: agregado.janela(0),
      series: agregado.series,
      hours: horarioDaConfig(cfg),
      mes: null,
    });
    return frasesDeValor(acumulado, "desde o início");
  } catch {
    return [];
  }
}

export default async function PerfilPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const client = await getMyClient();
  if (!client) redirect("/login");
  const dono = client.role === "dono";
  const supabase = await createClient();

  const [{ data: claims }, membros, iaPercentual, frasesAcumuladas, params] = await Promise.all([
    supabase.auth.getClaims(),
    fetchMembers(supabase),
    percentualDaIaNoMes(createServiceClient(), client.id, agoraMs()),
    dono ? acumuladoDeValor(client.id, client.avisos) : Promise.resolve([]),
    searchParams,
  ]);

  const email = (claims?.claims?.email as string | undefined) ?? "";
  const donoDaConta = membros.find((m) => m.role === "dono");

  const dados: DadosDoPerfil = {
    // O cadastro não guarda nome de pessoa: o nome sai do e-mail, como na Equipe.
    pessoa: { nome: capitalizar(memberName(email)) || email, email, papel: client.role },
    empresa: {
      nome: client.name,
      criadaEm: client.criadaEm,
      temWhatsapp: !!client.evolution_instance,
      avisos: textoDosAvisos(client.avisos),
      membros: membros.length,
      donoEmail: donoDaConta?.email ?? null,
    },
    conta: {
      access: client.access,
      plano: planoDaUrl(client.billingPlan ?? undefined),
      trialEndsAt: client.trialEndsAt,
      graceUntil: client.graceUntil,
    },
    iaPercentual,
    frasesAcumuladas,
    planoSugerido: planoDaUrl(params.plano),
  };

  return <Perfil dados={dados} />;
}
