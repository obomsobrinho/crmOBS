import type { FiltroDeParcelas, SituacaoDeDespesa } from "./fonte";

/**
 * Query keys of the Financeiro (docs/plano-dados-e-estado.md, 2.5): `[area, entity, kind, params?]`.
 * The notices number comes from the session and is not part of the key. After any write, invalidate
 * `tudo` or the prefix of what changed.
 */
export const chavesDoFinanceiro = {
  tudo: ["financeiro"] as const,
  resumos: () => ["financeiro", "resumo"] as const,
  resumo: (mes: string) => [...chavesDoFinanceiro.resumos(), mes] as const,
  parcelas: () => ["financeiro", "parcelas", "lista"] as const,
  lista: (filtro: FiltroDeParcelas, busca: string) => [...chavesDoFinanceiro.parcelas(), { filtro, busca }] as const,
  cobrancas: () => ["financeiro", "cobrancas"] as const,
  cobranca: (id: number) => [...chavesDoFinanceiro.cobrancas(), "detalhe", id] as const,
  historia: (id: number) => [...chavesDoFinanceiro.cobrancas(), "historia", id] as const,
  contatos: () => ["financeiro", "contato"] as const,
  doContato: (phone: string) => [...chavesDoFinanceiro.contatos(), "lista", phone] as const,
  resumoDoContato: (phone: string) => [...chavesDoFinanceiro.contatos(), "resumo", phone] as const,
  horarios: () => ["financeiro", "horarios"] as const,
  faltaLancar: () => [...chavesDoFinanceiro.horarios(), "lista"] as const,
  faltaLancarTotal: () => [...chavesDoFinanceiro.horarios(), "total"] as const,
  doHorario: (agendamentoId: number) => [...chavesDoFinanceiro.horarios(), "um", agendamentoId] as const,
  despesas: () => ["financeiro", "despesas"] as const,
  listaDeDespesas: (situacao: SituacaoDeDespesa) => [...chavesDoFinanceiro.despesas(), "lista", situacao] as const,
  precos: () => ["financeiro", "precos"] as const,
  buscaDeContato: (busca: string) => ["financeiro", "busca", busca] as const,
  /** Writes, `[area, entity, action]`. */
  escrita: (entidade: string, acao: string) => ["financeiro", entidade, acao] as const,
};
