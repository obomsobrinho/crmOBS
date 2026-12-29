import type { Intervalo, PedidoDoResumo } from "@/lib/financeiro-periodo";
import type { DonoDosPagamentos, FiltroDeParcelas, SituacaoDeDespesa } from "./fonte";

/**
 * Query keys of the Financeiro (docs/plano-dados-e-estado.md, 2.5): `[area, entity, kind, params?]`.
 * The notices number comes from the session and is not part of the key. After any write, invalidate
 * `tudo` or the prefix of what changed.
 */
export const chavesDoFinanceiro = {
  tudo: ["financeiro"] as const,
  resumos: () => ["financeiro", "resumo"] as const,
  resumo: (p: PedidoDoResumo) => [...chavesDoFinanceiro.resumos(), p] as const,
  parcelas: () => ["financeiro", "parcelas", "lista"] as const,
  lista: (filtro: FiltroDeParcelas, busca: string, periodo?: Intervalo) =>
    [...chavesDoFinanceiro.parcelas(), { filtro, busca, de: periodo?.de, ate: periodo?.ate }] as const,
  recebidos: () => ["financeiro", "recebidos", "lista"] as const,
  recebidosDe: ({ de, ate }: Intervalo, busca: string) => [...chavesDoFinanceiro.recebidos(), { de, ate, busca }] as const,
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
  listaDeDespesas: (situacao: SituacaoDeDespesa, periodo?: Intervalo) =>
    [...chavesDoFinanceiro.despesas(), "lista", situacao, { de: periodo?.de, ate: periodo?.ate }] as const,
  buscaDeServicos: (busca: string) => ["financeiro", "servicos", "busca", busca] as const,
  servicos: (busca: string) => ["financeiro", "servicos", "lista", busca] as const,
  buscaDeContato: (busca: string) => ["financeiro", "busca", busca] as const,
  /** Writes, `[area, entity, action]`. */
  escrita: (entidade: string, acao: string) => ["financeiro", entidade, acao] as const,
};
