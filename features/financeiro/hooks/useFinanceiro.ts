import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import { PAGINA_FINANCEIRO, type SituacaoDoHorario } from "@/lib/financeiro";
import { pedidoDoResumo, type Intervalo, type PeriodoDoFinanceiro } from "@/lib/financeiro-periodo";
import { chavesDaAgenda } from "@/features/agenda/api/chaves";
import { chavesDoFinanceiro as chaves } from "../api/chaves";
import { comChave } from "../components/envio";
import type {
  Despesa,
  DonoDosPagamentos,
  FiltroDeParcelas,
  FonteFinanceiro,
  HorarioPendente,
  Lancamento,
  LinhaDeParcela,
  LinhaDoTempo,
  Pagamento,
  Servico,
  Evento,
  Recebido,
  SituacaoDeDespesa,
} from "../api/fonte";

// The Financeiro reads and the optimistic write (docs/plano-financeiro.md, section 8). No realtime:
// the focus return rereads.

/** One infinite keyset list, 10 at a time; `depois` is the last row. */
function usePaginas<T>(chave: QueryKey, ler: (depois: T | null) => Promise<T[]>, ativa = true, aoMontar?: "always") {
  const q = useInfiniteQuery({
    enabled: ativa,
    queryKey: chave,
    queryFn: async ({ pageParam }) => {
      const itens = await ler(pageParam as T | null);
      return { itens, temMais: itens.length === PAGINA_FINANCEIRO };
    },
    initialPageParam: null as T | null,
    getNextPageParam: (u) => (u.temMais ? (u.itens[u.itens.length - 1] ?? undefined) : undefined),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    refetchOnMount: aoMontar,
  });
  return { ...q, itens: q.data?.pages.flatMap((p) => p.itens) ?? [] };
}

export function useParcelas(fonte: FonteFinanceiro, filtro: FiltroDeParcelas, busca: string, ativa = true, periodo?: Intervalo) {
  return usePaginas<LinhaDeParcela>(chaves.lista(filtro, busca, periodo), (d) => fonte.parcelas({ filtro, busca, periodo }, d), ativa);
}

/** The numbers carry the period they are of: while another one loads, the old numbers keep their own label. */
export function useResumo(fonte: FonteFinanceiro, periodo: PeriodoDoFinanceiro, hoje: string) {
  const pedido = pedidoDoResumo(periodo, hoje);
  return useQuery({
    queryKey: chaves.resumo(pedido),
    queryFn: async () => ({ ...(await fonte.resumo(pedido)), pedido, periodo }),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
}

export function useLancamento(fonte: FonteFinanceiro, id: number | null) {
  return useQuery({
    enabled: id !== null,
    queryKey: chaves.lancamento(id ?? 0),
    queryFn: () => fonte.lancamento(id as number),
    // A dialog of money never starts from a cached answer.
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
}

export function useLancamentos(fonte: FonteFinanceiro, phone: string) {
  return usePaginas<Lancamento>(chaves.doContato(phone), (d) => fonte.lancamentos(phone, d));
}

export function usePagamentos(fonte: FonteFinanceiro, de: DonoDosPagamentos) {
  return usePaginas<Pagamento>(chaves.pagamentos(de), (d) => fonte.pagamentos(de, d));
}

export function useResumoDoContato(fonte: FonteFinanceiro, phone: string | null) {
  return useQuery({
    enabled: phone !== null,
    queryKey: chaves.resumoDoContato(phone ?? ""),
    queryFn: () => fonte.resumoDoContato(phone as string),
    refetchOnWindowFocus: true,
  });
}

/** Saved and agenda services for a name being typed. */
export function useBuscaDeServicos(fonte: FonteFinanceiro, busca: string, ativa = true) {
  return useQuery({
    enabled: ativa,
    queryKey: chaves.buscaDeServicos(busca),
    queryFn: () => fonte.buscarServicos(busca),
    placeholderData: keepPreviousData,
  });
}

export function useServicos(fonte: FonteFinanceiro, busca: string) {
  return usePaginas<Servico>(chaves.servicos(busca), (d) => fonte.servicos(busca, d));
}

export function useFaltaLancar(fonte: FonteFinanceiro, ativa: boolean, busca = "") {
  return usePaginas<HorarioPendente>(chaves.faltaLancar(busca), (d) => fonte.faltaLancar(busca, d), ativa);
}

export function useFaltaLancarTotal(fonte: FonteFinanceiro, busca = "") {
  return useQuery({
    queryKey: chaves.faltaLancarTotal(busca),
    queryFn: () => fonte.faltaLancarTotal(busca),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
}

export function usePrevistos(fonte: FonteFinanceiro, busca: string, ativa = true) {
  return usePaginas<HorarioPendente>(chaves.previstos(busca), (d) => fonte.previstos(busca, d), ativa);
}

export function usePrevistosTotal(fonte: FonteFinanceiro, busca: string, ativa = true) {
  return useQuery({
    enabled: ativa,
    queryKey: chaves.previstosTotal(busca),
    queryFn: () => fonte.previstosTotal(busca),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
}

export function useLinhaDoTempo(fonte: FonteFinanceiro, phone: string) {
  // No realtime here: opening the card or coming back to the tab rereads (an appointment changes elsewhere).
  return usePaginas<LinhaDoTempo>(chaves.linhaDoTempo(phone), (d) => fonte.linhaDoTempo(phone, d), true, "always");
}

export function useFormas(fonte: FonteFinanceiro) {
  return useQuery({ queryKey: chaves.formas(), queryFn: () => fonte.formas(), refetchOnWindowFocus: true });
}

/** After a service is created, edited or removed: the same table feeds the agenda screens. */
export function useAtualizarServicos() {
  const qc = useQueryClient();
  return () =>
    Promise.all([qc.invalidateQueries({ queryKey: chaves.tudo }), qc.invalidateQueries({ queryKey: chavesDaAgenda.tudo })]);
}

/** The suggested value of one appointment (SQL `financeiro_preco_do_horario`). */
export function usePrecoDoHorario(fonte: FonteFinanceiro, servicoId: number | null, servicoNome: string) {
  return useQuery({
    queryKey: chaves.precoDoHorario(servicoId, servicoNome),
    queryFn: () => fonte.precoDoHorario(servicoId, servicoNome),
  });
}

export function useDoHorario(fonte: FonteFinanceiro, agendamentoId: number) {
  return useQuery({ queryKey: chaves.doHorario(agendamentoId), queryFn: () => fonte.doHorario(agendamentoId) });
}

export function useDespesas(fonte: FonteFinanceiro, situacao: SituacaoDeDespesa, periodo?: Intervalo) {
  return usePaginas<Despesa>(chaves.listaDeDespesas(situacao, periodo), (d) => fonte.despesas({ situacao, periodo }, d));
}

/** Everything of the area gets stale after a write; only what is on screen rereads. */
export function useAtualizarFinanceiro() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: chaves.tudo });
}

/**
 * "Faltou", "Já incluso" and undoing them, optimistic: a refusal (offline included, `always` makes
 * it fail at once) puts back what was there. The list of appointments is NOT reread here: the row
 * stays with "Desfazer" until the person leaves the screen.
 */
export function useResolverHorario(fonte: FonteFinanceiro, aoRecusar: (erro: Error, v: PedidoDeHorario) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: chaves.escrita("horario", "resolver"),
    networkMode: "always",
    mutationFn: ({ id, situacao, cobrancaId }: PedidoDeHorario) =>
      comChave(`horario:${id}:${situacao}:${cobrancaId ?? ""}`, (chave) => fonte.resolverHorario(id, { chave, situacao, cobrancaId })),
    onMutate: async ({ id, situacao, cobrancaId }) => {
      await qc.cancelQueries({ queryKey: chaves.doHorario(id) });
      await qc.cancelQueries({ queryKey: chaves.linhasDoTempo() });
      const antes = qc.getQueryData(chaves.doHorario(id));
      qc.setQueryData(chaves.doHorario(id), { situacao, cobrancaId: null, inclusoEm: cobrancaId ?? null });
      // The row of the contact's timeline changes at the click too.
      const linhas = qc.getQueriesData<InfiniteData<{ itens: LinhaDoTempo[]; temMais: boolean }>>({ queryKey: chaves.linhasDoTempo() });
      for (const [chave, dados] of linhas) {
        if (!dados) continue;
        qc.setQueryData(chave, {
          ...dados,
          pages: dados.pages.map((p) => ({
            ...p,
            itens: p.itens.map((l) =>
              l.tipo === "horario" && l.id === id ? { ...l, resposta: situacao, inclusoCobrancaId: cobrancaId ?? null } : l
            ),
          })),
        });
      }
      return { antes, linhas };
    },
    onError: (e, v, ctx) => {
      if (ctx) qc.setQueryData(chaves.doHorario(v.id), ctx.antes);
      for (const [chave, dados] of ctx?.linhas ?? []) qc.setQueryData(chave, dados);
      aoRecusar(e, v);
    },
    onSettled: (_r, _e, v) => {
      void qc.invalidateQueries({ queryKey: chaves.faltaLancarTotais() });
      void qc.invalidateQueries({ queryKey: chaves.linhasDoTempo() });
      void qc.invalidateQueries({ queryKey: chaves.doHorario(v.id) });
    },
  });
}

/** `antes` is what the row showed, for the screen to put back on a refusal. */
export interface PedidoDeHorario {
  id: number;
  situacao: SituacaoDoHorario | null;
  /** With `incluso`. */
  cobrancaId?: number;
  antes?: SituacaoDoHorario | null;
}

export function useRecebidos(fonte: FonteFinanceiro, periodo: Intervalo, busca: string) {
  return usePaginas<Recebido>(chaves.recebidosDe(periodo, busca), (d) => fonte.recebidos({ periodo, busca }, d));
}

export function useHistorico(fonte: FonteFinanceiro, cobrancaId: number, ativa: boolean) {
  return usePaginas<Evento>(chaves.historico(cobrancaId), (d) => fonte.historico(cobrancaId, d), ativa);
}
