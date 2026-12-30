// Estado de assinatura do tenant: uma regra só, em módulo PURO.
//
// Só importa o `plural` de lib/format.ts (puro), sem process.env, sem "server-only" (mesmo padrão de
// lib/agent-prompt.ts). É isso que permite o servidor usar no gate e o browser
// usar no aviso sem duas implementações que divergem com o tempo.
//
// Quem ESCREVE estas colunas é sempre service_role (webhook do gateway e rotas
// de cobrança): `clients` não tem grant de UPDATE para `authenticated`, então o
// browser não consegue se auto-liberar mesmo se alguém tentar pelo devtools.

import { plural } from "./format";

export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled";

/**
 * Dias de teste gratuito de uma conta nova.
 * PROVISÓRIO: o valor final é decisão de negócio (bloco de cobrança). Fica num
 * lugar só de propósito, para trocar sem caçar número mágico pelo código.
 */
export const TRIAL_DAYS = 7;

/** Avisa que o teste está acabando quando faltam estes dias ou menos. */
export const TRIAL_WARN_DAYS = 3;

/**
 * Dias de carência quando o pagamento atrasa (Pix atrasa na PME por motivo bobo).
 * 7 desde 04/12/2026 (dono: "concordo, 7 dias"; eram 5). Os Termos de Uso dizem o
 * mesmo número (`features/legal/termos-de-uso.ts`): mudar um é mudar o outro.
 */
export const PAST_DUE_GRACE_DAYS = 7;

/**
 * Avisa da fatura da assinatura paga quando faltam estes dias ou menos para o
 * vencimento (dono, 04/12/2026). Mesmo número do aviso do fim do teste.
 */
const DUE_WARN_DAYS = 3;

/** As colunas de assinatura de `clients` que a regra precisa. */
export interface BillingRow {
  subscription_status: string;
  trial_ends_at: string | null;
  grace_until: string | null;
  /**
   * Vitalício (`clients.vitalicio_desde`, só a central do dono escreve): acesso
   * pleno, nunca cobrado. Obrigatório de propósito: um gate que esquecesse de ler
   * a coluna bloquearia um vitalício sem ninguém perceber.
   */
  vitalicio_desde: string | null;
  /** Bloqueio manual do dono do produto (`clients.bloqueado_em`). */
  bloqueado_em: string | null;
  /**
   * Conta DESATIVADA pelo dono do produto (`clients.desativada_em`, aba Ações da
   * central): nada entra (lib/auth.ts manda as páginas à tela clara e as rotas
   * respondem 403) e a IA para. Vem antes de tudo.
   */
  desativada_em: string | null;
}

// ---------------------------------------------------------------------------
// Planos
// ---------------------------------------------------------------------------
// Tabela de preços definida pelo dono do produto. Fica aqui, e não no banco,
// porque é regra de produto: muda junto com a tabela e precisa ser lida igual
// pelo servidor (limite de assento na hora de convidar) e pelo browser (tela de
// assinatura). O banco guarda só QUAL plano (`clients.billing_plan`).
//
// ⚠️ O QUE É APLICADO e o que é só definição comercial:
// - `seats` (atendentes): APLICADO. **O dono não conta** como atendente, então o
//   número contado é `billableSeats(total de membros)`.
// - `funnels`: NÃO aplicado. Hoje existe um funil por tenant (`pipeline_stages`
//   por `client_id`, sem tabela de funis).
// - `conversations`: NÃO aplicado. Exige medição de consumo (Fase 5).
// - `features.atribuicao`: NÃO aplicado ainda. A atribuição existe no produto
//   (Fase 1) mas não está travada por plano.
// - `features.relatorioAtendente`: NÃO existe no produto. O `/painel` mostra o
//   total da conta, não por atendente.
// - `features.suportePrioritario`: não é software, é compromisso de atendimento.
// - `numbers` é 1 em TODOS os planos de propósito: múltiplos números por conta
//   está na lista de não construir e é impossível na arquitetura atual
//   (`clients.evolution_instance` é coluna única e o n8n resolve o tenant por ela).

export type PlanKey = "essencial" | "profissional" | "avancado";

export interface PlanFeatures {
  /** Assumir e transferir conversa entre atendentes. */
  atribuicao: boolean;
  /** Métricas separadas por atendente no painel. */
  relatorioAtendente: boolean;
  /** Compromisso de suporte, não é software. */
  suportePrioritario: boolean;
}

export interface Plan {
  key: PlanKey;
  name: string;
  /** Preço mensal em reais. */
  priceBRL: number;
  /** Atendentes inclusos, SEM contar o dono. APLICADO. */
  seats: number;
  /** Números de WhatsApp. 1 em todos os planos. */
  numbers: number;
  /** Funis no Kanban. null = ilimitado. NÃO aplicado. */
  funnels: number | null;
  /** Conversas por mês inclusas. NÃO aplicado. */
  conversations: number;
  features: PlanFeatures;
}

export const PLANS: Record<PlanKey, Plan> = {
  essencial: {
    key: "essencial",
    name: "Essencial",
    priceBRL: 197,
    seats: 1,
    numbers: 1,
    funnels: 1,
    conversations: 400,
    features: {
      atribuicao: false,
      relatorioAtendente: false,
      suportePrioritario: false,
    },
  },
  profissional: {
    key: "profissional",
    name: "Profissional",
    priceBRL: 347,
    seats: 3,
    numbers: 1,
    funnels: 3,
    conversations: 1000,
    features: {
      atribuicao: true,
      relatorioAtendente: true,
      suportePrioritario: false,
    },
  },
  avancado: {
    key: "avancado",
    name: "Avançado",
    priceBRL: 597,
    seats: 6,
    numbers: 1,
    funnels: null,
    conversations: 3000,
    features: {
      atribuicao: true,
      relatorioAtendente: true,
      suportePrioritario: true,
    },
  },
};

// Adicionais, fora dos planos.
/** Atendente extra, do 1º ao 3º além do incluso. */
export const EXTRA_SEAT_BRL_UP_TO_3 = 67;
/** Atendente extra, do 4º além do incluso em diante (desconto por volume). */
export const EXTRA_SEAT_BRL_FROM_4 = 47;
/** Conversa que passa do incluído no mês. */
export const EXTRA_CONVERSATION_BRL = 0.25;
/** Plano anual: 2 meses grátis, sem fidelidade. */
export const ANNUAL_FREE_MONTHS = 2;

/** Quanto custam `n` atendentes extras por mês (a faixa muda no 4º). */
export function extraSeatsPriceBRL(n: number): number {
  if (n <= 0) return 0;
  const primeiros = Math.min(n, 3);
  const restantes = n - primeiros;
  return primeiros * EXTRA_SEAT_BRL_UP_TO_3 + restantes * EXTRA_SEAT_BRL_FROM_4;
}

export const PLAN_ORDER: PlanKey[] = ["essencial", "profissional", "avancado"];

/** A chave de um plano que existe (da URL, do banco), sem chutar: outro valor é `false`. */
export function isPlanKey(v: unknown): v is PlanKey {
  return v === "essencial" || v === "profissional" || v === "avancado";
}

/**
 * Plano assinado, ou null quando não existe plano escolhido.
 * null acontece em dois casos legítimos: teste gratuito e conta interna (os
 * tenants que existiam antes desta fase). Nesses casos NÃO inventamos um plano:
 * um valor plausível chutado aqui viraria um limite que ninguém contratou, e o
 * primeiro sintoma seria um convite legítimo levando erro.
 */
export function planFor(billingPlan: string | null | undefined): Plan | null {
  return isPlanKey(billingPlan) ? PLANS[billingPlan] : null;
}

/**
 * Atendentes contados para o plano a partir do total de membros do tenant.
 *
 * **O dono não conta.** É descontado 1, e não "todos com papel dono", de
 * propósito: se descontássemos por papel, convidar um segundo dono seria um
 * atendente de graça.
 */
export function billableSeats(totalMembers: number): number {
  return Math.max(0, totalMembers - 1);
}

export interface SeatState {
  /** Atendentes contados (o dono já está fora). */
  used: number;
  /** Inclusos no plano, ou null quando não existe plano (sem limite). */
  included: number | null;
  /** Quantos passam do incluído, ou seja, viram adicional pago. */
  extra: number;
  /** Quanto custam esses extras por mês. */
  extraCostBRL: number;
  /** Ainda cabe atendente dentro do que o plano inclui. */
  withinPlan: boolean;
  /** Frase pronta para explicar a situação. */
  message: string;
}

/**
 * Controle de atendente, o único limite de plano que o sistema aplica hoje.
 *
 * Passar do incluído NÃO é proibido: atendente extra é um adicional pago (ver
 * extraSeatsPriceBRL). Quem decide o que fazer com isso é o chamador: enquanto
 * não existe checkout, a rota de convite barra e diz o preço, porque cobrar o
 * adicional ainda é operação manual.
 *
 * Sem plano escolhido não existe limite: no teste a pessoa precisa poder chamar
 * o time para sentir o produto, e conta interna nunca contratou nada.
 *
 * Ao descer de plano NÃO removemos ninguém (tirar o acesso de alguém sem pedido
 * é pior): os que passam do incluído viram adicional e a tela avisa.
 */
export function seatState(plan: Plan | null, used: number): SeatState {
  if (!plan) {
    return {
      used,
      included: null,
      extra: 0,
      extraCostBRL: 0,
      withinPlan: true,
      message: `${used} ${plural(used, "atendente", "atendentes")} além do dono. O limite passa a valer quando você escolher um plano.`,
    };
  }

  const extra = Math.max(0, used - plan.seats);
  const extraCostBRL = extraSeatsPriceBRL(extra);
  const inclusos = `${plan.seats} ${plural(plan.seats, "atendente", "atendentes")}`;

  if (extra > 0) {
    return {
      used,
      included: plan.seats,
      extra,
      extraCostBRL,
      withinPlan: false,
      message: `Seu plano ${plan.name} inclui ${inclusos} além do dono, e a conta está com ${used}. ${extra} ${plural(
        extra,
        "atendente extra",
        "atendentes extras"
      )}, R$ ${extraCostBRL} por mês.`,
    };
  }

  return {
    used,
    included: plan.seats,
    extra: 0,
    extraCostBRL: 0,
    withinPlan: used < plan.seats,
    message:
      used < plan.seats
        ? `${used} de ${inclusos} do plano ${plan.name}, sem contar o dono.`
        : `Seu plano ${plan.name} já está com ${inclusos}, o total incluído. O próximo atendente é adicional, R$ ${EXTRA_SEAT_BRL_UP_TO_3} por mês.`,
  };
}

export type BlockReason = "trial_expired" | "past_due" | "canceled" | "bloqueio_manual" | "desativada";

/**
 * O TIPO de acesso, discriminado (central do dono, entrega 2). Cada tipo sai de
 * UMA regra (`accessState`); quem precisa de um rótulo ou de um filtro mapeia
 * daqui (`situacaoDaConta`, os alertas e os filtros de `lib/admin-alertas.ts`),
 * nunca relendo `subscription_status` por conta própria.
 *
 * Precedência: desativada > bloqueio manual > vitalício > estado gravado. A chave
 * geral de acesso livre (`BETA_ABERTO`) saiu em 15/10/2026: quem deve ficar livre é
 * marcado Vitalício (docs/adr/2026-10-15-vitalicio-replaces-the-beta-switch.md).
 */
export type AccessKind =
  /** Desativada pelo dono do produto (`clients.desativada_em`): nada entra, a IA para. */
  | "desativado"
  /** Bloqueio manual do dono do produto (`clients.bloqueado_em`): vale até sobre o vitalício. */
  | "bloqueado"
  /** Vitalício (`clients.vitalicio_desde`): acesso pleno, nunca cobrado, nunca bloqueado por teste ou pagamento. */
  | "vitalicio"
  | "ativo"
  /** Em teste, com prazo correndo ou sem prazo. */
  | "em_teste"
  | "teste_encerrado"
  /** Pagamento atrasado dentro da carência: entra, com aviso. */
  | "carencia"
  | "atrasado_bloqueado"
  /**
   * Cancelou, mas o período já pago ainda corre (`grace_until` no futuro): acesso
   * pleno, com aviso, até o fim do período (decisão do dono, 02/12/2026).
   */
  | "cancelado_no_periodo"
  | "cancelado"
  /** Estado que o código não conhece: NÃO bloqueia. */
  | "desconhecido";

/**
 * Para onde vai a conta bloqueada que abre uma tela travada (decisão do dono, 02/12/2026):
 * uma rota DENTRO da casca do app, com o modal de cobrança que não fecha por cima. Antes
 * era `/assinatura`, que agora só redireciona para o Perfil.
 */
export const ROTA_DA_COBRANCA = "/regularizar";

/**
 * As telas que a conta bloqueada não abre: as de `requireActiveTenant` (Agente,
 * Conhecimento, Equipe) e as de `GuardaDaTela ativa` (Painel, Pipeline). O menu põe o
 * cadeado nelas; mudar uma das três listas é mudar as outras.
 */
export const TELAS_TRAVADAS_NO_BLOQUEIO: readonly string[] = ["/painel", "/pipeline", "/agente", "/servicos", "/conhecimento", "/equipe"];

export interface AccessState {
  /** O tipo de acesso; rótulos e filtros mapeiam daqui. */
  kind: AccessKind;
  /** true = modo leitura: as telas travadas mandam para `ROTA_DA_COBRANCA`. */
  blocked: boolean;
  reason: BlockReason | null;
  /** Dias inteiros restantes do teste (só em trialing com data marcada). */
  trialDaysLeft: number | null;
  /** Aviso que NÃO bloqueia (teste acabando, atraso dentro da carência). */
  warn: string | null;
  /** Frase curta para mostrar à pessoa. */
  message: string;
}

const DAY_MS = 86_400_000;

/** Data de fim do teste a partir de agora, em ISO (para gravar no banco). */
export function trialEndsAtFrom(now: Date, days: number = TRIAL_DAYS): string {
  return new Date(now.getTime() + days * DAY_MS).toISOString();
}

/** Fim da carência a partir de agora, em ISO. */
export function graceUntilFrom(
  now: Date,
  days: number = PAST_DUE_GRACE_DAYS
): string {
  return new Date(now.getTime() + days * DAY_MS).toISOString();
}

function parse(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** Um acesso liberado, sem aviso. */
function livre(kind: AccessKind, message: string): AccessState {
  return { kind, blocked: false, reason: null, trialDaysLeft: null, warn: null, message };
}

/**
 * Decide se o tenant tem acesso ao app. Chamada no gate do servidor (layout
 * autenticado, o turno do agente, /api/send) e também na UI para o aviso.
 *
 * ⚠️ Esta regra tem um gêmeo em SQL, que a repete sem ler linhas para a central
 * do dono: o filtro de situação de `admin_empresas_pagina` (a mesma
 * precedência). Quem muda um tipo ou um bloqueio aqui muda lá também.
 */
export function accessState(row: BillingRow, now: Date = new Date()): AccessState {
  // Desativada (central do dono, aba Ações): mais que modo leitura, o login
  // inteiro fecha (`contaDesativada` em lib/auth.ts); vale com qualquer estado.
  if (parse(row?.desativada_em) !== null) {
    return {
      kind: "desativado",
      blocked: true,
      reason: "desativada",
      trialDaysLeft: null,
      warn: null,
      message: "Esta conta está desativada.",
    };
  }
  // Bloqueio manual (central do dono): modo leitura, como a assinatura bloqueada.
  if (parse(row?.bloqueado_em) !== null) {
    return {
      kind: "bloqueado",
      blocked: true,
      reason: "bloqueio_manual",
      trialDaysLeft: null,
      warn: null,
      message: "O acesso desta conta está suspenso. Fale com a gente para liberar.",
    };
  }
  // Vitalício: nunca cobrado, nunca bloqueado por teste, pagamento ou carência.
  // Vem antes do estado gravado: o que o gateway escrever não rebaixa a conta.
  if (parse(row?.vitalicio_desde) !== null) {
    return livre("vitalicio", "Acesso vitalício.");
  }
  const t = now.getTime();
  const status = typeof row?.subscription_status === "string" ? row.subscription_status : "";
  const trialEnd = parse(row?.trial_ends_at);
  const grace = parse(row?.grace_until);

  if (status === "active") {
    return livre("ativo", "Assinatura ativa.");
  }

  if (status === "trialing") {
    // Sem data de fim = teste sem prazo (contas internas). Não bloqueia: dado
    // faltando nunca pode derrubar quem está atendendo.
    if (trialEnd === null) {
      return livre("em_teste", "Teste gratuito em andamento.");
    }
    if (trialEnd <= t) {
      return {
        kind: "teste_encerrado",
        blocked: true,
        reason: "trial_expired",
        trialDaysLeft: 0,
        warn: null,
        message: "Seu teste gratuito terminou. Escolha um plano para voltar a atender.",
      };
    }
    const left = Math.ceil((trialEnd - t) / DAY_MS);
    return {
      kind: "em_teste",
      blocked: false,
      reason: null,
      trialDaysLeft: left,
      warn:
        left <= TRIAL_WARN_DAYS
          ? `Seu teste gratuito termina em ${left} ${plural(left, "dia", "dias")}.`
          : null,
      message: `Teste gratuito: ${left} ${plural(left, "dia", "dias")} restantes.`,
    };
  }

  if (status === "past_due") {
    if (grace !== null && t < grace) {
      const left = Math.ceil((grace - t) / DAY_MS);
      return {
        kind: "carencia",
        blocked: false,
        reason: null,
        trialDaysLeft: null,
        warn: `Há um pagamento em atraso. Regularize em ${left} ${plural(
          left,
          "dia",
          "dias"
        )} para não perder o acesso.`,
        message: "Pagamento em atraso, acesso liberado durante a carência.",
      };
    }
    return {
      kind: "atrasado_bloqueado",
      blocked: true,
      reason: "past_due",
      trialDaysLeft: null,
      warn: null,
      message:
        "Encontramos um pagamento em atraso. Regularize para voltar a usar o atendimento.",
    };
  }

  if (status === "canceled") {
    // Quem cancela mantém o acesso até o fim do período já pago ou do teste (`grace_until`,
    // gravado no cancelamento por `fimDoAcessoAoCancelar`); depois, modo leitura.
    if (grace !== null && t < grace) {
      const left = Math.ceil((grace - t) / DAY_MS);
      return {
        kind: "cancelado_no_periodo",
        blocked: false,
        reason: null,
        trialDaysLeft: null,
        warn: `Sua assinatura foi cancelada. O acesso continua por mais ${left} ${plural(left, "dia", "dias")}.`,
        message: "Assinatura cancelada, acesso liberado até o fim do período já pago ou do teste.",
      };
    }
    return {
      kind: "cancelado",
      blocked: true,
      reason: "canceled",
      trialDaysLeft: null,
      warn: null,
      message: "Sua assinatura foi cancelada. Assine de novo para voltar a atender.",
    };
  }

  // Estado que este código não conhece. NÃO bloqueia, de propósito: o CHECK do
  // banco já garante o conjunto de valores, então cair aqui significa código
  // defasado, e derrubar o atendimento de quem paga é pior que liberar um dia
  // a mais. Fica o aviso para aparecer na tela de assinatura.
  return {
    kind: "desconhecido",
    blocked: false,
    reason: null,
    trialDaysLeft: null,
    warn: "Não conseguimos confirmar o estado da sua assinatura.",
    message: "Estado da assinatura desconhecido.",
  };
}

// ---------------------------------------------------------------------------
// Webhook do gateway: o efeito de cada evento
// ---------------------------------------------------------------------------

/** O que o webhook grava em `clients` para um evento (sem `billing_updated_at`). */
export interface AtualizacaoDoEvento {
  /** `canceled` só no estorno depois de cancelar (`decisaoDoEvento`), que corta o período. */
  subscription_status: "active" | "past_due" | "canceled";
  grace_until: string | null;
  trial_ends_at?: null;
}

/**
 * O efeito de um evento do Asaas no estado da assinatura (o mapa da regra de
 * cobrança, `.claude/rules/billing.md`). `null` = nada muda. Conta VITALÍCIA
 * nunca é reescrita pelo gateway: quem chama (o webhook) confere antes e só
 * registra o evento (o gatilho `clients_guarda_da_conta` recusa a escrita também).
 */
export function atualizacaoDoEvento(evento: string, agora: Date): AtualizacaoDoEvento | null {
  switch (evento) {
    case "PAYMENT_CONFIRMED":
    case "PAYMENT_RECEIVED":
      // Dinheiro entrou: conta em dia, sem carência pendente, e o teste some
      // (quem paga não volta a ser trial).
      return { subscription_status: "active", grace_until: null, trial_ends_at: null };
    case "PAYMENT_OVERDUE":
      // Atrasou: entra em carência em vez de bloquear na hora, porque Pix e
      // boleto atrasam por motivo bobo e derrubar o atendimento de quem paga é
      // pior que esperar alguns dias.
      return { subscription_status: "past_due", grace_until: graceUntilFrom(agora) };
    case "PAYMENT_REFUNDED":
      // Dinheiro devolvido: o período deixou de estar pago. Sem carência, mas
      // também sem cancelar, porque estorno não é sempre desistência.
      return { subscription_status: "past_due", grace_until: null };
    default:
      // PAYMENT_DELETED NÃO muda estado de propósito: isso acontece em limpeza
      // administrativa e ao cancelar assinatura, e bloquear alguém por causa de
      // uma faxina nossa seria um tiro no pé. Fica só o registro.
      return null;
  }
}

// ---------------------------------------------------------------------------
// Qual fatura mandar a pessoa pagar
// ---------------------------------------------------------------------------

/** O que a escolha lê de uma cobrança do Asaas (`status` e `dueDate` AAAA-MM-DD). */
export interface CobrancaParaEscolher {
  status: string;
  dueDate: string;
}

/** Cobrança ainda por pagar: em atraso (`OVERDUE`) ou a vencer (`PENDING`). */
export function cobrancaEstaEmAberto(c: { status: string }): boolean {
  return c.status === "OVERDUE" || c.status === "PENDING";
}

/**
 * A fatura em aberto que a pessoa tem que pagar (B1 do relatório de 02/12/2026: a
 * lista do Asaas vem da mais nova para a mais antiga, e pegar a primeira em aberto
 * mandou para a fatura de março com janeiro em atraso). Primeiro a `OVERDUE` mais
 * antiga; sem atraso, a `PENDING` de menor vencimento. `null` = nenhuma em aberto.
 */
export function cobrancaEmAberto<T extends CobrancaParaEscolher>(lista: readonly T[]): T | null {
  const maisAntiga = (status: string) =>
    lista
      .filter((c) => c.status === status)
      .reduce<T | null>((melhor, c) => (melhor === null || c.dueDate < melhor.dueDate ? c : melhor), null);
  return maisAntiga("OVERDUE") ?? maisAntiga("PENDING");
}

/** Status de cobrança do Asaas que contam como paga (enum PaymentStatus da doc atual). */
const STATUS_PAGO = new Set(["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH", "DUNNING_RECEIVED"]);

/**
 * Dia (`AAAA-MM-DD`) em que acaba o período já pago de uma assinatura MENSAL (a única
 * que `createSubscription` cria): o vencimento da última cobrança paga mais um mês
 * (dia 31 vira o último dia do mês seguinte). `null` = nenhuma cobrança paga, e o
 * cancelamento bloqueia na hora, como antes.
 */
export function fimDoPeriodoPago(lista: readonly CobrancaParaEscolher[]): string | null {
  const ultima = lista
    .filter((c) => STATUS_PAGO.has(c.status))
    .reduce<string | null>((maior, c) => (maior === null || c.dueDate > maior ? c.dueDate : maior), null);
  if (!ultima) return null;
  const [a, m, d] = ultima.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m, Math.min(d, ultimoDia))).toISOString().slice(0, 10);
}

/** Dias civis de `de` até `ate` (os dois `AAAA-MM-DD`); negativo quando `ate` já passou. */
function diasAteOVencimento(de: string, ate: string): number {
  const dia = (s: string) => {
    const [a, m, d] = s.split("-").map(Number);
    return Date.UTC(a, m - 1, d);
  };
  return Math.round((dia(ate) - dia(de)) / DAY_MS);
}

/**
 * O aviso da faixa do topo antes do vencimento da assinatura paga (dono, 04/12/2026): de
 * `DUE_WARN_DAYS` dias antes até o dia. Só na conta `ativo` (as outras já têm o seu aviso
 * ou estão bloqueadas). `proximoVencimento` é o fim do período pago (`fimDoPeriodoPago`,
 * a mesma regra do cancelamento): numa assinatura mensal em dia, a próxima cobrança vence
 * no dia em que o período pago acaba. No cartão o Asaas cobra sozinho no vencimento, e a
 * frase diz isso em vez de pedir pagamento. `null` = sem aviso.
 */
export function avisoDoVencimento(c: {
  kind: AccessKind;
  proximoVencimento: string | null;
  hoje: string;
  forma: FormaDePagamento | null;
}): string | null {
  if (c.kind !== "ativo" || !c.proximoVencimento) return null;
  const dias = diasAteOVencimento(c.hoje, c.proximoVencimento);
  if (dias < 0 || dias > DUE_WARN_DAYS) return null;
  const quando = dias === 0 ? "hoje" : dias === 1 ? "amanhã" : `em ${dias} dias`;
  return c.forma === "CREDIT_CARD"
    ? `A mensalidade será cobrada no seu cartão ${quando}.`
    : `Sua fatura vence ${quando}.`;
}

/** Até quando a conta segue com acesso depois de cancelar, e por quê (a tela diz qual). */
export interface AcessoAoCancelar {
  /** Instante ISO em que o acesso pleno acaba (vai para `grace_until`). */
  ate: string;
  motivo: "periodo_pago" | "teste";
}

/**
 * O fim do acesso de quem cancela (decisões do dono, 02 e 03/12/2026): o mais tarde, no
 * futuro, entre o fim do período já pago (`fimDoPeriodoPagoIso`, de `fimDoPeriodoPago` à
 * meia-noite de São Paulo), o fim do teste em curso (só `em_teste`) e o período pago de um
 * cancelamento anterior que ainda corre (só `cancelado_no_periodo`, de quem reativou e
 * cancelou de novo). É UMA regra para o servidor (o `DELETE` grava em `grace_until`) e para
 * a tela (o resumo do Perfil mostra a mesma data). `null` = nada a manter: modo leitura na
 * hora. O fim da carência de `past_due` nunca entra: carência não é período pago.
 */
export function fimDoAcessoAoCancelar(c: {
  kind: AccessKind;
  trialEndsAt: string | null;
  graceUntil: string | null;
  fimDoPeriodoPagoIso: string | null;
  agora: Date;
}): AcessoAoCancelar | null {
  const candidatos: [string | null, AcessoAoCancelar["motivo"]][] = [
    [c.fimDoPeriodoPagoIso, "periodo_pago"],
    [c.kind === "cancelado_no_periodo" ? c.graceUntil : null, "periodo_pago"],
    [c.kind === "em_teste" ? c.trialEndsAt : null, "teste"],
  ];
  let melhor: AcessoAoCancelar | null = null;
  let limite = c.agora.getTime();
  for (const [iso, motivo] of candidatos) {
    const t = parse(iso);
    if (t !== null && t > limite) {
      melhor = { ate: new Date(t).toISOString(), motivo };
      limite = t;
    }
  }
  return melhor;
}

// ---------------------------------------------------------------------------
// Forma de pagamento, primeiro vencimento e troca de plano (decisões de 02/12/2026)
// ---------------------------------------------------------------------------

/**
 * Só Pix ou cartão (decisão do dono, 02/12/2026): a pessoa escolhe na NOSSA tela e a
 * assinatura nasce com esse `billingType` (enum da doc de `POST /v3/subscriptions`:
 * `UNDEFINED`, `BOLETO`, `CREDIT_CARD`, `PIX`). Com uma forma fixa a fatura do Asaas não
 * oferece boleto.
 */
export type FormaDePagamento = "PIX" | "CREDIT_CARD";

export const FORMAS_DE_PAGAMENTO: readonly FormaDePagamento[] = ["PIX", "CREDIT_CARD"];

export const ROTULO_DA_FORMA: Readonly<Record<FormaDePagamento, string>> = {
  PIX: "Pix",
  CREDIT_CARD: "Cartão de crédito",
};

/** A forma que o Asaas devolveu, ou `null` (boleto, indefinida, ausente: nada é chutado). */
export function formaDePagamento(v: unknown): FormaDePagamento | null {
  return v === "PIX" || v === "CREDIT_CARD" ? v : null;
}

/**
 * Dia (`AAAA-MM-DD`, civil de São Paulo) da primeira cobrança de uma assinatura nova: o
 * mais tarde entre hoje e o fim do que a pessoa já tem. Quem assina durante o teste paga
 * só no dia em que o teste acaba (decisão do dono, 02/12/2026); quem cancelou e ainda está
 * no período pago volta a pagar quando esse período acaba. O chamador passa cada data só
 * quando ela vale para o `kind` da conta (o fim da carência de `past_due` NÃO é período
 * pago e nunca entra aqui).
 */
export function primeiroVencimento(c: {
  hoje: string;
  fimDoTeste?: string | null;
  fimDoPeriodoPago?: string | null;
}): string {
  return [c.fimDoTeste, c.fimDoPeriodoPago].reduce<string>(
    (maior, d) => (d && d > maior ? d : maior),
    c.hoje
  );
}

/**
 * Troca de plano: o valor novo vale só da próxima cobrança em diante, sem diferença
 * proporcional (decisão do dono, 02/12/2026). O `PUT /v3/subscriptions/{id}` tem
 * `updatePendingPayments`, mas a doc diz que ele atualiza TODAS as cobranças pendentes já
 * geradas, sem distinguir a do período atual. Então só pede a atualização quando toda
 * cobrança em aberto vence DEPOIS de hoje (é cobrança futura). Com uma em atraso ou
 * vencendo hoje (a do período em curso), não pede: a cobrança atual fica com o valor
 * antigo e o valor novo entra nas cobranças que o Asaas gerar daqui para a frente.
 */
export function podeAtualizarPendentes(
  lista: readonly CobrancaParaEscolher[],
  hoje: string
): boolean {
  return lista.filter(cobrancaEstaEmAberto).every((c) => c.dueDate > hoje);
}

/** Como a cobrança aparece no histórico do Perfil (texto, nunca só cor). */
export type SituacaoDaCobranca = "paga" | "em_aberto" | "vencida" | "estornada" | "outra";

export function situacaoDaCobranca(status: string): SituacaoDaCobranca {
  if (STATUS_PAGO.has(status)) return "paga";
  if (status === "PENDING") return "em_aberto";
  if (status === "OVERDUE") return "vencida";
  if (status === "REFUNDED" || status === "REFUND_IN_PROGRESS" || status === "REFUND_REQUESTED") return "estornada";
  return "outra";
}

export const ROTULO_DA_SITUACAO: Readonly<Record<SituacaoDaCobranca, string>> = {
  paga: "Paga",
  em_aberto: "Em aberto",
  vencida: "Vencida",
  estornada: "Estornada",
  outra: "Outra situação",
};

/** A conta como o webhook a encontrou (as colunas que a decisão lê). */
export interface ContaNoEvento {
  /** `clients.vitalicio_desde` preenchido. */
  vitalicio: boolean;
  subscription_status: string;
  /** `clients.billing_subscription_id` ATUAL (nulo depois de cancelar). */
  billing_subscription_id: string | null;
}

/** De qual cobrança o evento fala (`payment.id` e `payment.subscription`). */
export interface CobrancaDoEvento {
  id: string | null;
  subscription: string | null;
}

/** Uma linha do histórico de `billing_events` da assinatura, da mais antiga para a mais nova. */
export interface EventoDoHistorico {
  event: string;
  /** `payload.payment.id`. */
  cobranca: string | null;
  /** Processado (`processed_at`) e sem `billing_events.error`: o evento foi aplicado. */
  aplicado: boolean;
}

/**
 * Uma linha de `billing_events` como o histórico a lê. Uma linha sem `processed_at` foi
 * gravada e nunca processada (a função caiu no meio): NÃO conta como aplicada, e o reenvio
 * do Asaas a processa (`eventoAindaPorAplicar`).
 */
export function eventoDoHistorico(l: {
  event: string;
  cobranca: unknown;
  error: string | null;
  processed_at: string | null;
}): EventoDoHistorico {
  return {
    event: l.event,
    cobranca: typeof l.cobranca === "string" ? l.cobranca : null,
    aplicado: l.processed_at !== null && l.error === null,
  };
}

/**
 * O reenvio de um evento que já está em `billing_events` (o UNIQUE de `asaas_event_id`
 * recusou o insert): só é repetido de verdade quando a linha foi processada. Sem
 * `processed_at`, a primeira entrega gravou e morreu antes de aplicar, e este reenvio aplica
 * (decisão do dono, 03/12/2026). Com o envio sequencial do Asaas, uma entrega por vez.
 */
export function eventoAindaPorAplicar(linha: { processed_at: string | null } | null): boolean {
  return linha !== null && linha.processed_at === null;
}

const EVENTOS_QUE_TIRAM_DO_ATRASO: readonly string[] = ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_DELETED"];

/** Os eventos que `cobrancasEmAtraso` lê: o webhook busca no histórico só estes. */
export const EVENTOS_DO_ATRASO: readonly string[] = ["PAYMENT_OVERDUE", ...EVENTOS_QUE_TIRAM_DO_ATRASO];

/**
 * As cobranças da assinatura que estão em atraso e ainda não foram pagas, tiradas do
 * histórico de `billing_events` (sem chamar o Asaas). Entra quem teve `PAYMENT_OVERDUE`
 * aplicado; sai quem depois teve `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED` ou
 * `PAYMENT_DELETED`, aplicado ou não (o dinheiro entrou, ou a cobrança sumiu, mesmo
 * que o estado não tenha mudado por causa daquele evento).
 */
export function cobrancasEmAtraso(historico: readonly EventoDoHistorico[]): string[] {
  const abertas: string[] = [];
  for (const e of historico) {
    if (!e.cobranca) continue;
    if (e.event === "PAYMENT_OVERDUE") {
      if (e.aplicado && !abertas.includes(e.cobranca)) abertas.push(e.cobranca);
    } else if (EVENTOS_QUE_TIRAM_DO_ATRASO.includes(e.event)) {
      const i = abertas.indexOf(e.cobranca);
      if (i >= 0) abertas.splice(i, 1);
    }
  }
  return abertas;
}

/** O que o webhook faz com um evento: a escrita (ou nada) e o motivo gravado em `billing_events.error`. */
export interface DecisaoDoEvento {
  update: AtualizacaoDoEvento | null;
  /** Por que o evento foi ignorado. `null` = aplicado, ou nada a aplicar. */
  motivo: string | null;
}

/**
 * Decide se um evento do Asaas muda a conta (B4 do relatório de 02/12/2026: um
 * `PAYMENT_RECEIVED` de dezembro, que o cartão manda uns 32 dias depois, reativou uma
 * conta CANCELADA). O efeito do evento continua em `atualizacaoDoEvento`; aqui ficam
 * as travas de QUAL cobrança o evento fala, sem chamar o Asaas:
 *
 * 1. Vitalício nunca é reescrito (`ignorado: cliente vitalicio`, como antes).
 * 2. O evento só vale para a assinatura ATUAL da conta: conta sem assinatura
 *    (cancelada) ou evento de outra assinatura fica registrado e não muda nada.
 * 3. Conta em atraso só sai do atraso pelo pagamento da cobrança em atraso
 *    (`emAtraso`, de `cobrancasEmAtraso`), e só quando não sobra outra em atraso.
 *    Sem histórico de atraso (lista vazia, por exemplo atraso por estorno), vale o
 *    comportamento de antes: o pagamento libera.
 */
export function decisaoDoEvento(
  evento: string,
  agora: Date,
  conta: ContaNoEvento,
  cobranca: CobrancaDoEvento,
  emAtraso: readonly string[],
): DecisaoDoEvento {
  if (conta.vitalicio) return { update: null, motivo: "ignorado: cliente vitalicio" };
  const update = atualizacaoDoEvento(evento, agora);
  if (!update) return { update: null, motivo: null };

  // Estorno depois de cancelar (decisão do dono, 03/12/2026): o dinheiro voltou, então não
  // sobra período pago, e o acesso acaba na hora (fica `canceled`, sem `grace_until`). Vale
  // para a cobrança de uma assinatura que não é a atual (a cancelada); cobrança avulsa
  // (`subscription` nulo) não mexe na conta, em nenhum sentido.
  if (
    evento === "PAYMENT_REFUNDED" &&
    conta.subscription_status === "canceled" &&
    cobranca.subscription !== null &&
    cobranca.subscription !== conta.billing_subscription_id
  ) {
    return { update: { subscription_status: "canceled", grace_until: null }, motivo: null };
  }

  if (!conta.billing_subscription_id) {
    return { update: null, motivo: `ignorado: conta sem assinatura (evento da assinatura ${cobranca.subscription ?? "nenhuma"})` };
  }
  if (cobranca.subscription !== conta.billing_subscription_id) {
    return {
      update: null,
      motivo: `ignorado: evento de outra assinatura (${cobranca.subscription ?? "nenhuma"}, a atual e ${conta.billing_subscription_id})`,
    };
  }

  if (update.subscription_status === "active" && conta.subscription_status === "past_due" && emAtraso.length > 0) {
    if (!cobranca.id || !emAtraso.includes(cobranca.id)) {
      return { update: null, motivo: `ignorado: a cobranca em atraso e outra (${emAtraso.join(", ")})` };
    }
    const resto = emAtraso.filter((id) => id !== cobranca.id);
    if (resto.length > 0) {
      return { update: null, motivo: `ignorado: ainda ha cobranca em atraso (${resto.join(", ")})` };
    }
  }

  return { update, motivo: null };
}
