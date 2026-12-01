// QUEM PODE USAR CADA DOCUMENTO E MÍDIA (01/12/2026, docs/plano-agentes-por-campanha.md,
// seção 4.2; dono, D2). Módulo PURO (sem I/O): a regra existe uma vez aqui, e o SQL de
// `match_knowledge_chunks_do_agente` (migração 20261201182118) repete a mesma; as duas
// mudam juntas.
//
// - `todos_os_agentes` (default true, e tudo o que existia antes ficou assim): qualquer
//   agente da empresa usa.
// - false: só os agentes da tabela de ligação (`knowledge_documento_agentes`,
//   `agent_midia_agentes`). O agente padrão tem linha em `agentes` (`padrao = true`) e
//   entra na lista como qualquer outro; no turno ele é `agenteId = null`.

/** Um agente liberado na tabela de ligação, com a marca de padrão vinda pela chave. */
export interface AgenteLiberado {
  agenteId: string;
  padrao: boolean;
}

/**
 * O item pode ser usado pelo agente do turno? `agenteId` null = o padrão da empresa.
 * `todos` ausente ou nulo conta como true (linha anterior à coluna, catálogo de teste).
 */
export function liberadoParaOAgente(
  item: { todos: boolean | null | undefined; liberados: readonly AgenteLiberado[] },
  agenteId: string | null
): boolean {
  if (item.todos !== false) return true;
  return agenteId ? item.liberados.some((l) => l.agenteId === agenteId) : item.liberados.some((l) => l.padrao);
}

/** As ligações como o PostgREST devolve (`agent_midia_agentes(agente_id, agentes(padrao))`). */
export function liberadosDaLigacao(
  ligacoes: readonly { agente_id: string | null; agentes: { padrao: boolean | null } | null }[] | null | undefined
): AgenteLiberado[] {
  return (ligacoes ?? [])
    .filter((l): l is { agente_id: string; agentes: { padrao: boolean | null } | null } => typeof l.agente_id === "string")
    .map((l) => ({ agenteId: l.agente_id, padrao: l.agentes?.padrao === true }));
}

/** "Quem pode usar" na tela: `todos` ou só os agentes escolhidos (ids). */
export type QuemPodeUsar = { todos: true } | { todos: false; agentes: string[] };

/**
 * O que a rota grava, conferido contra os agentes da empresa (não arquivados): "só estes"
 * sem nenhum agente válido é recusado (o documento ficaria sem ninguém), nunca vira "todos".
 */
export function quemPodeUsarValido(
  pedido: QuemPodeUsar,
  agentesDaEmpresa: readonly string[]
): { ok: true; valor: QuemPodeUsar } | { ok: false; motivo: "nenhum" | "de_fora" } {
  if (pedido.todos) return { ok: true, valor: { todos: true } };
  const ids = [...new Set(pedido.agentes)];
  if (ids.length === 0) return { ok: false, motivo: "nenhum" };
  const daEmpresa = new Set(agentesDaEmpresa);
  if (ids.some((id) => !daEmpresa.has(id))) return { ok: false, motivo: "de_fora" };
  return { ok: true, valor: { todos: false, agentes: ids } };
}

/** As respostas de `definir_acesso_por_agente` (SQL) que não são "ok", em frases da tela. */
export const RESPOSTA_DO_ACESSO = {
  nao_encontrado: "Esse item não existe nesta empresa.",
  nenhum: "Escolha pelo menos um agente, ou Todos os agentes.",
  agente_invalido: "Um dos agentes escolhidos não existe mais. Abra de novo e escolha.",
} as const;

/** A frase da tela para uma recusa de `definir_acesso_por_agente`; null se a resposta não é da lista. */
export function fraseDoAcesso(resp: string | null | undefined): string | null {
  return resp && resp in RESPOSTA_DO_ACESSO ? RESPOSTA_DO_ACESSO[resp as keyof typeof RESPOSTA_DO_ACESSO] : null;
}

/** O resumo de "quem pode usar" numa linha da tela. */
export function resumoDoAcesso(acesso: QuemPodeUsar, agentes: readonly { id: string; nome: string }[]): string {
  if (acesso.todos) return "Todos os agentes";
  const nomes = acesso.agentes.map((id) => agentes.find((a) => a.id === id)?.nome).filter((n): n is string => !!n);
  if (nomes.length === 0) return "Nenhum agente";
  return nomes.length <= 2 ? `Só ${nomes.join(" e ")}` : `Só ${nomes[0]} e mais ${nomes.length - 1}`;
}

/** A ligação lida do banco vira o "quem pode usar" da tela. */
export function acessoDaLinha(todos: boolean | null | undefined, ligacoes: readonly { agente_id: string | null }[] | null | undefined): QuemPodeUsar {
  if (todos !== false) return { todos: true };
  return { todos: false, agentes: (ligacoes ?? []).map((l) => l.agente_id).filter((v): v is string => typeof v === "string") };
}
