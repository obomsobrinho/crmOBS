import { useEffect, useState } from "react";
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryKey } from "@tanstack/react-query";
import type { Paginas } from "@/components/tabela";
import { PAGINA_FINANCEIRO, type SituacaoDoHorario } from "@/lib/financeiro";
import { pedidoDoResumo, type Intervalo, type PeriodoDoFinanceiro } from "@/lib/financeiro-periodo";
import { chavesDaAgenda } from "@/features/agenda/api/chaves";
import { chavesDeContatos } from "@/features/contatos/api/chaves";
import { agoraMs } from "@/lib/periodo";
import { chavesDoFinanceiro as chaves } from "../api/chaves";
import { comChave } from "../components/envio";
import type {
  Atendimento,
  DonoDosPagamentos,
  FiltroDeParcelas,
  FonteFinanceiro,
  Lancamento,
  LinhaDoTempo,
  Pagamento,
  Parcela,
  Pagina,
  Evento,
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

// `useFinanceiroNaUrl().paginas` keeps the page in the URL.
export type { Paginas };

/**
 * One numbered page of a table (`<Paginacao>`). The previous rows stay while another page or filter
 * loads (`isPlaceholderData`). A page past the end (its last row left) goes to the last existing one.
 */
function usePagina<T>(chave: QueryKey, ler: () => Promise<Pagina<T>>, { pagina, aoMudar }: Paginas, ativa = true) {
  const q = useQuery({
    enabled: ativa,
    queryKey: chave,
    queryFn: ler,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
  // Only a fresh answer of this very page says where the end is.
  const ultima = q.data && !q.isPlaceholderData && !q.isFetching ? Math.max(1, Math.ceil(q.data.total / PAGINA_FINANCEIRO)) : null;
  useEffect(() => {
    if (ativa && ultima !== null && pagina > ultima) aoMudar(ultima);
  }, [ativa, ultima, pagina, aoMudar]);
  return { ...q, itens: q.data?.itens ?? [], total: q.data?.total ?? 0 };
}

export function useParcelas(fonte: FonteFinanceiro, filtro: FiltroDeParcelas, busca: string, paginas: Paginas, periodo?: Intervalo, ativa = true) {
  const n = paginas.pagina;
  return usePagina(chaves.lista(filtro, busca, n, periodo), () => fonte.parcelas({ filtro, busca, periodo }, n), paginas, ativa);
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

/** The "Financeiro" block of the contact card; also how many installments are late, for the sheet. */
export function useAbertoDoContato(fonte: FonteFinanceiro, phone: string) {
  return useQuery({
    queryKey: chaves.abertoDoContato(phone),
    queryFn: () => fonte.abertoDoContato(phone),
    refetchOnMount: "always",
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

export function useServicos(fonte: FonteFinanceiro, busca: string, paginas: Paginas) {
  return usePagina(chaves.servicos(busca, paginas.pagina), () => fonte.servicos(busca, paginas.pagina), paginas);
}

export function useFaltaLancar(fonte: FonteFinanceiro, busca: string, paginas: Paginas, ativa = true) {
  return usePagina(chaves.faltaLancar(busca, paginas.pagina), () => fonte.faltaLancar(busca, paginas.pagina), paginas, ativa);
}

export function useFaltaLancarTotal(fonte: FonteFinanceiro, busca = "") {
  return useQuery({
    queryKey: chaves.faltaLancarTotal(busca),
    queryFn: () => fonte.faltaLancarTotal(busca),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
}

export function usePrevistos(fonte: FonteFinanceiro, busca: string, paginas: Paginas, ativa = true) {
  return usePagina(chaves.previstos(busca, paginas.pagina), () => fonte.previstos(busca, paginas.pagina), paginas, ativa);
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

export interface ParcelaDaPessoa {
  cobranca: Lancamento;
  parcela: Parcela;
}

/**
 * Every open installment of the contact, by due date. The charges come 10 at a time: older ones are
 * read until the installments in hand add up to `saldo`, the contact's whole open balance. With no
 * `saldo` (null: its read failed) every page is read; undefined is still on the way.
 */
export function useParcelasAbertas(fonte: FonteFinanceiro, phone: string, saldo: number | null | undefined) {
  const q = useLancamentos(fonte, phone);
  const abertas: ParcelaDaPessoa[] = q.itens
    .flatMap((cobranca) => cobranca.parcelas.filter((p) => p.saldo > 0).map((parcela) => ({ cobranca, parcela })))
    .sort((a, b) => a.parcela.vencimento.localeCompare(b.parcela.vencimento) || a.parcela.id - b.parcela.id);
  const falta = saldo === null || (saldo !== undefined && abertas.reduce((s, x) => s + x.parcela.saldo, 0) < saldo);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q;
  useEffect(() => {
    if (falta && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [falta, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);
  return { q, abertas, completa: !q.isPending && saldo !== undefined && !(falta && hasNextPage) };
}

/** `valor` as it was when `chave` began (null: never held): a list never moves, nor drops a row, under the form open in it. */
export function useCongelado<T>(valor: T, chave: number | null): T {
  const [guardado, setGuardado] = useState<{ chave: number; valor: T } | null>(null);
  if ((guardado?.chave ?? null) === chave) return guardado ? guardado.valor : valor;
  setGuardado(chave === null ? null : { chave, valor });
  return valor;
}

/** The appointments of the contact, read back at least to today (the ones to come are first). */
export function useHorariosDoContato(fonte: FonteFinanceiro, phone: string) {
  const q = useLinhaDoTempo(fonte, phone);
  const agora = agoraMs();
  const ultima = q.itens[q.itens.length - 1];
  const falta = !!ultima && Date.parse(ultima.em) > agora;
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q;
  useEffect(() => {
    if (falta && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [falta, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);
  return { horarios: q.itens.filter((l) => l.tipo === "horario"), agora };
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

export function useDespesas(fonte: FonteFinanceiro, situacao: SituacaoDeDespesa, paginas: Paginas, periodo?: Intervalo) {
  const n = paginas.pagina;
  return usePagina(chaves.listaDeDespesas(situacao, n, periodo), () => fonte.despesas({ situacao, periodo }, n), paginas);
}

/** Everything of the area gets stale after a write; only what is on screen rereads. */
export function useAtualizarFinanceiro() {
  const qc = useQueryClient();
  return () => {
    // "Em aberto" and "Com atraso" filter the Contatos list.
    void qc.invalidateQueries({ queryKey: chavesDeContatos.listas() });
    void qc.invalidateQueries({ queryKey: chavesDeContatos.contagens() });
    return qc.invalidateQueries({ queryKey: chaves.tudo });
  };
}

type Feed<T> = InfiniteData<{ itens: T[]; temMais: boolean }>;

const noFeed = <T>(dados: Feed<T>, fazer: (x: T) => T): Feed<T> => ({
  ...dados,
  pages: dados.pages.map((p) => ({ ...p, itens: p.itens.map(fazer) })),
});

/** A charge in the cache after the write: the appointment leaves it, and enters the one it was put in. */
function comAtendimento(c: Lancamento, v: PedidoDeHorario): Lancamento {
  const resto = c.atendimentos.filter((a) => a.id !== v.id || a.proprio);
  if (v.situacao !== "incluso" || c.id !== v.cobrancaId || !v.atendimento) {
    return resto.length === c.atendimentos.length ? c : { ...c, atendimentos: resto };
  }
  const atendimentos = [...resto, v.atendimento].sort((a, b) => a.inicio.localeCompare(b.inicio) || a.id - b.id);
  return { ...c, atendimentos };
}

/**
 * "Faltou", "Já incluso" (also "Incluir agendamento" and "Tirar" of a service) and undoing them,
 * optimistic: a refusal (offline included, `always` makes it fail at once) puts back what was there.
 * The "A confirmar" page on screen is NOT reread here: the row stays with "Desfazer" until the person
 * leaves. Charges, "Previstos" and the timeline are reread.
 */
export function useResolverHorario(fonte: FonteFinanceiro, aoRecusar: (erro: Error, v: PedidoDeHorario) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: chaves.escrita("horario", "resolver"),
    networkMode: "always",
    mutationFn: ({ id, situacao, cobrancaId }: PedidoDeHorario) =>
      comChave(`horario:${id}:${situacao}:${cobrancaId ?? ""}`, (chave) => fonte.resolverHorario(id, { chave, situacao, cobrancaId })),
    onMutate: async (v) => {
      const { id, situacao, cobrancaId } = v;
      const afetadas = [chaves.doHorario(id), chaves.linhasDoTempo(), chaves.lancamentos(), chaves.um()];
      await Promise.all(afetadas.map((queryKey) => qc.cancelQueries({ queryKey })));
      // Everything this write patches, as it was, to put back on a refusal.
      const antes = afetadas.flatMap((queryKey) => qc.getQueriesData({ queryKey }));
      qc.setQueryData(chaves.doHorario(id), { situacao, cobrancaId: null, inclusoEm: cobrancaId ?? null });
      // The row of the contact's timeline and the service change at the click too.
      qc.setQueriesData<Feed<LinhaDoTempo>>({ queryKey: chaves.linhasDoTempo() }, (dados) =>
        dados &&
        noFeed(dados, (l) =>
          l.tipo === "horario" && l.id === id
            ? { ...l, resposta: situacao, inclusoCobrancaId: cobrancaId ?? null, inclusoDescricao: v.descricao ?? null }
            : l
        )
      );
      qc.setQueriesData<Feed<Lancamento>>({ queryKey: chaves.lancamentos() }, (dados) => dados && noFeed(dados, (c) => comAtendimento(c, v)));
      qc.setQueriesData<Lancamento | null>({ queryKey: chaves.um() }, (c) => c && comAtendimento(c, v));
      return { antes };
    },
    onError: (e, v, ctx) => {
      for (const [chave, dados] of ctx?.antes ?? []) qc.setQueryData(chave, dados);
      aoRecusar(e, v);
    },
    onSettled: (_r, _e, v) => {
      for (const queryKey of [
        chaves.doHorario(v.id),
        chaves.linhasDoTempo(),
        chaves.lancamentos(),
        chaves.um(),
        chaves.faltaLancarTotais(),
        chaves.previstosListas(),
        chaves.previstosTotais(),
      ]) {
        void qc.invalidateQueries({ queryKey });
      }
      // Stale only: the answered row stays on screen, another page of it rereads when opened.
      void qc.invalidateQueries({ queryKey: chaves.faltaLancarListas(), refetchType: "none" });
    },
  });
}

export interface PedidoDeHorario {
  id: number;
  situacao: SituacaoDoHorario | null;
  /** With `incluso`. */
  cobrancaId?: number;
  /** What the row showed, for the screen to put back on a refusal. */
  antes?: SituacaoDoHorario | null;
  /** With `incluso`, optimistic only: the service's description and the appointment as it will show. */
  descricao?: string;
  atendimento?: Atendimento;
}

export function useRecebidos(fonte: FonteFinanceiro, periodo: Intervalo, busca: string, paginas: Paginas) {
  const n = paginas.pagina;
  return usePagina(chaves.recebidosDe(periodo, busca, n), () => fonte.recebidos({ periodo, busca }, n), paginas);
}

export function useHistorico(fonte: FonteFinanceiro, cobrancaId: number, ativa: boolean) {
  return usePaginas<Evento>(chaves.historico(cobrancaId), (d) => fonte.historico(cobrancaId, d), ativa);
}
