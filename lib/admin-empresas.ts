import type { LinhaRpc } from "@/lib/supabase/schema";
import type { BillingRow, PlanKey } from "./billing";
import { normalizar } from "./clientes";
import {
  alertasDaConta,
  nomeDoPlano,
  situacaoDaConta,
  situacaoNoFiltro,
  SEM_PEDIDOS,
  SEM_FALHAS_DE_LEMBRETE,
  type LembretesComFalha,
  type Alerta,
  type PedidosEmAberto,
  type EstadoDoWhatsApp,
  type FiltroDeSituacao,
  type Situacao,
} from "./admin-alertas";
import {
  chaveDoPlano,
  custoEstimadoUsd,
  rotuloDaOrigemDoLimite,
  estadoDaIa,
  estadoDoConsumo,
  limiteDaEmpresa,
  percentualDoLimite,
  tokensUsados,
  type EstadoDaIa,
  type EstadoDoConsumo,
  type TokensDoMes,
} from "./custo-ia";

// A LISTA DE CLIENTES DA CENTRAL DO DONO (P1 item 6; docs/plano-central-clientes.md).
//
// Uma linha por cliente (tenant, `clients`): situação da assinatura, estado da
// IA, tokens do mês, % do teto, custo estimado, última atividade e o alerta
// principal. Páginas numeradas de 10, em ordem de nome, busca por nome e filtro de situação no
// SERVIDOR (`admin_empresas_pagina`/`admin_empresas_total`, service_role, só pelas rotas do admin). O
// preview `/design/clientes` roda a mesma conta sobre a memória.
//
// Sem realtime de propósito (decisão do plano): o dono atualiza com um botão.

export const PAGINA_EMPRESAS = 10;

export interface EmpresaItem {
  id: string;
  nome: string;
  /** Nome do plano em `clients.billing_plan` (`PLANS`); nulo = sem plano. */
  plano: string | null;
  /** A chave do plano (a que `limiteDaEmpresa` usa); nula = sem plano. */
  planoChave: PlanKey | null;
  /** De onde vem o teto: "Plano Avançado", "Limite personalizado" ou "Sem plano". */
  origemDoLimite: string;
  publicada: boolean;
  ligada: boolean;
  /** O teto gravado (nulo = o padrão). */
  limiteGravado: number | null;
  /** O teto que vale (o gravado ou o padrão). */
  limite: number;
  tokens: TokensDoMes;
  usados: number;
  consumo: EstadoDoConsumo;
  estado: EstadoDaIa;
  percentual: number;
  /** Estimativa pela tabela oficial; nulo quando o modelo não está nela. */
  custoUsd: number | null;
  ultimaAtividade: string | null;
  /** As colunas que `accessState` lê e a desativação (a situação sai delas). */
  conta: BillingRow;
  situacao: Situacao;
  /** Do mais urgente ao menos; o primeiro é o principal. */
  alertas: Alerta[];
  /** `clients.evolution_instance` preenchida (o banco não guarda se a conexão está de pé). */
  temInstancia: boolean;
  criadaEm: string;
  /** Pedidos de ajuda ainda abertos (`admin_pedidos_abertos`); o ícone da lista sai daqui. */
  pedidos: PedidosEmAberto;
  /** Lembretes da agenda que não saíram (`admin_lembretes_com_falha`); outro ícone da lista. */
  lembretes: LembretesComFalha;
  /** `clients.avisos_falhando_desde`: um aviso ao número de avisos desistiu (R1, O6). */
  avisosFalhandoDesde: string | null;
}

/** O item sem os alertas (os alertas dependem do resto dele). */
export type EmpresaBase = Omit<EmpresaItem, "alertas">;

export type LinhaEmpresa = LinhaRpc<
  "admin_empresas_pagina",
  | "billing_plan"
  | "agent_published_at"
  | "ia_limite_tokens"
  | "ultima_atividade"
  | "trial_ends_at"
  | "grace_until"
  | "vitalicio_desde"
  | "bloqueado_em"
  | "desativada_em"
  | "avisos_falhando_desde"
>;

/**
 * A linha do banco vira o item da tela. `modelo` é o que atende hoje (o custo
 * depende dele); `agora` é o relógio de quem monta (situação e alertas dependem
 * de datas).
 */
export function paraEmpresa(
  l: LinhaEmpresa,
  modelo: string | null,
  agora: number,
  pedidos: PedidosEmAberto = SEM_PEDIDOS,
  lembretes: LembretesComFalha = SEM_FALHAS_DE_LEMBRETE
): EmpresaItem {
  const tokens: TokensDoMes = {
    entrada: Number(l.tokens_entrada) || 0,
    cache: Number(l.tokens_cache) || 0,
    saida: Number(l.tokens_saida) || 0,
  };
  const limiteGravado = l.ia_limite_tokens == null ? null : Number(l.ia_limite_tokens);
  const limite = limiteDaEmpresa(limiteGravado, l.billing_plan);
  const usados = tokensUsados(tokens);
  const consumo = estadoDoConsumo(usados, limite);
  const publicada = !!l.agent_published_at;
  const ligada = l.agent_enabled !== false;
  const conta: BillingRow = {
    subscription_status: l.subscription_status,
    trial_ends_at: l.trial_ends_at,
    grace_until: l.grace_until,
    vitalicio_desde: l.vitalicio_desde,
    bloqueado_em: l.bloqueado_em,
    desativada_em: l.desativada_em,
  };
  const temInstancia = !!l.tem_instancia;
  const base: EmpresaBase = {
    id: l.id,
    nome: l.name,
    plano: nomeDoPlano(l.billing_plan),
    planoChave: chaveDoPlano(l.billing_plan),
    origemDoLimite: rotuloDaOrigemDoLimite(limiteGravado, l.billing_plan),
    publicada,
    ligada,
    limiteGravado,
    limite,
    tokens,
    usados,
    consumo,
    estado: estadoDaIa({ publicada, ligada, consumo }),
    percentual: percentualDoLimite(usados, limite),
    custoUsd: custoEstimadoUsd(tokens, modelo),
    ultimaAtividade: l.ultima_atividade,
    conta,
    situacao: situacaoDaConta(conta, agora),
    temInstancia,
    criadaEm: l.created_at,
    pedidos,
    lembretes,
    avisosFalhandoDesde: l.avisos_falhando_desde ?? null,
  };
  return { ...base, alertas: alertasDaEmpresa(base, agora) };
}

/**
 * Os alertas de UMA empresa: a lista, `comLimite` e o detalhe usam esta função
 * (o detalhe passa o estado do WhatsApp lido ao vivo). A regra é de
 * `alertasDaConta` (lib/admin-alertas.ts); aqui só se monta a entrada a partir
 * do item que já tem o estado da IA calculado.
 */
export function alertasDaEmpresa(e: EmpresaBase, agora: number, whatsapp?: EstadoDoWhatsApp): Alerta[] {
  return alertasDaConta({
    conta: e.conta,
    estado: e.estado,
    publicada: e.publicada,
    temInstancia: e.temInstancia,
    ultimaAtividade: e.ultimaAtividade,
    criadaEm: e.criadaEm,
    agora,
    avisosFalhando: !!e.avisosFalhandoDesde,
    whatsapp,
  });
}

/** Recalcula o item com um teto novo (depois de editar), sem ir ao banco. */
export function comLimite(e: EmpresaItem, limiteGravado: number | null, agora: number): EmpresaItem {
  const limite = limiteDaEmpresa(limiteGravado, e.planoChave);
  const consumo = estadoDoConsumo(e.usados, limite);
  const novo: EmpresaBase = {
    ...e,
    origemDoLimite: rotuloDaOrigemDoLimite(limiteGravado, e.planoChave),
    limiteGravado,
    limite,
    consumo,
    estado: estadoDaIa({ publicada: e.publicada, ligada: e.ligada, consumo }),
    percentual: percentualDoLimite(e.usados, limite),
  };
  return { ...novo, alertas: alertasDaEmpresa(novo, agora) };
}

export interface ParamsEmpresas {
  busca: string;
  /** Filtro de situação (`subscription_status` gravado); nulo = todos. */
  situacao: FiltroDeSituacao | null;
}

export interface FonteEmpresas {
  /** One numbered page (from 1) and the total of the same search and filter. */
  pagina(p: ParamsEmpresas, pagina: number): Promise<{ itens: EmpresaItem[]; total: number }>;
}

/** Navegador: a rota da central (o service_role nunca sai do servidor). */
export function fonteEmpresasDaApi(): FonteEmpresas {
  return {
    async pagina(p, pagina) {
      const q = new URLSearchParams();
      if (p.busca.trim()) q.set("busca", p.busca.trim());
      if (p.situacao) q.set("situacao", p.situacao);
      if (pagina > 1) q.set("pagina", String(pagina));
      const res = await fetch(`/api/admin/empresas?${q.toString()}`);
      if (!res.ok) throw new Error(`empresas: ${res.status}`);
      const corpo = (await res.json()) as { itens?: EmpresaItem[]; total?: number };
      return { itens: corpo.itens ?? [], total: corpo.total ?? 0 };
    },
  };
}

/** Busca por nome igual em espírito ao SQL (sem acento, sem caixa). */
export function casaNome(nome: string, busca: string): boolean {
  const q = normalizar(busca.trim());
  return q === "" || normalizar(nome).includes(q);
}

/** Ordem do SQL: nome, depois id. */
function antes(a: EmpresaItem, b: EmpresaItem): number {
  if (a.nome !== b.nome) return a.nome < b.nome ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Preview `/design/clientes`: a mesma ordem, a mesma busca e o mesmo filtro sobre a memória. */
export function fonteEmpresasDaMemoria(todas: EmpresaItem[]): FonteEmpresas {
  const ordenadas = [...todas].sort(antes);
  return {
    async pagina(p, pagina) {
      const lista = ordenadas.filter(
        (e) => casaNome(e.nome, p.busca) && (!p.situacao || situacaoNoFiltro(e.situacao.chave, p.situacao))
      );
      return { itens: lista.slice((pagina - 1) * PAGINA_EMPRESAS, pagina * PAGINA_EMPRESAS), total: lista.length };
    },
  };
}

/**
 * O teto que a pessoa digitou, SEMPRE em milhões de tokens ("10", "2,5", "2.5"),
 * vira tokens inteiros, ou `null` para "usar o padrão" (campo vazio). Inválido
 * (zero, negativo, texto) devolve `undefined`. Limite superior de 1 bilhão
 * (1.000 milhões): acima disso é erro de digitação.
 */
export const LIMITE_MAXIMO_TOKENS = 1_000_000_000;

export function limiteDigitado(texto: string): number | null | undefined {
  const t = texto.trim();
  if (t === "") return null;
  // Vírgula OU ponto é a casa decimal ("2,5" e "2.5" são 2,5 milhões), nunca
  // separador de milhar: "0.5" era 5 milhões na primeira versão.
  if (!/^\d+([.,]\d+)?$/.test(t)) return undefined;
  const tokens = Math.round(Number(t.replace(",", ".")) * 1_000_000);
  if (!Number.isFinite(tokens) || tokens < 1 || tokens > LIMITE_MAXIMO_TOKENS) return undefined;
  return tokens;
}

/** Valida o corpo da rota: inteiro positivo até o máximo, ou null (o padrão). */
export function limiteValido(v: unknown): v is number | null {
  return (
    v === null ||
    (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= LIMITE_MAXIMO_TOKENS)
  );
}
