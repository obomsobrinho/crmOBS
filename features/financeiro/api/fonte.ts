import type { Supa } from "@/lib/supabase/tipos";
import { chamarApi, comCorpo } from "@/lib/query/api";
import { ErroDaApi, FRASE_SEM_RESPOSTA } from "@/lib/query/erro";
import {
  PAGINA_FINANCEIRO,
  type Forma,
  type ParcelaNova,
  type SituacaoDoExito,
  type SituacaoDoHorario,
  type TipoDeComprovante,
  type TipoDeParcela,
} from "@/lib/financeiro";

// The ONE door of the Financeiro screens to the data (docs/plano-financeiro.md, section 8). Reads go
// to the database with the person's session (RLS plus an explicit company); writes go to
// `app/api/financeiro/**` and throw `ErroDaApi`. Every write takes `chave`, a uuid the dialog makes
// when it OPENS and keeps for its retries. Lists are keyset pages: pass the last row as `depois`.
// Money is cents, dates `AAAA-MM-DD`, instants ISO. The preview's memory implementation is written
// against this interface.

export type FiltroDeParcelas = "atrasadas" | "a_vencer" | "pagas";
export type SituacaoDeDespesa = "a_pagar" | "pagas";

export interface LinhaDeParcela {
  id: number;
  cobrancaId: number;
  numero: number;
  tipo: TipoDeParcela;
  /** "2 de 3": position and count among the installments of the same kind of the charge. */
  ordem: number;
  ordemTotal: number;
  vencimento: string;
  valor: number;
  desconto: number;
  renegociado: number;
  pago: number;
  saldo: number;
  quitadaEm: string | null;
  /** Null when the contact was deleted. */
  phone: string | null;
  contatoNome: string | null;
  descricao: string;
  referencia: string | null;
  agendamentoId: number | null;
}

export interface Parcela {
  id: number;
  numero: number;
  tipo: TipoDeParcela;
  vencimento: string;
  valor: number;
  desconto: number;
  renegociado: number;
  pago: number;
  saldo: number;
  quitadaEm: string | null;
  canceladaEm: string | null;
}

export interface Pagamento {
  id: number;
  parcelaId: number;
  /** Rows of one receipt of money share it; undo takes it. */
  recebimentoId: string;
  valor: number;
  pagoEm: string;
  forma: Forma;
  observacao: string | null;
  temComprovante: boolean;
  registradoPor: string | null;
  estornadoEm: string | null;
  motivoEstorno: string | null;
}

export interface Cobranca {
  id: number;
  phone: string | null;
  contatoNome: string | null;
  descricao: string;
  referencia: string | null;
  agendamentoId: number | null;
  mensalValor: number | null;
  mensalDia: number | null;
  mensalAte: string | null;
  mensalSemFim: boolean;
  exitoPercentual: number | null;
  exitoBase: number | null;
  exitoSituacao: SituacaoDoExito | null;
  criadaEm: string;
  canceladaEm: string | null;
  motivoCancelamento: string | null;
  anonimizadaEm: string | null;
}

export interface CobrancaCompleta {
  cobranca: Cobranca;
  parcelas: Parcela[];
  pagamentos: Pagamento[];
}

export interface CobrancaDoContato {
  id: number;
  descricao: string;
  referencia: string | null;
  criadaEm: string;
  canceladaEm: string | null;
  exitoPercentual: number | null;
  exitoSituacao: SituacaoDoExito | null;
  mensalValor: number | null;
  mensalSemFim: boolean;
  mensalAte: string | null;
  total: number;
  pago: number;
  saldo: number;
  atrasado: number;
}

export interface Resumo {
  entrou: number;
  aReceber: number;
  atrasado: number;
  contasPagas: number;
  contasAPagar: number;
  sobra: number;
}

export interface Evento {
  id: number;
  acao: string;
  porNome: string | null;
  criadoEm: string;
  /** Ids, cents, dates and kinds only. */
  detalhe: unknown;
}

export interface HorarioPendente {
  id: number;
  phone: string;
  nomeDoAgendamento: string | null;
  displayName: string | null;
  nomeWpp: string | null;
  servicoId: number | null;
  servicoNome: string;
  inicio: string;
  fim: string;
  /** Suggested value of the service, null = the field starts empty. */
  preco: number | null;
}

/** What the agenda detail shows for a past appointment: at most one of the two is set. */
export interface ResultadoDoHorario {
  situacao: SituacaoDoHorario | null;
  cobrancaId: number | null;
}

export interface Despesa {
  id: number;
  descricao: string;
  valor: number;
  vencimento: string;
  pagoEm: string | null;
}

export interface NovaCobranca {
  chave: string;
  phone?: string;
  agendamentoId?: number;
  descricao: string;
  referencia?: string | null;
  total?: number;
  parcelas?: ParcelaNova[];
  mensal?: { valor: number; primeiroVencimento: string; meses: number | null } | null;
  exitoPercentual?: number | null;
}

export interface Recebimento {
  chave: string;
  valor: number;
  forma: Forma;
  pagoEm?: string;
  observacao?: string | null;
  parcelaId?: number;
}

export interface ResultadoDoRecebimento {
  recebimentoId: string;
  partes: { pagamentoId: number; parcelaId: number; numero: number; valor: number }[];
}

export type MudancaDeDespesa =
  | { acao: "editar"; chave: string; descricao: string; valor: number; vencimento: string }
  | { acao: "pagar"; chave: string; pagoEm?: string }
  | { acao: "desfazer"; chave: string }
  | { acao: "cancelar"; chave: string };

export interface FonteFinanceiro {
  /** Owner only (the database refuses anyone else). `mes` is `AAAA-MM`. */
  resumo(mes: string): Promise<Resumo>;
  parcelas(p: { filtro: FiltroDeParcelas; busca: string }, depois: LinhaDeParcela | null, n?: number): Promise<LinhaDeParcela[]>;
  cobranca(id: number): Promise<CobrancaCompleta | null>;
  /** Owner only (RLS returns nothing to others). Newest first. */
  historia(cobrancaId: number, depois: Evento | null, n?: number): Promise<Evento[]>;
  cobrancasDoContato(phone: string, depois: CobrancaDoContato | null, n?: number): Promise<CobrancaDoContato[]>;
  resumoDoContato(phone: string): Promise<{ aberto: number; atrasado: number }>;
  faltaLancar(depois: HorarioPendente | null, n?: number): Promise<HorarioPendente[]>;
  /** Counts up to 100 ("99+"). */
  faltaLancarTotal(): Promise<number>;
  doHorario(agendamentoId: number): Promise<ResultadoDoHorario>;
  despesas(situacao: SituacaoDeDespesa, depois: Despesa | null, n?: number): Promise<Despesa[]>;
  /** The suggested price of each active service, by id (service settings and "Lançar valor"). */
  precosDosServicos(): Promise<Record<number, number | null>>;

  criar(c: NovaCobranca): Promise<{ cobrancaId: number; parcelaIds: number[] }>;
  receber(cobrancaId: number, r: Recebimento): Promise<ResultadoDoRecebimento>;
  estornar(cobrancaId: number, p: { chave: string; recebimentoId: string; motivo: string }): Promise<unknown>;
  descontar(cobrancaId: number, p: { chave: string; parcelaId: number; valor: number; motivo: string }): Promise<unknown>;
  renegociar(cobrancaId: number, p: { chave: string; parcelas: { vencimento: string; valor: number }[] }): Promise<unknown>;
  cancelar(cobrancaId: number, p: { chave: string; motivo: string }): Promise<unknown>;
  /** `base: null` is "Encerrar sem êxito". */
  definirExito(cobrancaId: number, p: { chave: string; base: number | null; vencimento?: string }): Promise<unknown>;
  encerrarMensal(cobrancaId: number, p: { chave: string; aPartir: string }): Promise<unknown>;
  /** `situacao: null` undoes "Faltou" or "Sem cobrança". */
  resolverHorario(agendamentoId: number, p: { chave: string; situacao: SituacaoDoHorario | null }): Promise<unknown>;
  criarDespesa(p: { chave: string; descricao: string; valor: number; vencimento: string }): Promise<{ despesaId: number }>;
  mudarDespesa(id: number, m: MudancaDeDespesa): Promise<unknown>;
  anexarComprovante(pagamentoId: number, arquivo: File, chave: string): Promise<void>;
  /** A link valid for 60 seconds. */
  abrirComprovante(pagamentoId: number): Promise<string>;
}

/** A refused read throws like a route, so the query client treats both alike. */
function falhou(erro: { message: string; code?: string } | null): void {
  if (!erro) return;
  const status = erro.message.includes("sem_permissao") || erro.code === "42501" ? 403 : erro.code === "PGRST301" ? 401 : 500;
  throw new ErroDaApi(status, status === 403 ? "Só o dono vê os totais da empresa." : FRASE_SEM_RESPOSTA, erro.message);
}

const COLUNAS_DA_COBRANCA =
  "id, phone, contato_nome, descricao, referencia, agendamento_id, mensal_valor, mensal_dia, mensal_ate, mensal_sem_fim, exito_percentual, exito_base, exito_situacao, created_at, cancelada_em, motivo_cancelamento, anonimizada_em";
const COLUNAS_DA_PARCELA = "id, numero, tipo, vencimento, valor, desconto, renegociado, pago, saldo, quitada_em, cancelada_em";
const COLUNAS_DO_PAGAMENTO =
  "id, parcela_id, recebimento_id, valor, pago_em, forma, observacao, comprovante_path, registrado_por, estornado_em, motivo_estorno";
/** A charge never has more installments or payments than this on screen (monthly ones add 12 a year). */
const TETO_DA_COBRANCA = 500;

/**
 * `fora` = digit spellings of the notices number (`foraDaLista`, lib/inbox-lista.ts). `api` is
 * injectable only so a test can see the requests.
 */
export function fonteDoBancoFinanceiro(supabase: Supa, clientId: string, fora: string[] = [], api = chamarApi): FonteFinanceiro {
  const post = <T>(url: string, corpo: unknown, metodo: "POST" | "PATCH" = "POST") =>
    api<T>(`/api/financeiro${url}`, comCorpo(metodo, corpo));
  const naCobranca = <T>(id: number, acao: string, corpo: unknown) => post<T>(`/cobrancas/${id}/${acao}`, corpo);

  return {
    async resumo(mes) {
      const { data, error } = await supabase.rpc("financeiro_resumo", { p_client_id: clientId, p_mes: `${mes}-01` });
      falhou(error);
      const r = data?.[0];
      return {
        entrou: r?.entrou ?? 0,
        aReceber: r?.a_receber ?? 0,
        atrasado: r?.atrasado ?? 0,
        contasPagas: r?.contas_pagas ?? 0,
        contasAPagar: r?.contas_a_pagar ?? 0,
        sobra: r?.sobra ?? 0,
      };
    },
    async parcelas({ filtro, busca }, depois, n = PAGINA_FINANCEIRO) {
      const pagas = filtro === "pagas";
      const { data, error } = await supabase.rpc("financeiro_parcelas_pagina", {
        p_client_id: clientId,
        p_filtro: filtro,
        p_busca: busca.trim() || null,
        p_fora: fora,
        p_cursor_data: depois && !pagas ? depois.vencimento : null,
        p_cursor_em: depois && pagas ? depois.quitadaEm : null,
        p_cursor_id: depois?.id ?? null,
        p_limite: n,
      });
      falhou(error);
      return (data ?? []).map((l) => ({
        id: l.id,
        cobrancaId: l.cobranca_id,
        numero: l.numero,
        tipo: l.tipo as TipoDeParcela,
        ordem: l.ordem,
        ordemTotal: l.ordem_total,
        vencimento: l.vencimento,
        valor: l.valor,
        desconto: l.desconto,
        renegociado: l.renegociado,
        pago: l.pago,
        saldo: l.saldo,
        quitadaEm: l.quitada_em,
        phone: l.phone,
        contatoNome: l.contato_nome,
        descricao: l.descricao,
        referencia: l.referencia,
        agendamentoId: l.agendamento_id,
      }));
    },
    async cobranca(id) {
      const [c, ps, gs] = await Promise.all([
        supabase.from("financeiro_cobrancas").select(COLUNAS_DA_COBRANCA).eq("client_id", clientId).eq("id", id).maybeSingle(),
        supabase.from("financeiro_parcelas").select(COLUNAS_DA_PARCELA).eq("client_id", clientId).eq("cobranca_id", id)
          .order("vencimento").order("numero").limit(TETO_DA_COBRANCA),
        supabase.from("financeiro_pagamentos").select(COLUNAS_DO_PAGAMENTO).eq("client_id", clientId).eq("cobranca_id", id)
          .order("id").limit(TETO_DA_COBRANCA),
      ]);
      falhou(c.error);
      falhou(ps.error);
      falhou(gs.error);
      const x = c.data;
      if (!x) return null;
      return {
        cobranca: {
          id: x.id,
          phone: x.phone,
          contatoNome: x.contato_nome,
          descricao: x.descricao,
          referencia: x.referencia,
          agendamentoId: x.agendamento_id,
          mensalValor: x.mensal_valor,
          mensalDia: x.mensal_dia,
          mensalAte: x.mensal_ate,
          mensalSemFim: x.mensal_sem_fim,
          exitoPercentual: x.exito_percentual,
          exitoBase: x.exito_base,
          exitoSituacao: x.exito_situacao as SituacaoDoExito | null,
          criadaEm: x.created_at,
          canceladaEm: x.cancelada_em,
          motivoCancelamento: x.motivo_cancelamento,
          anonimizadaEm: x.anonimizada_em,
        },
        parcelas: (ps.data ?? []).map((p) => ({
          id: p.id,
          numero: p.numero,
          tipo: p.tipo as TipoDeParcela,
          vencimento: p.vencimento,
          valor: p.valor,
          desconto: p.desconto,
          renegociado: p.renegociado,
          pago: p.pago,
          saldo: p.saldo,
          quitadaEm: p.quitada_em,
          canceladaEm: p.cancelada_em,
        })),
        pagamentos: (gs.data ?? []).map((g) => ({
          id: g.id,
          parcelaId: g.parcela_id,
          recebimentoId: g.recebimento_id,
          valor: g.valor,
          pagoEm: g.pago_em,
          forma: g.forma as Forma,
          observacao: g.observacao,
          temComprovante: g.comprovante_path !== null,
          registradoPor: g.registrado_por,
          estornadoEm: g.estornado_em,
          motivoEstorno: g.motivo_estorno,
        })),
      };
    },
    async historia(cobrancaId, depois, n = PAGINA_FINANCEIRO) {
      let q = supabase.from("financeiro_eventos").select("id, acao, por_nome, created_at, detalhe")
        .eq("client_id", clientId).eq("entidade", "cobranca").eq("entidade_id", cobrancaId);
      if (depois) q = q.lt("id", depois.id);
      const { data, error } = await q.order("id", { ascending: false }).limit(n);
      falhou(error);
      return (data ?? []).map((e) => ({ id: e.id, acao: e.acao, porNome: e.por_nome, criadoEm: e.created_at, detalhe: e.detalhe }));
    },
    async cobrancasDoContato(phone, depois, n = PAGINA_FINANCEIRO) {
      const { data, error } = await supabase.rpc("financeiro_cobrancas_do_contato", {
        p_client_id: clientId,
        p_phone: phone,
        p_cursor_id: depois?.id ?? null,
        p_limite: n,
      });
      falhou(error);
      return (data ?? []).map((c) => ({
        id: c.id,
        descricao: c.descricao,
        referencia: c.referencia,
        criadaEm: c.created_at,
        canceladaEm: c.cancelada_em,
        exitoPercentual: c.exito_percentual,
        exitoSituacao: c.exito_situacao as SituacaoDoExito | null,
        mensalValor: c.mensal_valor,
        mensalSemFim: c.mensal_sem_fim,
        mensalAte: c.mensal_ate,
        total: c.total,
        pago: c.pago,
        saldo: c.saldo,
        atrasado: c.atrasado,
      }));
    },
    async resumoDoContato(phone) {
      const { data, error } = await supabase.rpc("financeiro_contato_resumo", { p_client_id: clientId, p_phone: phone });
      falhou(error);
      return { aberto: data?.[0]?.aberto ?? 0, atrasado: data?.[0]?.atrasado ?? 0 };
    },
    async faltaLancar(depois, n = PAGINA_FINANCEIRO) {
      const { data, error } = await supabase.rpc("financeiro_falta_lancar", {
        p_client_id: clientId,
        p_fora: fora,
        p_cursor_em: depois?.inicio ?? null,
        p_cursor_id: depois?.id ?? null,
        p_limite: n,
      });
      falhou(error);
      return (data ?? []).map((h) => ({
        id: h.id,
        phone: h.phone,
        nomeDoAgendamento: h.nome,
        displayName: h.display_name,
        nomeWpp: h.nomewpp,
        servicoId: h.servico_id,
        servicoNome: h.servico_nome,
        inicio: h.inicio,
        fim: h.fim,
        preco: h.preco,
      }));
    },
    async faltaLancarTotal() {
      const { data, error } = await supabase.rpc("financeiro_falta_lancar_total", { p_client_id: clientId, p_fora: fora });
      falhou(error);
      return data ?? 0;
    },
    async doHorario(agendamentoId) {
      const [h, c] = await Promise.all([
        supabase.from("financeiro_horarios").select("situacao").eq("client_id", clientId).eq("agendamento_id", agendamentoId).maybeSingle(),
        supabase.from("financeiro_cobrancas").select("id").eq("client_id", clientId).eq("agendamento_id", agendamentoId)
          .is("cancelada_em", null).maybeSingle(),
      ]);
      falhou(h.error);
      falhou(c.error);
      return { situacao: (h.data?.situacao as SituacaoDoHorario | undefined) ?? null, cobrancaId: c.data?.id ?? null };
    },
    async despesas(situacao, depois, n = PAGINA_FINANCEIRO) {
      const { data, error } = await supabase.rpc("financeiro_despesas_pagina", {
        p_client_id: clientId,
        p_situacao: situacao,
        p_cursor_data: depois ? (situacao === "pagas" ? depois.pagoEm : depois.vencimento) : null,
        p_cursor_id: depois?.id ?? null,
        p_limite: n,
      });
      falhou(error);
      return (data ?? []).map((d) => ({
        id: d.id,
        descricao: d.descricao,
        valor: d.valor,
        vencimento: d.vencimento,
        pagoEm: d.pago_em,
      }));
    },
    async precosDosServicos() {
      // At most 20 active services (the agenda config route).
      const { data, error } = await supabase.from("agenda_servicos").select("id, preco").eq("client_id", clientId).eq("ativo", true).limit(20);
      falhou(error);
      return Object.fromEntries((data ?? []).map((s) => [s.id, s.preco]));
    },

    criar: (c) => post("/cobrancas", c),
    receber: (id, r) => naCobranca(id, "receber", r),
    estornar: (id, p) => naCobranca(id, "estornar", p),
    descontar: (id, p) => naCobranca(id, "descontar", p),
    renegociar: (id, p) => naCobranca(id, "renegociar", p),
    cancelar: (id, p) => naCobranca(id, "cancelar", p),
    definirExito: (id, p) => naCobranca(id, "exito", p),
    encerrarMensal: (id, p) => naCobranca(id, "encerrar-mensal", p),
    resolverHorario: (id, p) => post(`/horarios/${id}`, p),
    criarDespesa: (p) => post("/despesas", p),
    mudarDespesa: (id, m) => post(`/despesas/${id}`, m, "PATCH"),
    async anexarComprovante(pagamentoId, arquivo, chave) {
      const base = `/pagamentos/${pagamentoId}/comprovante`;
      const envio = await post<{ bucket: string; caminho: string; token: string }>(`${base}/envio`, {
        tipo: arquivo.type as TipoDeComprovante,
        tamanho: arquivo.size,
      });
      // Straight to Storage, never through the route body.
      const subiu = await supabase.storage.from(envio.bucket).uploadToSignedUrl(envio.caminho, envio.token, arquivo, {
        contentType: arquivo.type,
      });
      if (subiu.error) throw new ErroDaApi(502, "Não foi possível enviar o arquivo. Tente de novo.", "envio_falhou");
      await post(base, { chave, caminho: envio.caminho });
    },
    async abrirComprovante(pagamentoId) {
      return (await api<{ url: string }>(`/api/financeiro/pagamentos/${pagamentoId}/comprovante`)).url;
    },
  };
}
