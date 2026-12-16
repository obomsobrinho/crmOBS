import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { getMyClient } from "@/lib/auth";
import { fetchMembers, memberName } from "@/lib/team";
import { ehGrupo, formatarNumero } from "@/lib/avisos";
import { percentualDaIaNoMes } from "@/lib/consumo-ia";
import { agoraMs } from "@/lib/periodo";
import { frasesDeValor, type FraseValor } from "@/lib/valor";
import { resumoDeValorAgregado } from "@/lib/painel-agregado";
import { carregarAgregadoDoPainel } from "@/lib/painel-dados";
import { horarioDaConfig } from "@/lib/horarios";
import { isPlanKey, type PlanKey } from "@/lib/billing";
import { estadoDaIa, estadoDoConsumo, type EstadoDaIa } from "@/lib/custo-ia";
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
  return isPlanKey(s) ? s : null;
}

function capitalizar(nome: string): string {
  return nome
    .split(" ")
    .map((p) => (p ? p[0].toUpperCase() + p.slice(1) : p))
    .join(" ");
}

function textoDosAvisos(jid: string | null): string | null {
  if (!jid) return null;
  if (ehGrupo(jid)) return "Um grupo do WhatsApp";
  return formatarNumero(jid.split("@")[0] ?? jid);
}

/**
 * O estado do atendimento automático, pela regra da central (`estadoDaIa`): desativado na
 * chave (ou nunca publicado) vem antes do consumo. Sem a leitura do uso do mês, null: não
 * dá para dizer se a IA está parada no limite.
 */
function iaDaEmpresa(publicada: boolean, ligada: boolean, percentual: number | null): EstadoDaIa | null {
  if (!publicada || !ligada) return "desligada";
  if (percentual === null) return null;
  // O percentual é usados/limite*100: o mesmo corte de `estadoDoConsumo` com limite 100.
  return estadoDaIa({ publicada, ligada, consumo: estadoDoConsumo(percentual, 100) });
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

  // `getUser` (e não `getClaims`) porque a data de cadastro da pessoa não vem no token: uma
  // ida ao Auth, em paralelo com as outras leituras, só nesta página.
  const [{ data: usuario }, membros, iaPercentual, frasesAcumuladas, params] = await Promise.all([
    supabase.auth.getUser(),
    fetchMembers(supabase),
    percentualDaIaNoMes(createServiceClient(), client.id, agoraMs()),
    dono ? acumuladoDeValor(client.id, client.avisos) : Promise.resolve([]),
    searchParams,
  ]);

  const email = usuario.user?.email ?? "";
  const donoDaConta = membros.find((m) => m.role === "dono");

  const dados: DadosDoPerfil = {
    // O cadastro não guarda nome de pessoa: o nome sai do e-mail, como na Equipe.
    pessoa: {
      nome: capitalizar(memberName(email)) || email,
      email,
      papel: client.role,
      cadastradaEm: usuario.user?.created_at ?? null,
      // O cadastro não guarda telefone de pessoa (nem `auth.users.phone`, nem metadados): o
      // único número que existe é o que recebe os avisos, e só quando é número, não grupo.
      whatsappDosAvisos: dono && client.avisos && !ehGrupo(client.avisos) ? textoDosAvisos(client.avisos) : null,
    },
    empresa: {
      id: client.id,
      nome: client.name,
      guardaSaude: client.guardaSaude,
      criadaEm: client.criadaEm,
      temWhatsapp: !!client.evolution_instance,
      avisos: textoDosAvisos(client.avisos),
      membros: membros.length,
      donoEmail: donoDaConta?.email ?? null,
      ia: iaDaEmpresa(!!client.agentPublishedAt, client.agentEnabled, iaPercentual),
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
