import { z } from "zod";
import type { Supa } from "@/lib/supabase/tipos";
import { chamarApi, comCorpo } from "@/lib/query/api";
import { ErroDaApi, FRASE_SEM_RESPOSTA } from "@/lib/query/erro";
import type { Intervalo, PedidoDoResumo } from "@/lib/financeiro-periodo";
import {
  FORMAS,
  PAGINA_FINANCEIRO,
  TIPOS_DE_PARCELA,
  type Forma,
  type FormaDoPagamento,
  type FormasDaEmpresa,
  type ItemNovo,
  type LinhaEmAberto,
  type LinhaParaSituar,
  type ParcelaNova,
  type SituacaoDoExito,
  type SituacaoDoHorario,
  type TipoDeComprovante,
  type TipoDeParcela,
} from "@/lib/financeiro";

// The ONE door of the Financeiro screens to the data (docs/plano-financeiro.md, section 8). Reads go
// to the database with the person's session (RLS plus an explicit company); writes go to
// `app/api/financeiro/**` and throw `ErroDaApi`. Every write takes `chave`, a uuid the dialog makes
// when it OPENS and keeps for its retries. The tables (installments, receipts, "A confirmar",
// "Previstos", bills, services) are numbered pages: pass `pagina` (from 1) and get `{ itens, total }`.
// The feeds (sheet, timeline, history, pickers) are keyset: pass the last row as `depois`.
// Money is cents, dates `AAAA-MM-DD`, instants ISO. The preview's memory implementation is written
// against this interface.

/** `aberto`: late and to come together. `no_periodo`: due inside the period on screen, the late ones of it included. */
export type FiltroDeParcelas = "atrasadas" | "aberto" | "no_periodo";
export type SituacaoDeDespesa = "a_pagar" | "no_periodo" | "pagas";

/** One numbered page of a table; `total` counts every row of it, from the server. */
export interface Pagina<T> {
  itens: T[];
  total: number;
}

/** One appointment of a service (charge). */
export interface Atendimento {
  id: number;
  servico: string;
  inicio: string;
  fim: string;
  status: "confirmado" | "cancelado";
  /** The charge was made from it; false: included in it, and it can be taken out. */
  proprio: boolean;
}

export interface LinhaDeParcela {
  id: number;
  cobrancaId: number;
  numero: number;
  tipo: TipoDeParcela;
  /** "2 de 4": position and count among the installments of the charge. */
  ordem: number;
  ordemTotal: number;
  vencimento: string;
  valor: number;
  pago: number;
  saldo: number;
  /** The whole lançamento, after the discount. */
  total: number;
  /** Null when the contact was deleted. */
  phone: string | null;
  contatoNome: string | null;
  descricao: string;
  referencia: string | null;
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
  canceladaEm: string | null;
}

/** One lançamento: the services done for one contact, with its installments. */
export interface Lancamento {
  id: number;
  phone: string | null;
  contatoNome: string | null;
  descricao: string;
  referencia: string | null;
  criadoEm: string;
  valorBruto: number;
  desconto: number;
  descontoMotivo: string | null;
  exitoPercentual: number | null;
  exitoSituacao: SituacaoDoExito | null;
  canceladaEm: string | null;
  motivoCancelamento: string | null;
  anonimizadaEm: string | null;
  /** Canceled by "Corrigir": the charge that replaced it. */
  substituidaPor: number | null;
  total: number;
  pago: number;
  saldo: number;
  atrasado: number;
  itens: ItemNovo[];
  parcelas: Parcela[];
  /** Soonest first, 50 at most. */
  atendimentos: Atendimento[];
}

/** One receipt of money (spread over installments or not). */
export interface Pagamento {
  id: number;
  cobrancaId: number;
  /** The services of its lançamento. */
  descricao: string;
  /** Undo takes it. */
  recebimentoId: string;
  valor: number;
  pagoEm: string;
  forma: FormaDoPagamento;
  /** The custom method, with its name when recorded (`rotuloDaForma`); null on a ready one. */
  formaId: number | null;
  formaNome: string | null;
  /** Card installments: null is at once. */
  vezes: number | null;
  observacao: string | null;
  /** The payment row that holds (or takes) the receipt file. */
  comprovanteDe: number;
  temComprovante: boolean;
  estornadoEm: string | null;
  motivoEstorno: string | null;
  /** Which parts it paid (`rotuloDasPartes`). */
  ordens: number[];
  ordemTotal: number;
  comExito: boolean;
}

/** A line of "Recebidos": one receipt of the period with whom it came from. */
export interface Recebido extends Omit<Pagamento, "estornadoEm" | "motivoEstorno"> {
  /** Null when the contact was deleted. */
  phone: string | null;
  contatoNome: string | null;
  referencia: string | null;
}

/** "Quem fez o quê" of one lançamento (owner only). */
export interface Evento {
  id: number;
  acao: AcaoDoHistorico;
  porNome: string | null;
  criadoEm: string;
}

export type AcaoDoHistorico =
  | "criar_cobranca"
  | "receber"
  | "estornar"
  | "descontar"
  | "renegociar"
  | "cancelar_cobranca"
  | "corrigir_cobranca"
  | "correcao_de"
  | "definir_exito"
  | "anexar_comprovante"
  | "contato_apagado";

/** Whose payments: a contact, or one lançamento of a deleted contact. */
export type DonoDosPagamentos = { phone: string } | { cobrancaId: number };

export interface ResumoDoContato {
  total: number;
  pago: number;
  saldo: number;
  atrasado: number;
}

/** The open balance of a contact, charge by charge (late first, then by due date). */
/** The money of one row of Contatos; absent when the contact has no live charge. */
export interface SaldoDoContato {
  saldo: number;
  atrasado: number;
  pago: number;
}

export interface AbertoDoContato {
  /** The newest charge of the contact; null when there is none. */
  ultima: number | null;
  linhas: LinhaEmAberto[];
}

/** A name the search offers, with its suggested price. */
export interface SugestaoDeServico {
  nome: string;
  preco: number | null;
}

/** A service of the company (the settings), in or out of the agenda. */
export interface Servico extends SugestaoDeServico {
  id: number;
  naAgenda: boolean;
  /** Minutes; required in the agenda, kept after it leaves. */
  duracaoMin: number | null;
  /** What it is, for the team (the AI does not read it). */
  descricao: string | null;
  /** What comes with it, one per line. */
  inclui: string | null;
  combinarAntes: string | null;
}

/** Create and edit. `naAgenda` and `duracaoMin` absent keep what is stored (a new one is outside). */
export interface DadosDoServico {
  chave: string;
  nome: string;
  /** Null is "no price". */
  preco: number | null;
  naAgenda?: boolean;
  duracaoMin?: number;
  /** Absent keeps what is stored; empty clears it. */
  descricao?: string;
  inclui?: string;
  combinarAntes?: string;
}

/** One row of a contact's timeline; its situation is `situacaoDaLinha` (lib/financeiro.ts). */
export interface LinhaDoTempo extends LinhaParaSituar {
  /** Of the appointment (`horario`) or of the charge (`cobranca`). */
  id: number;
  /** When the appointment starts, or when the charge was created. */
  em: string;
  agendamentoId: number | null;
  /** The charge to open: the live one of the row. */
  cobrancaId: number | null;
  servico: string;
  origem: "ia" | "time" | null;
  confirmadoEm: string | null;
  /** The charge an "Incluso" appointment belongs to. */
  inclusoCobrancaId: number | null;
  inclusoDescricao: string | null;
  /** Current price of the appointment's service. */
  preco: number | null;
}

export interface TotalDePrevistos {
  quantidade: number;
  /** Of the current prices. */
  soma: number;
  semValor: number;
}

/** The owner's cards. `atrasado` and `contasAtrasadas` are of today; the rest is of the period. */
export interface Resumo {
  entrou: number;
  /** The same, in the period it is compared with. */
  entrouAntes: number;
  /** Open balance due inside the period. */
  aReceber: number;
  atrasado: number;
  contasPagas: number;
  contasAPagar: number;
  sobra: number;
  contasAtrasadas: number;
  /** Only the days (or months, in a long window) that had money. */
  grafico: { dia: string; entrou: number; saiu: number }[];
  /** How it was paid, the biggest first, adding up to `entrou`. */
  formas: { forma: FormaDoPagamento; formaId: number | null; formaNome: string | null; valor: number }[];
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
  /** With `incluso`: the charge the appointment is part of. */
  inclusoEm: number | null;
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
  itens: ItemNovo[];
  /** On the whole. */
  desconto?: number;
  descontoMotivo?: string | null;
  referencia?: string | null;
  parcelas: ParcelaNova[];
  exitoPercentual?: number | null;
  /** "Pagou agora": starts at the first installment sent. */
  /** `formaId` only with `personalizada`. */
  pagamento?: { valor: number; forma: FormaDoPagamento; formaId?: number; vezes?: number; pagoEm?: string };
}

/** "Corrigir": the contact and the appointment stay the old ones. */
export type Correcao = Omit<NovaCobranca, "phone" | "agendamentoId" | "pagamento">;

export interface Recebimento {
  chave: string;
  valor: number;
  forma: FormaDoPagamento;
  formaId?: number;
  vezes?: number;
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
  /** Owner only (the database refuses anyone else). */
  resumo(p: PedidoDoResumo): Promise<Resumo>;
  /** By due date. `periodo` is for the filter `no_periodo`. */
  parcelas(p: { filtro: FiltroDeParcelas; busca: string; periodo?: Intervalo }, pagina: number, n?: number): Promise<Pagina<LinhaDeParcela>>;
  /** "Recebidos": every valid receipt of the period, newest first (they add up to `entrou`). */
  recebidos(p: { periodo: Intervalo; busca: string }, pagina: number, n?: number): Promise<Pagina<Recebido>>;
  /** Newest first. Owner only: anyone else gets an empty list. */
  historico(cobrancaId: number, depois: Evento | null, n?: number): Promise<Evento[]>;
  lancamento(id: number): Promise<Lancamento | null>;
  /** Newest first. */
  lancamentos(phone: string, depois: Lancamento | null, n?: number): Promise<Lancamento[]>;
  /** Newest first, one line per receipt of money. */
  pagamentos(de: DonoDosPagamentos, depois: Pagamento | null, n?: number): Promise<Pagamento[]>;
  resumoDoContato(phone: string): Promise<ResumoDoContato>;
  abertoDoContato(phone: string): Promise<AbertoDoContato>;
  /** The column "Em aberto" of one page of Contatos, by phone. */
  abertos(phones: string[]): Promise<Record<string, SaldoDoContato>>;
  /** "A confirmar": past appointments nobody answered, newest first; `busca` is the contact's name. */
  faltaLancar(busca: string, pagina: number, n?: number): Promise<Pagina<HorarioPendente>>;
  /** Counts up to 100 ("99+"). */
  faltaLancarTotal(busca?: string): Promise<number>;
  /** "Previstos": the future appointments that are in no charge, the nearest first. */
  previstos(busca: string, pagina: number, n?: number): Promise<Pagina<HorarioPendente>>;
  previstosTotal(busca?: string): Promise<TotalDePrevistos>;
  /** Appointments and charges of one contact, newest first. */
  linhaDoTempo(phone: string, depois: LinhaDoTempo | null, n?: number): Promise<LinhaDoTempo[]>;
  /** The methods and the card installments limit of the company (`opcoesDeForma`). */
  formas(): Promise<FormasDaEmpresa>;
  doHorario(agendamentoId: number): Promise<ResultadoDoHorario>;
  /** Current price of an appointment's service: by id, else the active service of the same name. */
  precoDoHorario(servicoId: number | null, servicoNome: string): Promise<number | null>;
  /** `periodo` limits the paid ones by the date of payment. */
  despesas(p: { situacao: SituacaoDeDespesa; periodo?: Intervalo }, pagina: number, n?: number): Promise<Pagina<Despesa>>;
  /** Active services, in or out of the agenda, 10 at most. */
  buscarServicos(busca: string): Promise<SugestaoDeServico[]>;
  /** The saved list, by name, 10 per page. */
  servicos(busca: string, pagina: number, n?: number): Promise<Pagina<Servico>>;

  criar(c: NovaCobranca): Promise<{ cobrancaId: number; parcelaIds: number[] }>;
  /** Owner only, with no valid payment: cancels the old one and creates the new one at once. */
  corrigir(cobrancaId: number, c: Correcao): Promise<{ cobrancaId: number; parcelaIds: number[] }>;
  receber(cobrancaId: number, r: Recebimento): Promise<ResultadoDoRecebimento>;
  estornar(cobrancaId: number, p: { chave: string; recebimentoId: string; motivo: string }): Promise<unknown>;
  /** On the whole lançamento. */
  descontar(cobrancaId: number, p: { chave: string; valor: number; motivo: string }): Promise<unknown>;
  renegociar(cobrancaId: number, p: { chave: string; parcelas: { vencimento: string; valor: number }[] }): Promise<unknown>;
  cancelar(cobrancaId: number, p: { chave: string; motivo: string }): Promise<unknown>;
  /** `base: null` is "Encerrar sem êxito". */
  definirExito(cobrancaId: number, p: { chave: string; base: number | null; vencimento?: string }): Promise<unknown>;
  /**
   * `situacao: null` undoes "Faltou" or "Já incluso"; `cobrancaId` goes with `incluso`, which also
   * takes a future appointment ("Incluir agendamento" and "Tirar").
   */
  resolverHorario(
    agendamentoId: number,
    p: { chave: string; situacao: SituacaoDoHorario | null; cobrancaId?: number }
  ): Promise<unknown>;
  /** Owner only. */
  criarServico(p: DadosDoServico): Promise<{ servicoId: number }>;
  salvarServico(id: number, p: DadosDoServico): Promise<unknown>;
  removerServico(id: number, p: { chave: string }): Promise<unknown>;
  /** Owner only. The ready methods that are on and the installments limit. */
  salvarFormas(p: { chave: string; formas: Forma[]; vezesMaximo: number }): Promise<unknown>;
  criarForma(p: { chave: string; nome: string; ativa: boolean }): Promise<{ formaId: number }>;
  salvarForma(id: number, p: { chave: string; nome: string; ativa: boolean }): Promise<unknown>;
  criarDespesa(p: { chave: string; descricao: string; valor: number; vencimento: string }): Promise<{ despesaId: number }>;
  mudarDespesa(id: number, m: MudancaDeDespesa): Promise<unknown>;
  /** The same key retries the same upload; replacing a file is the owner's. */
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

const colunasDoResumo = z.array(z.object({ dia: z.string(), entrou: z.number(), saiu: z.number() }));
const formasDoResumo = z.array(
  z.object({
    forma: z.enum([...FORMAS, "personalizada"]),
    formaId: z.number().nullable(),
    formaNome: z.string().nullable(),
    valor: z.number(),
  })
);
const formasDaEmpresa = z.object({
  formas: z.array(z.enum(FORMAS)),
  vezesMaximo: z.number(),
  personalizadas: z.array(z.object({ id: z.number(), nome: z.string(), ativa: z.boolean() })),
});
const abertoDoContato = z.object({
  ultima: z.number().nullable(),
  linhas: z.array(
    z.object({
      cobrancaId: z.number(),
      descricao: z.string(),
      saldo: z.number(),
      atrasado: z.number(),
      atrasadas: z.number(),
      tipo: z.enum(TIPOS_DE_PARCELA),
      ordem: z.number(),
      ordemTotal: z.number(),
      vencimento: z.string(),
      parcela: z.number(),
    })
  ),
});
const listaDeItens = z.array(z.object({ nome: z.string(), valor: z.number() }));
const listaDeAtendimentos = z.array(
  z.object({
    id: z.number(),
    servico: z.string(),
    inicio: z.string(),
    fim: z.string(),
    status: z.enum(["confirmado", "cancelado"]),
    proprio: z.boolean(),
  })
);
const listaDeParcelas = z.array(
  z.object({
    id: z.number(),
    numero: z.number(),
    tipo: z.enum(TIPOS_DE_PARCELA),
    vencimento: z.string(),
    valor: z.number(),
    desconto: z.number(),
    renegociado: z.number(),
    pago: z.number(),
    saldo: z.number(),
    canceladaEm: z.string().nullable(),
  })
);

/** A jsonb column of a read, checked: an answer out of shape is a failed read. */
function lerJson<T>(forma: z.ZodType<T>, valor: unknown): T {
  const r = forma.safeParse(valor);
  if (!r.success) throw new ErroDaApi(500, FRASE_SEM_RESPOSTA, "resposta_invalida");
  return r.data;
}

/**
 * `fora` = digit spellings of the notices number (`foraDaLista`, lib/inbox-lista.ts). `api` is
 * injectable only so a test can see the requests.
 */
export function fonteDoBancoFinanceiro(supabase: Supa, clientId: string, fora: string[] = [], api = chamarApi): FonteFinanceiro {
  const post = <T>(url: string, corpo: unknown, metodo: "POST" | "PUT" | "PATCH" | "DELETE" = "POST") =>
    api<T>(`/api/financeiro${url}`, comCorpo(metodo, corpo));
  const naCobranca = <T>(id: number, acao: string, corpo: unknown) => post<T>(`/cobrancas/${id}/${acao}`, corpo);

  /** Rows to skip for a numbered page (SQL clamps it to 10000). */
  const pular = (pagina: number, n: number) => Math.max(0, (pagina - 1) * n);

  async function total(p_lista: string, p: { busca?: string; periodo?: Intervalo } = {}): Promise<number> {
    const { data, error } = await supabase.rpc("financeiro_total", {
      p_client_id: clientId,
      p_lista,
      p_busca: p.busca?.trim() || undefined,
      p_fora: fora,
      p_de: p.periodo?.de,
      p_ate: p.periodo?.ate,
    });
    falhou(error);
    return data ?? 0;
  }

  /** `todas`: the exact count for the numbered pages; else up to 100 (the badge's "99+"). */
  async function faltaTotal(busca: string, todas = false): Promise<number> {
    const { data, error } = await supabase.rpc("financeiro_falta_lancar_total", {
      p_client_id: clientId,
      p_fora: fora,
      p_busca: busca.trim() || undefined,
      // The generator types the argument non-null; SQL takes null as "count all".
      p_limite: todas ? null! : undefined,
    });
    falhou(error);
    return data ?? 0;
  }

  async function previstosTotal(busca: string) {
    const { data, error } = await supabase.rpc("financeiro_previstos_total", {
      p_client_id: clientId,
      p_fora: fora,
      p_busca: busca.trim() || undefined,
    });
    falhou(error);
    const r = data?.[0];
    return { quantidade: r?.quantidade ?? 0, soma: r?.soma ?? 0, semValor: r?.sem_valor ?? 0 };
  }

  /** "A confirmar" and "Previstos": the same columns. */
  async function horarios(
    fn: "financeiro_falta_lancar" | "financeiro_previstos",
    busca: string,
    pagina: number,
    n: number
  ): Promise<HorarioPendente[]> {
    const { data, error } = await supabase.rpc(fn, {
      p_client_id: clientId,
      p_fora: fora,
      p_busca: busca.trim() || undefined,
      p_pular: pular(pagina, n),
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
  }

  async function ler(p: { p_phone?: string; p_cursor_id?: number; p_limite?: number; p_id?: number }): Promise<Lancamento[]> {
    const { data, error } = await supabase.rpc("financeiro_cobrancas_do_contato", { p_client_id: clientId, ...p });
    falhou(error);
    return (data ?? []).map((c) => ({
      id: c.id,
      phone: c.phone,
      contatoNome: c.contato_nome,
      descricao: c.descricao,
      referencia: c.referencia,
      criadoEm: c.created_at,
      valorBruto: c.valor_bruto,
      desconto: c.desconto,
      descontoMotivo: c.desconto_motivo,
      exitoPercentual: c.exito_percentual,
      exitoSituacao: c.exito_situacao as SituacaoDoExito | null,
      canceladaEm: c.cancelada_em,
      motivoCancelamento: c.motivo_cancelamento,
      anonimizadaEm: c.anonimizada_em,
      substituidaPor: c.substituida_por,
      total: c.total,
      pago: c.pago,
      saldo: c.saldo,
      atrasado: c.atrasado,
      itens: lerJson(listaDeItens, c.itens),
      parcelas: lerJson(listaDeParcelas, c.parcelas),
      atendimentos: lerJson(listaDeAtendimentos, c.atendimentos),
    }));
  }

  return {
    async resumo(p) {
      const { data, error } = await supabase.rpc("financeiro_resumo", {
        p_client_id: clientId,
        p_de: p.de,
        p_ate: p.ate,
        p_antes_de: p.antes.de,
        p_antes_ate: p.antes.ate,
        p_grafico_de: p.grafico.de,
        p_grafico_ate: p.grafico.ate,
      });
      falhou(error);
      const r = data?.[0];
      return {
        entrou: r?.entrou ?? 0,
        entrouAntes: r?.entrou_antes ?? 0,
        aReceber: r?.a_receber ?? 0,
        atrasado: r?.atrasado ?? 0,
        contasPagas: r?.contas_pagas ?? 0,
        contasAPagar: r?.contas_a_pagar ?? 0,
        sobra: (r?.entrou ?? 0) - (r?.contas_pagas ?? 0),
        contasAtrasadas: r?.contas_atrasadas ?? 0,
        grafico: lerJson(colunasDoResumo, r?.grafico ?? []),
        formas: lerJson(formasDoResumo, r?.formas ?? []),
      };
    },
    async parcelas({ filtro, busca, periodo }, pagina, n = PAGINA_FINANCEIRO) {
      const [{ data, error }, quantas] = await Promise.all([
        supabase.rpc("financeiro_parcelas_pagina", {
          p_client_id: clientId,
          p_filtro: filtro,
          p_de: periodo?.de,
          p_ate: periodo?.ate,
          p_busca: busca.trim() || undefined,
          p_fora: fora,
          p_pular: pular(pagina, n),
          p_limite: n,
        }),
        total(filtro, { busca, periodo }),
      ]);
      falhou(error);
      const itens = (data ?? []).map((l) => ({
        id: l.id,
        cobrancaId: l.cobranca_id,
        numero: l.numero,
        tipo: l.tipo as TipoDeParcela,
        ordem: l.ordem,
        ordemTotal: l.ordem_total,
        vencimento: l.vencimento,
        valor: l.valor,
        pago: l.pago,
        saldo: l.saldo,
        total: l.total,
        phone: l.phone,
        contatoNome: l.contato_nome,
        descricao: l.descricao,
        referencia: l.referencia,
      }));
      return { itens, total: quantas };
    },
    async recebidos({ periodo, busca }, pagina, n = PAGINA_FINANCEIRO) {
      const [{ data, error }, quantos] = await Promise.all([
        supabase.rpc("financeiro_recebidos_pagina", {
          p_client_id: clientId,
          p_de: periodo.de,
          p_ate: periodo.ate,
          p_busca: busca.trim() || undefined,
          p_fora: fora,
          p_pular: pular(pagina, n),
          p_limite: n,
        }),
        total("recebidos", { busca, periodo }),
      ]);
      falhou(error);
      const itens = (data ?? []).map((g) => ({
        id: g.id,
        cobrancaId: g.cobranca_id,
        descricao: g.descricao,
        recebimentoId: g.recebimento_id,
        valor: g.valor,
        pagoEm: g.pago_em,
        forma: g.forma as FormaDoPagamento,
        formaId: g.forma_id,
        formaNome: g.forma_nome,
        vezes: g.vezes,
        observacao: g.observacao,
        comprovanteDe: g.comprovante_pagamento_id,
        temComprovante: g.tem_comprovante,
        phone: g.phone,
        contatoNome: g.contato_nome,
        referencia: g.referencia,
        ordens: g.ordens,
        ordemTotal: g.ordem_total,
        comExito: g.com_exito,
      }));
      return { itens, total: quantos };
    },
    async historico(cobrancaId, depois, n = PAGINA_FINANCEIRO) {
      let q = supabase
        .from("financeiro_eventos")
        .select("id, acao, por_nome, created_at")
        .eq("client_id", clientId)
        .eq("entidade", "cobranca")
        .eq("entidade_id", cobrancaId);
      if (depois) q = q.lt("id", depois.id);
      const { data, error } = await q.order("id", { ascending: false }).limit(n);
      falhou(error);
      return (data ?? []).map((e) => ({
        id: e.id,
        acao: e.acao as AcaoDoHistorico,
        porNome: e.por_nome,
        criadoEm: e.created_at,
      }));
    },
    async lancamento(id) {
      return (await ler({ p_id: id }))[0] ?? null;
    },
    lancamentos: (phone, depois, n = PAGINA_FINANCEIRO) => ler({ p_phone: phone, p_cursor_id: depois?.id, p_limite: n }),
    async pagamentos(de, depois, n = PAGINA_FINANCEIRO) {
      const { data, error } = await supabase.rpc("financeiro_pagamentos_do_contato", {
        p_client_id: clientId,
        ...("phone" in de ? { p_phone: de.phone } : { p_cobranca_id: de.cobrancaId }),
        p_cursor_data: depois?.pagoEm,
        p_cursor_id: depois?.id,
        p_limite: n,
      });
      falhou(error);
      return (data ?? []).map((g) => ({
        id: g.id,
        cobrancaId: g.cobranca_id,
        descricao: g.descricao,
        recebimentoId: g.recebimento_id,
        valor: g.valor,
        pagoEm: g.pago_em,
        forma: g.forma as FormaDoPagamento,
        formaId: g.forma_id,
        formaNome: g.forma_nome,
        vezes: g.vezes,
        observacao: g.observacao,
        comprovanteDe: g.comprovante_pagamento_id,
        temComprovante: g.tem_comprovante,
        estornadoEm: g.estornado_em,
        motivoEstorno: g.motivo_estorno,
        ordens: g.ordens,
        ordemTotal: g.ordem_total,
        comExito: g.com_exito,
      }));
    },
    async resumoDoContato(phone) {
      const { data, error } = await supabase.rpc("financeiro_contato_resumo", { p_client_id: clientId, p_phone: phone });
      falhou(error);
      const r = data?.[0];
      return { total: r?.total ?? 0, pago: r?.pago ?? 0, saldo: r?.saldo ?? 0, atrasado: r?.atrasado ?? 0 };
    },
    async abertoDoContato(phone) {
      const { data, error } = await supabase.rpc("financeiro_contato_aberto", { p_client_id: clientId, p_phone: phone });
      falhou(error);
      return lerJson(abertoDoContato, data);
    },
    async faltaLancar(busca, pagina, n = PAGINA_FINANCEIRO) {
      const [itens, quantos] = await Promise.all([
        horarios("financeiro_falta_lancar", busca, pagina, n),
        faltaTotal(busca, true),
      ]);
      return { itens, total: quantos };
    },
    faltaLancarTotal: (busca = "") => faltaTotal(busca),
    async previstos(busca, pagina, n = PAGINA_FINANCEIRO) {
      const [itens, t] = await Promise.all([horarios("financeiro_previstos", busca, pagina, n), previstosTotal(busca)]);
      return { itens, total: t.quantidade };
    },
    previstosTotal: (busca = "") => previstosTotal(busca),
    async linhaDoTempo(phone, depois, n = PAGINA_FINANCEIRO) {
      const { data, error } = await supabase.rpc("financeiro_linha_do_tempo", {
        p_client_id: clientId,
        p_phone: phone,
        p_cursor_em: depois?.em,
        p_cursor_tipo: depois?.tipo,
        p_cursor_id: depois?.id,
        p_limite: n,
      });
      falhou(error);
      return (data ?? []).map((l) => ({
        tipo: l.tipo as LinhaDoTempo["tipo"],
        id: l.id,
        em: l.em,
        agendamentoId: l.agendamento_id,
        cobrancaId: l.cobranca_id,
        servico: l.servico,
        fim: l.fim,
        status: l.status,
        origem: l.origem as LinhaDoTempo["origem"],
        confirmadoEm: l.confirmado_em,
        resposta: l.resposta as SituacaoDoHorario | null,
        inclusoCobrancaId: l.incluso_cobranca_id,
        inclusoDescricao: l.incluso_descricao,
        preco: l.preco,
        total: l.total,
        pago: l.pago,
        saldo: l.saldo,
        atrasado: l.atrasado,
        ultimoPagamento: l.ultimo_pagamento,
        valorBruto: l.valor_bruto,
        desconto: l.desconto,
        canceladaEm: l.cancelada_em,
        exitoPercentual: l.exito_percentual,
        exitoSituacao: l.exito_situacao as SituacaoDoExito | null,
      }));
    },
    async formas() {
      const { data, error } = await supabase.rpc("financeiro_formas_da_empresa", { p_client_id: clientId });
      falhou(error);
      return lerJson(formasDaEmpresa, data);
    },
    async precoDoHorario(servicoId, servicoNome) {
      const { data, error } = await supabase.rpc("financeiro_preco_do_horario", {
        p_client_id: clientId,
        // The generator types every argument non-null; SQL takes null as "by name".
        p_servico_id: servicoId!,
        p_servico_nome: servicoNome,
      });
      falhou(error);
      return data ?? null;
    },
    async doHorario(agendamentoId) {
      const [h, c] = await Promise.all([
        supabase
          .from("financeiro_horarios")
          .select("situacao, cobranca_id")
          .eq("client_id", clientId)
          .eq("agendamento_id", agendamentoId)
          .maybeSingle(),
        supabase.from("financeiro_cobrancas").select("id").eq("client_id", clientId).eq("agendamento_id", agendamentoId)
          .is("cancelada_em", null).maybeSingle(),
      ]);
      falhou(h.error);
      falhou(c.error);
      let situacao = (h.data?.situacao as SituacaoDoHorario | undefined) ?? null;
      let inclusoEm = h.data?.cobranca_id ?? null;
      // "Já incluso" only counts while the charge it points at is alive (as in the SQL lists).
      if (inclusoEm !== null) {
        const viva = await supabase.from("financeiro_cobrancas").select("id").eq("client_id", clientId).eq("id", inclusoEm)
          .is("cancelada_em", null).maybeSingle();
        falhou(viva.error);
        if (!viva.data) [situacao, inclusoEm] = [null, null];
      }
      return { situacao, cobrancaId: c.data?.id ?? null, inclusoEm };
    },
    async despesas({ situacao, periodo }, pagina, n = PAGINA_FINANCEIRO) {
      const [{ data, error }, quantas] = await Promise.all([
        supabase.rpc("financeiro_despesas_pagina", {
          p_client_id: clientId,
          p_situacao: situacao,
          p_de: periodo?.de,
          p_ate: periodo?.ate,
          p_pular: pular(pagina, n),
          p_limite: n,
        }),
        total(situacao === "no_periodo" ? "contas_no_periodo" : situacao, { periodo }),
      ]);
      falhou(error);
      const itens = (data ?? []).map((d) => ({
        id: d.id,
        descricao: d.descricao,
        valor: d.valor,
        vencimento: d.vencimento,
        pagoEm: d.pago_em,
      }));
      return { itens, total: quantas };
    },
    async abertos(phones) {
      const { data, error } = await supabase.rpc("financeiro_abertos", { p_client_id: clientId, p_phones: phones });
      falhou(error);
      return Object.fromEntries((data ?? []).map((l) => [l.phone, { saldo: l.saldo, atrasado: l.atrasado, pago: l.pago }]));
    },
    async buscarServicos(busca) {
      const { data, error } = await supabase.rpc("financeiro_servicos_busca", { p_client_id: clientId, p_busca: busca.trim() });
      falhou(error);
      return (data ?? []).map((s) => ({ nome: s.nome, preco: s.preco }));
    },
    async servicos(busca, pagina, n = PAGINA_FINANCEIRO) {
      const [{ data, error }, quantos] = await Promise.all([
        supabase.rpc("financeiro_servicos_pagina", {
          p_client_id: clientId,
          p_busca: busca.trim(),
          p_pular: pular(pagina, n),
          p_limite: n,
        }),
        total("servicos", { busca }),
      ]);
      falhou(error);
      const itens = (data ?? []).map((s) => ({ id: s.id, nome: s.nome, preco: s.preco, naAgenda: s.na_agenda, duracaoMin: s.duracao_min, descricao: s.descricao, inclui: s.inclui, combinarAntes: s.combinar_antes }));
      return { itens, total: quantos };
    },

    criar: (c) => post("/cobrancas", c),
    corrigir: (id, c) => naCobranca(id, "corrigir", c),
    receber: (id, r) => naCobranca(id, "receber", r),
    estornar: (id, p) => naCobranca(id, "estornar", p),
    descontar: (id, p) => naCobranca(id, "descontar", p),
    renegociar: (id, p) => naCobranca(id, "renegociar", p),
    cancelar: (id, p) => naCobranca(id, "cancelar", p),
    definirExito: (id, p) => naCobranca(id, "exito", p),
    resolverHorario: (id, p) => post(`/horarios/${id}`, p),
    criarServico: (p) => post("/servicos", p),
    salvarServico: (id, p) => post(`/servicos/${id}`, p, "PATCH"),
    removerServico: (id, p) => post(`/servicos/${id}`, p, "DELETE"),
    salvarFormas: (p) => post("/formas", p, "PUT"),
    criarForma: (p) => post("/formas", p),
    salvarForma: (id, p) => post(`/formas/${id}`, p, "PATCH"),
    criarDespesa: (p) => post("/despesas", p),
    mudarDespesa: (id, m) => post(`/despesas/${id}`, m, "PATCH"),
    async anexarComprovante(pagamentoId, arquivo, chave) {
      const base = `/pagamentos/${pagamentoId}/comprovante`;
      const envio = await post<{ bucket: string; caminho: string; token: string | null }>(`${base}/envio`, {
        chave,
        tipo: arquivo.type as TipoDeComprovante,
        tamanho: arquivo.size,
      });
      // Straight to Storage, never through the route body. No token: this file already arrived.
      if (envio.token !== null) {
        const subiu = await supabase.storage.from(envio.bucket).uploadToSignedUrl(envio.caminho, envio.token, arquivo, {
          contentType: arquivo.type,
        });
        if (subiu.error) throw new ErroDaApi(502, "Não foi possível enviar o arquivo. Tente de novo.", "envio_falhou");
      }
      await post(base, { chave, caminho: envio.caminho });
    },
    async abrirComprovante(pagamentoId) {
      return (await api<{ url: string }>(`/api/financeiro/pagamentos/${pagamentoId}/comprovante`)).url;
    },
  };
}
