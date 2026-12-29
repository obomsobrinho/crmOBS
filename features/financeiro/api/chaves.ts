import type { DonoDosPagamentos, FiltroDeParcelas, SituacaoDeDespesa } from "./fonte";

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
  recebidos: () => ["financeiro", "recebidos", "lista"] as const,
  doMes: (mes: string, busca: string) => [...chavesDoFinanceiro.recebidos(), { mes, busca }] as const,
  historico: (cobrancaId: number) => ["financeiro", "historico", "lista", cobrancaId] as const,
  um: () => ["financeiro", "cobrancas", "detalhe"] as const,
  lancamento: (id: number) => [...chavesDoFinanceiro.um(), id] as const,
  lancamentos: () => ["financeiro", "cobrancas", "lista"] as const,
  doContato: (phone: string) => [...chavesDoFinanceiro.lancamentos(), phone] as const,
  pagamentos: (de: DonoDosPagamentos) => ["financeiro", "pagamentos", "lista", de] as const,
  resumoDoContato: (phone: string) => ["financeiro", "contato", "resumo", phone] as const,
  horarios: () => ["financeiro", "horarios"] as const,
  faltaLancar: () => [...chavesDoFinanceiro.horarios(), "lista"] as const,
  faltaLancarTotal: () => [...chavesDoFinanceiro.horarios(), "total"] as const,
  doHorario: (agendamentoId: number) => [...chavesDoFinanceiro.horarios(), "um", agendamentoId] as const,
  despesas: () => ["financeiro", "despesas"] as const,
  listaDeDespesas: (situacao: SituacaoDeDespesa) => [...chavesDoFinanceiro.despesas(), "lista", situacao] as const,
  buscaDeServicos: (busca: string) => ["financeiro", "servicos", "busca", busca] as const,
  servicos: (busca: string) => ["financeiro", "servicos", "lista", busca] as const,
  buscaDeContato: (busca: string) => ["financeiro", "busca", busca] as const,
  /** Writes, `[area, entity, action]`. */
  escrita: (entidade: string, acao: string) => ["financeiro", entidade, acao] as const,
};
