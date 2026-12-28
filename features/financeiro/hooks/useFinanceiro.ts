import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { PAGINA_FINANCEIRO, type Distribuicao, type SituacaoDoHorario } from "@/lib/financeiro";
import { remendarLinha, tirarDaPagina } from "@/lib/query/cache";
import { opcoesDeTirar } from "@/lib/query/escrita";
import { chavesDoFinanceiro as chaves } from "../api/chaves";
import type {
  Despesa,
  DonoDosPagamentos,
  FiltroDeParcelas,
  FonteFinanceiro,
  Lancamento,
  LinhaDeParcela,
  Pagamento,
  Servico,
  Recebimento,
  SituacaoDeDespesa,
} from "../api/fonte";

// The Financeiro reads and the optimistic writes (docs/plano-financeiro.md, section 8). No realtime:
// the focus return rereads.

/** One infinite keyset list, 10 at a time; `depois` is the last row. */
function usePaginas<T>(chave: QueryKey, ler: (depois: T | null) => Promise<T[]>, ativa = true) {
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
  });
  return { ...q, itens: q.data?.pages.flatMap((p) => p.itens) ?? [] };
}

export function useParcelas(fonte: FonteFinanceiro, filtro: FiltroDeParcelas, busca: string, ativa = true) {
  return usePaginas<LinhaDeParcela>(chaves.lista(filtro, busca), (d) => fonte.parcelas({ filtro, busca }, d), ativa);
}

export function useResumo(fonte: FonteFinanceiro, mes: string, ativa: boolean) {
  return useQuery({
    enabled: ativa,
    queryKey: chaves.resumo(mes),
    queryFn: () => fonte.resumo(mes),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
}

export function useLancamento(fonte: FonteFinanceiro, id: number | null) {
  return useQuery({
    enabled: id !== null,
    queryKey: chaves.lancamento(id ?? 0),
    queryFn: () => fonte.lancamento(id as number),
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

export function useFaltaLancar(fonte: FonteFinanceiro, ativa: boolean) {
  return usePaginas(chaves.faltaLancar(), (d: Parameters<FonteFinanceiro["faltaLancar"]>[0]) => fonte.faltaLancar(d), ativa);
}

export function useFaltaLancarTotal(fonte: FonteFinanceiro) {
  return useQuery({ queryKey: chaves.faltaLancarTotal(), queryFn: () => fonte.faltaLancarTotal(), refetchOnWindowFocus: true });
}

export function useDoHorario(fonte: FonteFinanceiro, agendamentoId: number) {
  return useQuery({ queryKey: chaves.doHorario(agendamentoId), queryFn: () => fonte.doHorario(agendamentoId) });
}

export function useDespesas(fonte: FonteFinanceiro, situacao: SituacaoDeDespesa, ativa: boolean) {
  return usePaginas<Despesa>(chaves.listaDeDespesas(situacao), (d) => fonte.despesas(situacao, d), ativa);
}

/** Everything of the area gets stale after a write; only what is on screen rereads. */
export function useAtualizarFinanceiro() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: chaves.tudo });
}

export type PedidoDeRecebimento = Recebimento & { cobrancaId: number; partes: Distribuicao["partes"] };

/** "Registrar pagamento", optimistic: the balances drop at the click; a refusal rereads and says why. */
export function useReceber(fonte: FonteFinanceiro, aoRecusar: (erro: Error) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: chaves.escrita("parcela", "receber"),
    mutationFn: ({ cobrancaId, partes, ...r }: PedidoDeRecebimento) => {
      void partes;
      return fonte.receber(cobrancaId, r);
    },
    onMutate: async (p) => {
      await qc.cancelQueries({ queryKey: chaves.tudo });
      for (const { parcela, valor } of p.partes) {
        const resta = parcela.saldo - valor;
        for (const [chave] of qc.getQueriesData({ queryKey: chaves.parcelas() })) {
          const { filtro } = chave[chave.length - 1] as { filtro: FiltroDeParcelas };
          if (filtro === "pagas") continue;
          qc.setQueryData(
            chave,
            resta === 0
              ? tirarDaPagina<LinhaDeParcela>(parcela.id)
              : remendarLinha<LinhaDeParcela>(parcela.id, (l) => ({ ...l, saldo: resta, pago: l.pago + valor }))
          );
        }
      }
      const pago = (c: Lancamento): Lancamento => {
        const parcelas = c.parcelas.map((x) => {
          const parte = p.partes.find((y) => y.parcela.id === x.id);
          return parte ? { ...x, saldo: x.saldo - parte.valor, pago: x.pago + parte.valor } : x;
        });
        const total = p.partes.reduce((s, y) => s + y.valor, 0);
        return { ...c, parcelas, pago: c.pago + total, saldo: c.saldo - total };
      };
      qc.setQueryData<Lancamento | null>(chaves.lancamento(p.cobrancaId), (c) => (c ? pago(c) : c));
      qc.setQueriesData({ queryKey: chaves.lancamentos() }, remendarLinha<Lancamento>(p.cobrancaId, pago));
    },
    onError: aoRecusar,
    onSettled: () => void qc.invalidateQueries({ queryKey: chaves.tudo }),
  });
}

/**
 * "Faltou", "Sem cobrança" and undoing them. The list of "Falta lançar" is NOT reread here: the row
 * stays with "Desfazer" until the person leaves the screen.
 */
export function useResolverHorario(fonte: FonteFinanceiro, aoRecusar: (erro: Error, id: number) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: chaves.escrita("horario", "resolver"),
    mutationFn: ({ id, situacao, chave }: { id: number; situacao: SituacaoDoHorario | null; chave: string }) =>
      fonte.resolverHorario(id, { chave, situacao }),
    onMutate: ({ id, situacao }) => {
      qc.setQueryData(chaves.doHorario(id), { situacao, cobrancaId: null });
    },
    onError: (e, v) => aoRecusar(e, v.id),
    onSettled: (_r, _e, v) => {
      void qc.invalidateQueries({ queryKey: chaves.faltaLancarTotal() });
      void qc.invalidateQueries({ queryKey: chaves.doHorario(v.id) });
    },
  });
}

/** "Paguei": the bill leaves the open list at the click. */
export function usePagarDespesa(fonte: FonteFinanceiro, aoRecusar: (erro: Error) => void) {
  const qc = useQueryClient();
  const base = opcoesDeTirar<number>({
    qc,
    listas: chaves.listaDeDespesas("a_pagar"),
    entidade: ["financeiro", "despesa"],
    acao: "pagar",
    executar: (id) => fonte.mudarDespesa(id, { acao: "pagar", chave: crypto.randomUUID() }),
  });
  return useMutation({
    ...base,
    onError: aoRecusar,
    onSettled: (...a) => {
      base.onSettled?.(...a);
      void qc.invalidateQueries({ queryKey: chaves.resumos() });
      void qc.invalidateQueries({ queryKey: chaves.listaDeDespesas("pagas") });
    },
  });
}
