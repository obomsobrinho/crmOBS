import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ROTA_DA_COBRANCA, accessState, type AccessState } from "@/lib/billing";
import { montagemState, type MontagemState } from "@/lib/onboarding";
import { ehAdminPeloAmbiente } from "@/lib/admin-acesso";
import { CHAVE_DA_NOVIDADE_VISTA } from "@/lib/novidades";
import { normalizarConfigDaAgenda } from "@/lib/agenda";

/** A tela clara de quem tem a conta DESATIVADA pelo dono do produto. */
const ROTA_CONTA_DESATIVADA = "/conta-desativada";

export interface MyClient {
  id: string;
  name: string;
  evolution_instance: string | null;
  imported_at: string | null;
  /** Papel do usuário logado neste tenant: 'dono' | 'atendente' | null. */
  role: string | null;
  /** uid do usuário logado (útil para atribuição de conversa). */
  userId: string;
  /** Estado bruto da assinatura do tenant (colunas de `clients`). */
  subscriptionStatus: string;
  trialEndsAt: string | null;
  graceUntil: string | null;
  /** Plano assinado (null = ainda no teste). O plano em vigor sai de `planFor`. */
  billingPlan: string | null;
  /**
   * Acesso derivado por lib/billing.accessState. O gate do layout autenticado
   * usa `access.blocked`; a UI usa `access.warn` para avisar sem bloquear.
   */
  access: AccessState;
  /**
   * PRIMEIRA ativação do agente (null = nunca foi ao ar). NUNCA é limpo: é o
   * sinal que separa MONTAGEM de EDIÇÃO, ou seja, o assistente de `/montagem`
   * da tela de abas de `/agente`. Não confundir com `agentEnabled`.
   */
  agentPublishedAt: string | null;
  /**
   * Liga-desliga do agente (switch "Agente ativo"). A IA só responde com
   * `agentPublishedAt` preenchido E isto verdadeiro. Existe separado porque
   * desligar zerando `agentPublishedAt` jogaria a conta inteira de volta no
   * assistente de montagem, só porque alguém desligou a IA por uma hora.
   */
  agentEnabled: boolean;
  /** Progresso da montagem, derivado por lib/onboarding.montagemState. */
  montagem: MontagemState;
  /**
   * Destino dos avisos no WhatsApp (`clients.notify_group_jid`): grupo ou
   * número. Vem aqui porque toda lista e contagem esconde o número de avisos
   * (`ehNumeroDeAvisos`, lib/avisos.ts), e as telas delas já chamam isto.
   */
  avisos: string | null;
  /**
   * A conta foi DESATIVADA pelo dono do produto (central "Clientes", aba Ações) e
   * este login NÃO é do dono do produto: nada entra (páginas vão a
   * `ROTA_CONTA_DESATIVADA`, rotas respondem 403 em `sessaoDaRota`). O dono do
   * produto passa, para nunca se trancar fora da própria central. A IA para em
   * `processTurn` para todo mundo.
   */
  contaDesativada: boolean;
  /**
   * Um aviso ao número de avisos desistiu (`clients.avisos_falhando_desde`,
   * R1/O6): a empresa vê a faixa `BannerAvisos`. Nulo = nada pendente.
   */
  avisosFalhandoDesde: string | null;
  /**
   * Phase 3, D1: `clients.guarda_dado_de_saude`, default false. With it off, no
   * health detail is kept in memory, summary or pending (O3).
   */
  guardaSaude: boolean;
  /** `clients.created_at`: quem vê a nota de Novidades (lib/novidades.ts). */
  criadaEm: string;
  /**
   * Agenda ligada (`agenda_config.ativa`, pela regra de `normalizarConfigDaAgenda`).
   * Vem no MESMO select (só o escalar, nunca o jsonb inteiro): era uma segunda
   * viagem em série no layout do app (passo 0 de docs/plano-dados-e-estado.md).
   */
  agendaAtiva: boolean;
  /** `user_metadata.novidades_vista`: o id da última nota que ESTE usuário fechou. */
  novidadesVista: unknown;
}

// Cliente (tenant) do usuário logado. A RLS já restringe `clients` ao(s)
// tenant(s) do usuário, então um simples select retorna o dele. Também resolve
// o papel do usuário nesse tenant (a policy de user_clients libera a própria
// linha), usado para gatear ações de dono (convidar/remover membro).
//
// MEMOIZADO POR REQUEST com `React.cache` (C5 do plano da demo, achado A1).
// Numa navegação do app isto rodava DUAS vezes em série (o layout do route
// group e a página), e cada execução são três viagens ao Supabase: getUser,
// clients, user_clients. Agora a segunda chamada no mesmo request devolve o
// resultado da primeira. Escopo por request, então um usuário nunca recebe o
// tenant do outro; e dentro de um request o tenant não muda, então o valor
// memoizado é sempre o atual.
export const getMyClient = cache(async function getMyClient(): Promise<MyClient | null> {
  const supabase = await createClient();
  // `getClaims()` e não `getUser()` (R-08, 01/10/2026): valida a assinatura do
  // JWT e a validade LOCALMENTE (o projeto assina com chave assimétrica ES256,
  // JWKS em cache), sem a ida ao Auth que `getUser()` faz em toda navegação. Um
  // token inválido ou vencido volta sem claims e a pessoa vai ao login. O custo
  // aceito: um usuário revogado só é percebido quando o token vence; os DADOS
  // dele fecham na hora, porque a RLS olha `user_clients` em cada query. Rota
  // que ESCREVE algo sensível reconfere no Auth (`revalidar` em `sessaoDaRota`).
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;

  // As colunas de assinatura e de montagem vêm no mesmo select (custo zero)
  // porque o gate e a linha de aviso rodam em toda navegação do app. Só
  // escalares: `persona` (9 KB na OBM) e `agent_config` ficam FORA de propósito.
  //
  // `clients` e `user_clients` saem JUNTOS: a segunda só precisa do id do usuário,
  // que já existe, e a policy de `user_clients` devolve só as linhas do próprio
  // usuário, então filtrar pelo tenant depois, em memória, dá o mesmo resultado
  // que filtrar no banco. Eram três viagens em série (getUser, clients,
  // user_clients); ficam duas.
  const [{ data }, { data: memberships }] = await Promise.all([
    supabase
      .from("clients")
      .select(
        "id, name, created_at, evolution_instance, imported_at, subscription_status, trial_ends_at, grace_until, billing_plan, agent_config_updated_at, agent_published_at, agent_enabled, onboarding_tested_at, notify_group_jid, vitalicio_desde, bloqueado_em, desativada_em, avisos_falhando_desde, guarda_dado_de_saude, agenda_ativa:agenda_config->ativa"
      )
      // ⚠️ `order` ANTES do `limit(1)`, e não é detalhe (achado A2): sem ordenação
      // o banco devolve qualquer uma das linhas que a RLS liberou, então um
      // usuário que pertence a DOIS tenants cairia num hoje e no outro amanhã,
      // sem nada na tela explicando. Ordenar pelo mais antigo faz a escolha ser
      // sempre a mesma e ser a previsível: o tenant com que a pessoa começou.
      // ⚠️ Isto NÃO é multi-tenant de verdade: quem está em dois só enxerga um, e
      // trocar pela interface não existe. É decisão de produto em aberto; o que
      // este `order` resolve é o sorteio, não a falta do seletor.
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase.from("user_clients").select("client_id, role").eq("user_id", userId),
  ]);
  if (!data) return null;

  const client = data;

  const membership =
    memberships?.find(
      (m) => m.client_id === client.id
    ) ?? null;

  const access = accessState(
    {
      subscription_status: client.subscription_status,
      trial_ends_at: client.trial_ends_at,
      grace_until: client.grace_until,
      vitalicio_desde: client.vitalicio_desde,
      bloqueado_em: client.bloqueado_em,
      desativada_em: client.desativada_em,
    }
  );

  return {
    id: client.id,
    name: client.name,
    evolution_instance: client.evolution_instance,
    imported_at: client.imported_at,
    role: membership?.role ?? null,
    userId,
    subscriptionStatus: client.subscription_status,
    trialEndsAt: client.trial_ends_at,
    graceUntil: client.grace_until,
    billingPlan: client.billing_plan,
    access,
    agentPublishedAt: client.agent_published_at,
    // `!== false` e não `?? true`: a coluna é NOT NULL com default true, mas um
    // tenant lido antes da migration chegaria com undefined, e nesse caso ligado
    // é o comportamento que não derruba quem já estava atendendo.
    agentEnabled: client.agent_enabled !== false,
    montagem: montagemState({
      hasInstance: !!client.evolution_instance,
      agentConfigured: !!client.agent_config_updated_at,
      tested: !!client.onboarding_tested_at,
      published: !!client.agent_published_at,
      hasNotify: !!client.notify_group_jid,
    }),
    avisos: client.notify_group_jid ?? null,
    avisosFalhandoDesde: client.avisos_falhando_desde ?? null,
    guardaSaude: client.guarda_dado_de_saude === true,
    contaDesativada: access.kind === "desativado" && !ehAdminPeloAmbiente(userId),
    criadaEm: client.created_at,
    agendaAtiva: normalizarConfigDaAgenda({ ativa: client.agenda_ativa }).ativa,
    // Vem do próprio JWT (sem ida à rede); o navegador grava e renova a sessão.
    novidadesVista: claimsData?.claims?.user_metadata?.[CHAVE_DA_NOVIDADE_VISTA] ?? null,
  };
});

/**
 * Gate das páginas que só existem com a conta em dia (pipeline, painel, agente,
 * conhecimento, playground, equipe). Conta bloqueada continua vendo o `/inbox`
 * (as mensagens seguem chegando, como um WhatsApp Web aberto), mas o resto do
 * produto fecha.
 *
 * Fica em cada página, e não no layout do route group, porque um layout de
 * Server Component não conhece a rota atual: decidir ali exigiria adivinhar o
 * caminho, e um gate que adivinha é um gate que erra.
 */
export async function requireActiveTenant(): Promise<MyClient> {
  const client = await getMyClient();
  if (!client) redirect("/login");
  barrarContaDesativada(client);
  if (client.access.blocked) redirect(ROTA_DA_COBRANCA);
  return client;
}

/**
 * Porta das PÁGINAS para a conta desativada (o layout do app, `/montagem`,
 * `/connect`, a entrada e `requireActiveTenant`): manda para a
 * tela clara, nunca um erro. As rotas fecham em `sessaoDaRota` (403).
 */
export function barrarContaDesativada(client: MyClient | null): void {
  if (client?.contaDesativada) redirect(ROTA_CONTA_DESATIVADA);
}
