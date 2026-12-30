import type { z } from "zod";
import { ErroDaApi } from "@/lib/query/erro";
import {
  FORMAS_PADRAO,
  PAGINA_FINANCEIRO,
  nomeDeFormaReservado,
  chaveDoServico,
  contaNaOrdem,
  descricaoDosItens,
  diferencaDaSoma,
  distribuirDesconto,
  distribuirPagamento,
  estadoDaParcela,
  ordemNaCobranca,
  saldoDaParcela,
  somarMeses,
  totalDosItens,
  valorDoExito,
  type FormaPersonalizada,
  type Forma,
  type FormasDaEmpresa,
  type SituacaoDoHorario,
  type TipoDeParcela,
} from "@/lib/financeiro";
import { SERVICOS_NA_AGENDA_MAX } from "@/lib/agenda";
import { grafiasDeDigitos } from "@/lib/avisos";
import { diaIsoSP, inicioDoDiaSP, somarDias } from "@/lib/fuso";
import { recusa, type CodigoDoFinanceiro } from "../erros";
import {
  corpoDaCobranca,
  corpoDaCorrecao,
  corpoDaDespesa,
  corpoDaForma,
  corpoDaMudancaDaDespesa,
  corpoDasFormas,
  corpoDaRenegociacao,
  corpoDoCancelamento,
  corpoDoDesconto,
  corpoDoEnvioDoComprovante,
  corpoDoEstorno,
  corpoDoExito,
  corpoDoHorario,
  corpoDoRecebimento,
  corpoDoServico,
} from "../schemas";
import { contem, devidaNoPeriodo, porMes } from "@/lib/financeiro-periodo";
import type {
  AcaoDoHistorico,
  Atendimento,
  Correcao,
  DadosDoServico,
  Despesa,
  Evento,
  FonteFinanceiro,
  HorarioPendente,
  Lancamento,
  LinhaDeParcela,
  LinhaDoTempo,
  NovaCobranca,
  Pagamento,
  Pagina,
  Parcela,
  Recebido,
  Recebimento,
  ResultadoDoRecebimento,
  Servico,
} from "./fonte";

/**
 * The same interface as the database source, in memory, for `/design` (no database, no routes).
 * The charging rules come from `lib/financeiro.ts`; bodies cross the routes' schemas; refusals keep
 * the codes, sentences and ORDER of the routes and the SQL functions. Fake phones only (area code 00).
 * `features/financeiro/testes/paridade.sql.test.ts` runs one script here and on the database and
 * compares method by method: a rule changed in SQL changes here too.
 */

export type EmpresaDeExemplo = "clinica" | "advocacia";

export interface AgendamentoDeExemplo {
  id: number;
  phone: string;
  nome: string | null;
  servicoId: number | null;
  servicoNome: string;
  inicio: number;
  fim: number;
  /** Absent: confirmed, booked by the team, presence not confirmed. */
  status?: "confirmado" | "cancelado";
  origem?: "ia" | "time";
  confirmadoEm?: number | null;
}

export interface OpcoesDaMemoria {
  agora: number;
  empresa?: EmpresaDeExemplo;
  vazio?: boolean;
  /** Services instead of the example's, all in the agenda (the agenda preview has its own names). */
  servicos?: [string, number | null][];
  /** The company's agenda is on (default): its last agenda service cannot leave it. */
  agendaAtiva?: boolean;
  /** 22 extra installments, to prove the pages of 10. */
  muitos?: boolean;
  /** Paid charges and bills over the last weeks, so the chart has something to show. */
  movimento?: boolean;
  /** The worst case for the screens: 20 services, 60 parts, long names, huge values. */
  pior?: boolean;
  /** A function lets one instance be seen by both roles (the parity test). */
  dono?: boolean | (() => boolean);
  /** Digit spellings of the notices number, as the database source receives them. */
  fora?: string[];
  /** The contact card preview: the first contact of the data gets this phone. */
  telefoneDoContato?: string;
  /** The timeline preview: the first contact also gets one row of every situation (clinic only). */
  historico?: boolean;
  /** Preview state: only these ready methods on (no custom one) and this card installments limit. */
  configuracao?: { formas: Forma[]; vezesMaximo: number };
  /** The agenda preview's appointments (past ones can be charged). */
  agendamentos?: AgendamentoDeExemplo[];
}

export const NOME_DA_EMPRESA: Record<EmpresaDeExemplo, string> = {
  clinica: "Clínica Vida",
  advocacia: "Almeida Advocacia",
};

const tel = (n: number) => `55009000000${String(n).padStart(2, "0")}`;

export const CONTATOS_DE_EXEMPLO: Record<EmpresaDeExemplo, { phone: string; nome: string }[]> = {
  clinica: ["Marina Souza", "Carlos Mendes", "Beatriz Lima", "Rafael Nogueira", "Juliana Prado", "Pedro Alves"].map(
    (nome, i) => ({ phone: tel(i + 1), nome })
  ),
  advocacia: ["João Batista Ferreira", "Helena Castro", "Transportes Boa Rota", "Ana Ribeiro"].map((nome, i) => ({
    phone: tel(i + 41),
    nome,
  })),
};

/** The services of the example: name, price (cents) and minutes in the agenda (null = outside it). */
const SERVICOS: Record<EmpresaDeExemplo, [string, number | null, number | null][]> = {
  clinica: [["Avaliação", 25000, 30], ["Retorno", 12000, 30], ["Ajuste", null, null], ["Limpeza", null, 40]],
  advocacia: [["Contrato de locação", 80000, null], ["Consulta inicial", 30000, 60], ["Reunião", null, 60]],
};
/** The company's own methods of the example: one on, one turned off. */
const PERSONALIZADAS: [string, boolean][] = [["Convênio", true], ["Cheque", false]];

type CamposDoLancamento = Omit<Lancamento, "total" | "pago" | "saldo" | "atrasado" | "parcelas" | "atendimentos">;
interface LinhaLancamento extends CamposDoLancamento {
  agendamentoId: number | null;
  chave: string;
  /** Example data only: where it sits in the timeline, when not at `criadoEm`. */
  emNaLinha?: string;
}
interface LinhaParcela extends Parcela {
  cobrancaId: number;
}
interface LinhaPagamento {
  id: number;
  cobrancaId: number;
  parcelaId: number;
  recebimentoId: string;
  valor: number;
  pagoEm: string;
  forma: Pagamento["forma"];
  formaId: number | null;
  /** The custom method's name when it was recorded. */
  formaNome: string | null;
  vezes: number | null;
  observacao: string | null;
  /** What identifies the attached file (key, type, size), as the storage path does. */
  comprovante: string | null;
  estornadoEm: string | null;
  motivoEstorno: string | null;
}
interface LinhaDespesa extends Despesa {
  canceladaEm: string | null;
}
type LinhaServico = Servico & { ativo: boolean };
/** What explains the example's services: one full, one with the description only, the rest empty. */
const TEXTOS: Record<string, Pick<Servico, "descricao" | "inclui" | "combinarAntes">> = {
  Avaliação: {
    descricao: "Primeira conversa com exame completo. Sai daqui sabendo o que precisa, em que ordem e quanto custa.",
    inclui: "Exame completo\nFotos\nPlano por escrito",
    combinarAntes: "Trazer os exames que já tiver.",
  },
  Limpeza: { descricao: "Limpeza completa, com orientação para o dia a dia.", inclui: null, combinarAntes: null },
  "Consulta inicial": {
    descricao: "Reunião para entender o caso e dizer quais são os caminhos.",
    inclui: "Leitura dos documentos\nResumo por escrito",
    combinarAntes: "Enviar os documentos um dia antes.",
  },
};
const SEM_TEXTO = { descricao: null, inclui: null, combinarAntes: null };
type Resposta = { situacao: SituacaoDoHorario; cobrancaId: number | null };

const recusar = (codigo: CodigoDoFinanceiro, detalhe?: number): never => {
  const r = recusa(codigo, detalhe === undefined ? null : String(detalhe));
  throw new ErroDaApi(r.status, r.frase, codigo);
};

/** The body through the route's schema, refused like the route. */
function validar<T>(esquema: z.ZodType<T>, corpo: unknown): T {
  const r = esquema.safeParse(JSON.parse(JSON.stringify(corpo)));
  if (!r.success) throw new ErroDaApi(400, r.error.issues[0].message, "entrada_invalida");
  return r.data;
}

/** One keyset page: what comes after the last row's sort key, even when that row is gone. */
function pagina<T>(linhas: T[], depois: T | null, n: number, comparar: (a: T, b: T) => number): T[] {
  const ordenadas = [...linhas].sort(comparar);
  const resto = depois ? ordenadas.filter((l) => comparar(l, depois) > 0) : ordenadas;
  return resto.slice(0, Math.max(1, Math.min(n, 50)));
}
/** One numbered page (`p_pular`, 0 to 10000) with the count of every row. */
function numerada<T>(linhas: T[], qual: number, n: number, comparar: (a: T, b: T) => number): Pagina<T> {
  const lim = Math.max(1, Math.min(n, 50));
  const pular = Math.max(0, Math.min((qual - 1) * n, 10000));
  return { itens: [...linhas].sort(comparar).slice(pular, pular + lim), total: linhas.length };
}
const texto = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function fonteDaMemoriaFinanceiro(o: OpcoesDaMemoria): FonteFinanceiro & {
  contatos(busca: string): Promise<{ phone: string; nome: string | null }[]>;
} {
  const empresa = o.empresa ?? "clinica";
  const ehDono = () => (typeof o.dono === "function" ? o.dono() : (o.dono ?? true));
  const hoje = diaIsoSP(o.agora);
  const contatos = CONTATOS_DE_EXEMPLO[empresa].map((c, i) =>
    i === 0 && o.telefoneDoContato ? { ...c, phone: o.telefoneDoContato } : c
  );
  const fora = new Set(o.fora ?? []);
  const deFora = (phone: string | null) => phone !== null && fora.has(phone.split("@")[0]);
  const cobrancas: LinhaLancamento[] = [];
  const parcelas: LinhaParcela[] = [];
  const pagamentos: LinhaPagamento[] = [];
  const despesas: LinhaDespesa[] = [];
  const eventos: (Evento & { cobrancaId: number })[] = [];
  const resolvidos = new Map<number, Resposta>();
  /** One key per write, like `financeiro_eventos.chave`. */
  const chaves = new Map<string, { pedido: string; resultado: unknown }>();
  let seq = 1;
  const exemplo = o.servicos?.map(([nome, preco]) => [nome, preco, 30] as const) ?? SERVICOS[empresa];
  const salvos: LinhaServico[] = o.vazio
    ? []
    : exemplo.map(([nome, preco, duracaoMin]) => ({
        id: seq++,
        nome,
        preco,
        naAgenda: duracaoMin !== null,
        duracaoMin,
        ...(TEXTOS[nome] ?? SEM_TEXTO),
        ativo: true,
      }));
  /** Null until the company saves its methods (`financeiro_config` has no row). */
  let config: { formas: FormasDaEmpresa["formas"]; vezesMaximo: number } | null = null;
  const personalizadas: FormaPersonalizada[] = [];
  const formasDaEmpresa = (): FormasDaEmpresa => ({
    formas: [...(config ?? FORMAS_PADRAO).formas],
    vezesMaximo: (config ?? FORMAS_PADRAO).vezesMaximo,
    personalizadas: personalizadas
      .map((p) => ({ ...p }))
      .sort((a, b) => texto(chaveDoServico(a.nome), chaveDoServico(b.nome)) || a.id - b.id),
  });
  const nomeDaForma = (id: number | null) => personalizadas.find((p) => p.id === id)?.nome ?? null;
  const iso = () => new Date(o.agora).toISOString();
  const nomeDe = (phone: string) => contatos.find((c) => c.phone === phone)?.nome ?? null;
  const anotar = (cobrancaId: number, acao: AcaoDoHistorico) =>
    eventos.push({ id: seq++, cobrancaId, acao, porNome: ehDono() ? "Dono" : "Atendente", criadoEm: iso() });

  /** The same key with the same request answers the first result; with anything else it is refused. */
  function umaVez<T>(chave: string, pedido: unknown[], fazer: () => T): T {
    const p = JSON.stringify(pedido);
    const antes = chaves.get(chave);
    if (antes) return antes.pedido === p ? (antes.resultado as T) : recusar("chave_reusada");
    const resultado = fazer();
    chaves.set(chave, { pedido: p, resultado });
    return resultado;
  }
  const doDono = () => {
    if (!ehDono()) recusar("sem_permissao");
  };
  /** The refusal of an owner-only route, with its sentence. */
  const soDono = (frase: string) => {
    if (!ehDono()) throw new ErroDaApi(403, frase, "sem_permissao");
  };

  const agendamentos: AgendamentoDeExemplo[] = (() => {
    if (o.agendamentos) return o.agendamentos;
    if (o.vazio || empresa !== "clinica") return [];
    const em = (id: number, dias: number, hora: number, quem: number, servicoId: number, servicoNome: string) => {
      const inicio = inicioDoDiaSP(somarDias(hoje, dias)) + hora * 3_600_000;
      return { id, ...contatos[quem], servicoId, servicoNome, inicio, fim: inicio + 1_800_000 };
    };
    return [
      em(901, -1, 9, 5, 1, "Avaliação"),
      em(902, -1, 11, 2, 2, "Retorno"),
      em(903, -1, 15, 3, 3, "Ajuste"),
      em(904, -2, 10, 1, 1, "Avaliação"),
      { ...em(905, 1, 9, 0, 1, "Avaliação"), origem: "ia" as const, confirmadoEm: o.agora },
      // A service with no price anywhere: "Previstos" says "Sem valor".
      { ...em(906, 2, 14, 1, 4, "Revisão"), servicoId: null },
      em(907, 5, 10, 4, 2, "Retorno"),
      // Already answered: one missed, one part of the treatment.
      em(908, -3, 9, 3, 2, "Retorno"),
      em(909, -12, 10, 0, 2, "Retorno"),
      // Two more sessions of the same treatment, still to come (905 is Marina's own, in no charge).
      em(914, 4, 9, 0, 2, "Retorno"),
      em(915, 18, 9, 0, 2, "Retorno"),
      ...(o.historico
        ? [
            { ...em(910, -1, 16, 0, 1, "Avaliação"), origem: "ia" as const, confirmadoEm: o.agora },
            em(911, -7, 9, 0, 2, "Retorno"),
            { ...em(912, -5, 11, 0, 1, "Avaliação"), origem: "ia" as const, status: "cancelado" as const },
            em(913, -3, 14, 0, 2, "Retorno"),
          ]
        : []),
    ];
  })();

  const parcela = (cobrancaId: number, tipo: TipoDeParcela, vencimento: string, valor: number): LinhaParcela => {
    if (valor <= 0) recusar("parcela_zero");
    const p: LinhaParcela = {
      id: seq++,
      cobrancaId,
      numero: Math.max(0, ...parcelas.filter((x) => x.cobrancaId === cobrancaId).map((x) => x.numero)) + 1,
      tipo,
      vencimento,
      valor,
      desconto: 0,
      renegociado: 0,
      pago: 0,
      saldo: valor,
      canceladaEm: null,
    };
    parcelas.push(p);
    return p;
  };

  const acertar = (p: LinhaParcela) => {
    p.saldo = saldoDaParcela(p);
  };

  const salvoComo = (nome: string) => salvos.find((s) => s.ativo && chaveDoServico(s.nome) === chaveDoServico(nome));
  /** SQL `financeiro_preco_do_horario`: by id, else the active service of the same name. */
  const precoDoHorario = (a: Pick<AgendamentoDeExemplo, "servicoId" | "servicoNome">) =>
    (a.servicoId === null ? salvoComo(a.servicoNome) : salvos.find((s) => s.id === a.servicoId))?.preco ?? null;
  const grafiasDe = (phone: string) => grafiasDeDigitos(phone.split("@")[0].replace(/\D/g, ""));

  /** SQL `financeiro_cobrancas_do_contato`: a number that is no contact reads the one it spells. */
  const donoDoFone = (phone: string) => {
    if (contatos.some((c) => c.phone === phone)) return phone;
    const grafias = grafiasDe(phone);
    const achados = contatos.filter((c) => grafias.includes(c.phone.split("@")[0]));
    return achados.length === 1 ? achados[0].phone : phone;
  };

  /** SQL `financeiro_criar_cobranca`: the key first, then the appointment, then the rows. */
  const gravarCobranca = (c: NovaCobranca, phone: string | null, nomeAnterior: string | null) => {
    const itens = c.itens.map((i) => ({ nome: i.nome.trim(), valor: i.valor }));
    const referencia = c.referencia?.trim() || null;
    const desconto = c.desconto ?? 0;
    const pedido = [
      "criar", itens, desconto, c.parcelas, c.exitoPercentual ?? null, c.agendamentoId ?? null, referencia,
      c.agendamentoId ? null : phone, c.pagamento ?? null,
    ];
    return umaVez(c.chave, pedido, () => {
      if (c.agendamentoId) {
        const ag = agendamentos.find((a) => a.id === c.agendamentoId) ?? recusar("nao_encontrado");
        if (ag.status === "cancelado" || ag.fim > o.agora) recusar("horario_nao_cobravel");
        if (respostaDe(ag.id)?.situacao === "incluso") recusar("horario_incluso");
      }
      if (!phone) recusar("contato_obrigatorio");
      if (c.agendamentoId && cobrancas.some((x) => x.agendamentoId === c.agendamentoId && !x.canceladaEm)) {
        recusar("horario_ja_lancado");
      }
      const tamanhos = [cobrancas, parcelas, salvos, eventos].map((lista): [unknown[], number] => [lista, lista.length]);
      const id = seq++;
      cobrancas.push({
        id,
        chave: c.chave,
        phone,
        contatoNome: nomeDe(phone!) ?? nomeAnterior,
        descricao: descricaoDosItens(itens),
        referencia,
        agendamentoId: c.agendamentoId ?? null,
        criadoEm: iso(),
        valorBruto: totalDosItens(itens),
        desconto,
        descontoMotivo: desconto ? c.descontoMotivo?.trim() || null : null,
        exitoPercentual: c.exitoPercentual ?? null,
        exitoSituacao: c.exitoPercentual ? "a_definir" : null,
        canceladaEm: null,
        motivoCancelamento: null,
        anonimizadaEm: null,
        substituidaPor: null,
        itens,
      });
      const ids = c.parcelas.map((l) => parcela(id, "parte", l.vencimento, l.valor).id);
      for (const i of itens) {
        // An unknown name is saved outside the agenda; a service with no price takes the first one charged.
        const ja = salvoComo(i.nome);
        if (!ja) salvos.push({ id: seq++, nome: i.nome, preco: i.valor || null, naAgenda: false, duracaoMin: null, ...SEM_TEXTO, ativo: true });
        else if (ja.preco === null && i.valor > 0) ja.preco = i.valor;
      }
      anotar(id, "criar_cobranca");
      if (c.pagamento) {
        try {
          if (!ids.length) recusar("sem_saldo");
          receber(id, { ...c.pagamento, chave: crypto.randomUUID(), parcelaId: ids[0] });
        } catch (e) {
          // One transaction: a refused payment leaves no charge behind.
          tamanhos.forEach(([lista, n]) => lista.splice(n));
          throw e;
        }
      }
      if (c.agendamentoId) resolvidos.delete(c.agendamentoId);
      return { cobrancaId: id, parcelaIds: ids };
    });
  };

  /** The route of the creation: discount is the owner's, the contact must exist. */
  const criarCobranca = (corpo: NovaCobranca) => {
    const c = validar(corpoDaCobranca, corpo) as NovaCobranca;
    if ((c.desconto ?? 0) > 0 && !ehDono()) recusar("desconto_so_dono");
    let phone = c.phone?.trim() ?? null;
    let nomeDoHorario: string | null = null;
    if (c.agendamentoId !== undefined) {
      const ag = agendamentos.find((a) => a.id === c.agendamentoId) ?? recusar("nao_encontrado");
      const grafias = grafiasDeDigitos(ag.phone.split("@")[0].replace(/\D/g, ""));
      const achados = contatos.filter((x) => grafias.includes(x.phone.split("@")[0]));
      phone = achados.length === 1 ? achados[0].phone : ag.phone;
      nomeDoHorario = ag.nome;
    }
    if (!phone) recusar("contato_obrigatorio");
    if (deFora(phone)) recusar("numero_de_avisos");
    if (c.agendamentoId === undefined && !contatos.some((x) => x.phone === phone)) recusar("contato_nao_encontrado");
    return gravarCobranca(c, phone, nomeDoHorario);
  };

  /** The answer of an appointment; "Já incluso" only while the charge it points at is alive. */
  const respostaDe = (id: number): Resposta | null => {
    const r = resolvidos.get(id);
    if (!r) return null;
    return r.cobrancaId !== null && cobrancas.find((c) => c.id === r.cobrancaId)?.canceladaEm ? null : r;
  };

  const acharCobranca = (id: number) => cobrancas.find((x) => x.id === id) ?? recusar("nao_encontrado");
  const exigirViva = (c: LinhaLancamento) => {
    if (c.anonimizadaEm) recusar("cobranca_anonimizada");
    if (c.canceladaEm) recusar("cobranca_cancelada");
  };
  /** A write on a charge: it exists, then the key, then it is alive. */
  function naCobranca<T>(id: number, chave: string, pedido: unknown[], fazer: (c: LinhaLancamento) => T): T {
    const c = acharCobranca(id);
    return umaVez(chave, [id, ...pedido], () => {
      exigirViva(c);
      return fazer(c);
    });
  }
  const daCobranca = (id: number) =>
    parcelas.filter((p) => p.cobrancaId === id).sort((a, b) => texto(a.vencimento, b.vencimento) || a.id - b.id);
  const temPagamento = (id: number) => pagamentos.some((x) => x.cobrancaId === id && !x.estornadoEm);
  const cancelarParcelas = (lista: LinhaParcela[]) => {
    for (const x of lista.filter((y) => !y.canceladaEm)) {
      x.canceladaEm = iso();
      acertar(x);
    }
  };

  const receber = (cobrancaId: number, corpo: Recebimento): ResultadoDoRecebimento => {
    const r = validar(corpoDoRecebimento, corpo) as Recebimento;
    const vezes = r.vezes && r.vezes > 1 ? r.vezes : null;
    const formaId = r.formaId ?? null;
    const pedido = ["receber", r.valor, r.pagoEm ?? null, r.forma, r.parcelaId ?? null, vezes, formaId];
    return naCobranca(cobrancaId, r.chave, pedido, () => {
      const ligadas = config ?? FORMAS_PADRAO;
      if (r.forma === "personalizada") {
        const propria = personalizadas.find((p) => p.id === formaId) ?? recusar("forma_invalida");
        if (!propria.ativa) recusar("forma_desligada");
      } else if (!ligadas.formas.includes(r.forma)) recusar("forma_desligada");
      if (vezes !== null && vezes > ligadas.vezesMaximo) recusar("vezes_invalidas");
      const dia = r.pagoEm ?? hoje;
      if (dia > hoje) recusar("data_futura");
      const d = distribuirPagamento(daCobranca(cobrancaId), r.valor, r.parcelaId);
      if (!d) recusar(r.parcelaId ? "parcela_sem_saldo" : "sem_saldo");
      if (d!.excesso > 0) recusar("valor_acima", d!.cabe);
      const partes = d!.partes.map(({ parcela: alvo, valor }) => {
        const p = parcelas.find((x) => x.id === alvo.id)!;
        p.pago += valor;
        acertar(p);
        const pagamentoId = seq++;
        pagamentos.push({
          id: pagamentoId,
          cobrancaId,
          parcelaId: p.id,
          recebimentoId: r.chave,
          valor,
          pagoEm: dia,
          forma: r.forma,
          formaId,
          formaNome: nomeDaForma(formaId),
          vezes,
          observacao: r.observacao?.trim() || null,
          comprovante: null,
          estornadoEm: null,
          motivoEstorno: null,
        });
        return { pagamentoId, parcelaId: p.id, numero: p.numero, valor };
      });
      anotar(cobrancaId, "receber");
      return { recebimentoId: r.chave, partes };
    });
  };

  // ----- example data -------------------------------------------------------
  if (!o.vazio) {
    for (const [nome, ativa] of PERSONALIZADAS) personalizadas.push({ id: seq++, nome, ativa });
    const dia = (n: number) => somarDias(hoje, n);
    let n = 0;
    const semente = () => `00000000-0000-4000-8000-${String(n++).padStart(12, "0")}`;
    // The example data skips the routes: the notices number may own history (it leaves the lists).
    const criar = (quem: number, itens: [string, number][], partes: [string, number][], extra: Partial<NovaCobranca> = {}) =>
      gravarCobranca(
        {
          chave: semente(),
          itens: itens.map(([nome, valor]) => ({ nome, valor })),
          parcelas: partes.map(([vencimento, valor]) => ({ vencimento, valor })),
          ...extra,
        },
        contatos[quem].phone,
        null
      ).cobrancaId;
    const pagar = (cobrancaId: number, valor: number, quando: string, forma: Pagamento["forma"], vezes?: number) => {
      const formaId = forma === "personalizada" ? personalizadas[0].id : undefined;
      return receber(cobrancaId, { chave: semente(), valor, forma, formaId, vezes, pagoEm: quando });
    };

    if (empresa === "clinica") {
      // Oldest first: the sheet shows the newest on top.
      const antiga = criar(0, [["Avaliação", 25000], ["Limpeza", 15000]], [[dia(-60), 40000]]);
      pagar(antiga, 40000, dia(-60), "cartao_credito", 3);
      const tratamento = criar(0, [["Tratamento completo", 120000]], [
        [dia(-42), 30000],
        [dia(-12), 30000],
        [dia(18), 30000],
        [dia(48), 30000],
      ]);
      pagar(tratamento, 30000, dia(-42), "pix");
      if (agendamentos.some((a) => a.id === 908)) resolvidos.set(908, { situacao: "faltou", cobrancaId: null });
      for (const id of [909, 914, 915]) {
        if (agendamentos.some((a) => a.id === id)) resolvidos.set(id, { situacao: "incluso", cobrancaId: tratamento });
      }
      criar(1, [["Manutenção", 45000]], [[dia(3), 15000], [somarMeses(dia(3), 1), 15000], [somarMeses(dia(3), 2), 15000]]);
      criar(2, [["Avaliação e limpeza", 25000]], [[dia(5), 25000]]);
      const paga = criar(3, [["Ajuste", 18000]], [[dia(-2), 18000]]);
      pagar(paga, 18000, hoje, "dinheiro");
      const parcial = criar(4, [["Restauração", 42000]], [[dia(-3), 42000]]);
      pagar(parcial, 10000, dia(-3), "cartao_debito");
      if (o.historico && !o.agendamentos) {
        resolvidos.set(911, { situacao: "faltou", cobrancaId: null });
        const doHorario = criar(0, [["Retorno", 12000]], [[dia(-3), 12000]], { agendamentoId: 913 });
        pagar(doHorario, 12000, dia(-3), "pix");
        criar(0, [["Aparelho", 60000]], [[dia(20), 60000]]);
        criar(0, [["Revisão sem custo", 0]], []);
        // Canceled charge of an appointment still "A confirmar": it keeps its own muted row.
        const errada = acharCobranca(criar(0, [["Raio-X", 9000]], [[dia(-1), 9000]], { agendamentoId: 910 }));
        errada.canceladaEm = iso();
        cancelarParcelas(daCobranca(errada.id));
        const desistiu = acharCobranca(criar(0, [["Clareamento", 35000]], [[dia(8), 35000]]));
        desistiu.canceladaEm = iso();
        cancelarParcelas(daCobranca(desistiu.id));
      }
    } else {
      const acao = criar(0, [["Ação trabalhista", 250000]], [[dia(-20), 150000], [dia(10), 100000]], {
        referencia: "0001234-56.2027",
        exitoPercentual: 30,
      });
      pagar(acao, 150000, dia(-20), "pix");
      criar(2, [["Acompanhamento", 270000]], [[dia(-8), 90000], [somarMeses(dia(-8), 1), 90000], [somarMeses(dia(-8), 2), 90000]], {
        referencia: "Contrato 18",
      });
      criar(1, [["Contrato de locação", 80000]], [[dia(12), 80000]]);
      criar(3, [["Acordo de família", 0]], [], { exitoPercentual: 20 });
    }
    if (o.movimento) {
      const nomes = empresa === "clinica" ? ["Limpeza", "Clareamento", "Restauração", "Avaliação"] : ["Parecer", "Reunião", "Contrato", "Notificação"];
      const formas = ["pix", "cartao_credito", "dinheiro", "pix", "cartao_debito"] as const;
      const quantos = contatos.length;
      for (let i = 0; i < 34; i++) {
        const quando = dia(-Math.round(i * 1.9));
        const valor = [18000, 32000, 24000, 45000, 15000, 61000, 28000][i % 7];
        const id = criar(1 + (i % (quantos - 1)), [[nomes[i % 4], valor]], [[quando, valor]]);
        pagar(id, valor, quando, formas[i % 5], i % 5 === 1 ? 3 : undefined);
      }
      // Open installments ahead, so "Em aberto" has pages to turn. Never the first contact's.
      for (let i = 0; i < 20; i++) {
        const valor = [22000, 38000, 16000, 52000, 27000][i % 5];
        criar(1 + (i % (quantos - 1)), [[nomes[(i + 1) % 4], valor]], [[dia(i < 2 ? -6 - i : 2 + i * 3), valor]]);
      }
    }
    if (o.pior) {
      contatos[0].nome = "Maria Aparecida dos Santos Albuquerque de Vasconcelos Figueiredo Junior";
      const nome = (i: number) => `Procedimento completo de reabilitação com acompanhamento e revisão, etapa ${i}`;
      const itens = Array.from({ length: 20 }, (_, i): [string, number] => [nome(i + 1), 4_999_999_900]);
      const total = 20 * 4_999_999_900;
      const parte = Math.floor(total / 60);
      const partes = Array.from({ length: 60 }, (_, i): [string, number] => [somarMeses(dia(-40), i), i === 0 ? total - parte * 59 : parte]);
      pagar(criar(0, itens, partes), parte, dia(-2), "cartao_credito", 24);
    }
    if (o.muitos) {
      for (let i = 1; i <= 12; i++) criar(i % contatos.length, [[`Cobrança antiga ${i}`, 1000 * i]], [[dia(-30 - i), 1000 * i]]);
      for (let i = 1; i <= 22; i++) criar(i % contatos.length, [[`Cobrança extra ${i}`, 1000 * i]], [[dia(20 + i), 1000 * i]]);
    }
    for (const c of cobrancas) {
      const primeira = parcelas.filter((p) => p.cobrancaId === c.id).map((p) => p.vencimento).sort()[0];
      if (primeira && primeira < hoje) c.emNaLinha = new Date(inicioDoDiaSP(primeira) + 12 * 3_600_000).toISOString();
    }
    const conta = (descricao: string, valor: number, vencimento: string, pagoEm: string | null = null) =>
      despesas.push({ id: seq++, descricao, valor, vencimento, pagoEm, canceladaEm: null });
    conta("Aluguel", 220000, dia(-4));
    conta("Energia", 34000, dia(6));
    conta("Internet", 12990, dia(11));
    conta("Material de limpeza", 8500, dia(-9), dia(-9));
    if (o.movimento) {
      conta("Aluguel", 220000, dia(-34), dia(-34));
      conta("Telefone", 9900, dia(-15), dia(-15));
      conta("Contador", 65000, dia(-20), dia(-20));
    }
  }

  if (o.configuracao) {
    config = { ...o.configuracao };
    for (const p of personalizadas) p.ativa = false;
  }

  // ----- reads ---------------------------------------------------------------
  const linhaDe = (p: LinhaParcela): LinhaDeParcela => {
    const c = acharCobranca(p.cobrancaId);
    const [ordem, ordemTotal] = ordemNaCobranca(daCobranca(p.cobrancaId), p);
    return {
      id: p.id,
      cobrancaId: p.cobrancaId,
      numero: p.numero,
      tipo: p.tipo,
      ordem,
      ordemTotal,
      vencimento: p.vencimento,
      valor: p.valor,
      pago: p.pago,
      saldo: p.saldo,
      total: lancamentoDe(c).total,
      phone: c.phone,
      contatoNome: c.contatoNome,
      descricao: c.descricao,
      referencia: c.referencia,
    };
  };

  const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

  const lancamentoDe = ({ agendamentoId, chave, emNaLinha, ...c }: LinhaLancamento): Lancamento => {
    void chave;
    void emNaLinha;
    const ps = daCobranca(c.id);
    const vivas = ps.filter((p) => !p.canceladaEm);
    // SQL `financeiro_cobrancas_do_contato`: the own appointment, then the included ones of a live charge.
    const atendimentos: Atendimento[] = agendamentos
      .filter((a) => a.id === agendamentoId || (!c.canceladaEm && resolvidos.get(a.id)?.cobrancaId === c.id))
      .sort((a, b) => a.inicio - b.inicio || a.id - b.id)
      .slice(0, 50)
      .map((a) => ({
        id: a.id,
        servico: a.servicoNome,
        inicio: new Date(a.inicio).toISOString(),
        fim: new Date(a.fim).toISOString(),
        status: a.status ?? "confirmado",
        proprio: a.id === agendamentoId,
      }));
    return {
      ...c,
      atendimentos,
      itens: c.itens.map((i) => ({ ...i })),
      total: soma(vivas.map((p) => p.valor - p.desconto - p.renegociado)),
      pago: soma(ps.map((p) => p.pago)),
      saldo: soma(ps.map((p) => p.saldo)),
      atrasado: soma(ps.filter((p) => p.vencimento < hoje).map((p) => p.saldo)),
      parcelas: ps.map(({ cobrancaId, ...p }) => {
        void cobrancaId;
        return p;
      }),
    };
  };

  /** One line per receipt of money. */
  const recibos = (de: (c: LinhaLancamento) => boolean): Pagamento[] => {
    const lista = new Map<string, Pagamento>();
    const somarParte = (r: Pagamento, parcelaId: number) => {
      const todas = daCobranca(r.cobrancaId);
      const p = todas.find((x) => x.id === parcelaId)!;
      const [ordem, total] = ordemNaCobranca(todas, p);
      r.ordemTotal = total;
      if (p.tipo === "exito") r.comExito = true;
      if (contaNaOrdem(p)) r.ordens = [...r.ordens, ordem].sort((a, b) => a - b);
    };
    for (const g of pagamentos) {
      const c = acharCobranca(g.cobrancaId);
      if (!de(c)) continue;
      const k = `${g.recebimentoId}:${g.cobrancaId}`;
      const ja = lista.get(k);
      if (ja) {
        ja.valor += g.valor;
        somarParte(ja, g.parcelaId);
        if (g.comprovante && !ja.temComprovante) Object.assign(ja, { comprovanteDe: g.id, temComprovante: true });
        continue;
      }
      const novo: Pagamento = {
        id: g.id,
        cobrancaId: g.cobrancaId,
        descricao: c.descricao,
        recebimentoId: g.recebimentoId,
        valor: g.valor,
        pagoEm: g.pagoEm,
        forma: g.forma,
        formaId: g.formaId,
        formaNome: g.formaNome,
        vezes: g.vezes,
        observacao: g.observacao,
        comprovanteDe: g.id,
        temComprovante: g.comprovante !== null,
        estornadoEm: g.estornadoEm,
        motivoEstorno: g.motivoEstorno,
        ordens: [],
        ordemTotal: ordemNaCobranca(daCobranca(g.cobrancaId), daCobranca(g.cobrancaId)[0])[1],
        comExito: false,
      };
      somarParte(novo, g.parcelaId);
      lista.set(k, novo);
    }
    return [...lista.values()];
  };
  const maisNovo = (a: { pagoEm: string; id: number }, b: { pagoEm: string; id: number }) =>
    texto(b.pagoEm, a.pagoEm) || b.id - a.id;

  const cobrancaDoHorario = (id: number) => cobrancas.find((c) => c.agendamentoId === id && !c.canceladaEm);
  const horarios = (quais: (a: AgendamentoDeExemplo) => boolean, busca: string): HorarioPendente[] => {
    const q = chaveDoServico(busca);
    return agendamentos
      .filter(
        (a) =>
          a.status !== "cancelado" &&
          !deFora(a.phone) &&
          quais(a) &&
          chaveDoServico(nomeDe(a.phone) ?? a.nome ?? "").includes(q)
      )
      .map((a) => ({
        id: a.id,
        phone: a.phone,
        nomeDoAgendamento: a.nome,
        displayName: null,
        nomeWpp: nomeDe(a.phone),
        servicoId: a.servicoId,
        servicoNome: a.servicoNome,
        inicio: new Date(a.inicio).toISOString(),
        fim: new Date(a.fim).toISOString(),
        preco: precoDoHorario(a),
      }));
  };
  const pendentes = (busca: string) =>
    horarios((a) => a.fim <= o.agora && !respostaDe(a.id) && !cobrancaDoHorario(a.id), busca);
  // An appointment included in a live charge is already in that charge's value.
  const futuros = (busca: string) =>
    horarios((a) => a.fim > o.agora && a.inicio > o.agora - 86_400_000 && respostaDe(a.id)?.situacao !== "incluso", busca);

  /** What the timeline says about the charge of a row (all null with no charge). */
  const dinheiroDaLinha = (c: LinhaLancamento | undefined) => {
    const l = c && lancamentoDe(c);
    const pagas = c ? pagamentos.filter((p) => p.cobrancaId === c.id && !p.estornadoEm).map((p) => p.pagoEm) : [];
    return {
      cobrancaId: l?.id ?? null,
      total: l?.total ?? null,
      pago: l?.pago ?? null,
      saldo: l?.saldo ?? null,
      atrasado: l?.atrasado ?? null,
      ultimoPagamento: pagas.sort().at(-1) ?? null,
      valorBruto: l?.valorBruto ?? null,
      desconto: l?.desconto ?? null,
      canceladaEm: l?.canceladaEm ?? null,
      exitoPercentual: l?.exitoPercentual ?? null,
      exitoSituacao: l?.exitoSituacao ?? null,
    };
  };

  const linhaDoTempo = (phone: string): LinhaDoTempo[] => {
    const grafias = grafiasDe(phone);
    const dele = agendamentos.filter((a) => grafias.includes(a.phone.split("@")[0]));
    const doHorario = dele.map((a): LinhaDoTempo => {
      const r = respostaDe(a.id);
      return {
        ...dinheiroDaLinha(cobrancaDoHorario(a.id)),
        tipo: "horario",
        id: a.id,
        em: new Date(a.inicio).toISOString(),
        agendamentoId: a.id,
        servico: a.servicoNome,
        fim: new Date(a.fim).toISOString(),
        status: a.status ?? "confirmado",
        origem: a.origem ?? "time",
        confirmadoEm: a.confirmadoEm ? new Date(a.confirmadoEm).toISOString() : null,
        resposta: r?.situacao ?? null,
        inclusoCobrancaId: r?.cobrancaId ?? null,
        inclusoDescricao: cobrancas.find((c) => c.id === r?.cobrancaId)?.descricao ?? null,
        preco: precoDoHorario(a),
      };
    });
    const soltas = cobrancas
      .filter((c) => c.phone === phone && c.substituidaPor === null && (c.canceladaEm !== null || !dele.some((a) => a.id === c.agendamentoId)))
      .map((c): LinhaDoTempo => ({
        ...dinheiroDaLinha(c),
        tipo: "cobranca",
        id: c.id,
        em: c.emNaLinha ?? c.criadoEm,
        agendamentoId: c.agendamentoId,
        servico: c.descricao,
        fim: null,
        status: null,
        origem: null,
        confirmadoEm: null,
        resposta: null,
        inclusoCobrancaId: null,
        inclusoDescricao: null,
        preco: null,
      }));
    return [...doHorario, ...soltas];
  };

  const outroNaAgenda = (id: number) => salvos.some((s) => s.ativo && s.naAgenda && s.id !== id);

  /** SQL `financeiro_salvar_servico`: create (`id` null) or edit. */
  const gravarServico = (id: number | null, corpo: DadosDoServico) => {
    soDono("só o dono muda a lista de serviços");
    const p = validar(corpoDoServico, corpo);
    const s = id === null ? null : (salvos.find((x) => x.id === id) ?? recusar("nao_encontrado"));
    const pedido = ["servico", id, p.nome, p.preco, p.naAgenda ?? null, p.duracaoMin ?? null, p.descricao ?? null, p.inclui ?? null, p.combinarAntes ?? null];
    return umaVez(p.chave, pedido, () => {
      if (s && !s.ativo) recusar("nao_encontrado");
      const naAgenda = p.naAgenda ?? s?.naAgenda ?? false;
      const duracaoMin = p.duracaoMin ?? s?.duracaoMin ?? null;
      if (naAgenda && p.nome.length > 80) recusar("nome_longo_da_agenda");
      if (naAgenda && duracaoMin === null) recusar("duracao_invalida");
      if (naAgenda && !s?.naAgenda && salvos.filter((x) => x.ativo && x.naAgenda).length >= SERVICOS_NA_AGENDA_MAX) {
        recusar("limite_da_agenda");
      }
      if (s?.naAgenda && !naAgenda && (o.agendaAtiva ?? true) && !outroNaAgenda(s.id)) recusar("ultimo_servico_da_agenda");
      const outro = salvoComo(p.nome);
      if (outro && outro.id !== id) recusar("servico_repetido");
      const texto = (novo: string | undefined, atual: string | null | undefined) => (novo === undefined ? (atual ?? null) : novo || null);
      const dados = {
        nome: p.nome,
        preco: p.preco,
        naAgenda,
        duracaoMin,
        descricao: texto(p.descricao, s?.descricao),
        inclui: texto(p.inclui, s?.inclui),
        combinarAntes: texto(p.combinarAntes, s?.combinarAntes),
      };
      if (s) {
        Object.assign(s, dados);
        return { servicoId: s.id };
      }
      const novo = { id: seq++, ...dados, ativo: true };
      salvos.push(novo);
      return { servicoId: novo.id };
    });
  };

  /** SQL `financeiro_salvar_forma`: create (`id` null), rename, turn off or on. */
  const gravarForma = (id: number | null, corpo: { chave: string; nome: string; ativa: boolean }) => {
    soDono("só o dono muda as formas de pagamento");
    const p = validar(corpoDaForma, corpo);
    const atual = id === null ? null : (personalizadas.find((x) => x.id === id) ?? recusar("nao_encontrado"));
    return umaVez(p.chave, ["forma", id, p.nome, p.ativa], () => {
      if (nomeDeFormaReservado(p.nome)) recusar("forma_repetida");
      const outraLigada = personalizadas.some((x) => x.ativa && x.id !== id);
      if (atual?.ativa && !p.ativa && (config ?? FORMAS_PADRAO).formas.length === 0 && !outraLigada) recusar("ultima_forma");
      const repetida = personalizadas.some(
        (x) => x.ativa && x.id !== id && chaveDoServico(x.nome) === chaveDoServico(p.nome)
      );
      if (p.ativa && repetida) recusar("forma_repetida");
      if (atual) {
        Object.assign(atual, { nome: p.nome, ativa: p.ativa });
        return { formaId: atual.id };
      }
      const nova = { id: seq++, nome: p.nome, ativa: p.ativa };
      personalizadas.push(nova);
      return { formaId: nova.id };
    });
  };

  return {
    async contatos(busca) {
      const q = busca.trim().toLowerCase();
      if (q.length < 2) return [];
      return contatos.filter((c) => c.nome.toLowerCase().includes(q) || c.phone.includes(q)).slice(0, 8);
    },
    async resumo(r) {
      doDono();
      const vivos = pagamentos.filter((p) => !p.estornadoEm);
      const abertas = parcelas.filter((p) => p.saldo > 0);
      const contas = despesas.filter((d) => !d.canceladaEm);
      const doPeriodo = vivos.filter((p) => contem(r, p.pagoEm));
      const entrou = soma(doPeriodo.map((p) => p.valor));
      const contasPagas = soma(contas.filter((d) => d.pagoEm && contem(r, d.pagoEm)).map((d) => d.valor));
      const colunas = new Map<string, { dia: string; entrou: number; saiu: number }>();
      const naColuna = (dia: string, qual: "entrou" | "saiu", valor: number) => {
        if (!contem(r.grafico, dia)) return;
        const k = porMes(r.grafico) ? `${dia.slice(0, 7)}-01` : dia;
        const c = colunas.get(k) ?? { dia: k, entrou: 0, saiu: 0 };
        c[qual] += valor;
        colunas.set(k, c);
      };
      for (const p of vivos) naColuna(p.pagoEm, "entrou", p.valor);
      for (const d of contas) if (d.pagoEm) naColuna(d.pagoEm, "saiu", d.valor);
      return {
        entrou,
        entrouAntes: soma(vivos.filter((p) => contem(r.antes, p.pagoEm)).map((p) => p.valor)),
        aReceber: soma(abertas.filter((p) => devidaNoPeriodo(r, p.vencimento, hoje)).map((p) => p.saldo)),
        atrasado: soma(abertas.filter((p) => p.vencimento < hoje).map((p) => p.saldo)),
        contasPagas,
        contasAPagar: soma(
          contas.filter((d) => !d.pagoEm && devidaNoPeriodo(r, d.vencimento, hoje)).map((d) => d.valor)
        ),
        sobra: entrou - contasPagas,
        contasAtrasadas: soma(contas.filter((d) => !d.pagoEm && d.vencimento < hoje).map((d) => d.valor)),
        grafico: [...colunas.values()].sort((a, b) => texto(a.dia, b.dia)),
        formas: [...new Set(doPeriodo.map((p) => `${p.forma}:${p.formaId ?? ""}`))]
          .map((k) => {
            const dela = doPeriodo.filter((p) => `${p.forma}:${p.formaId ?? ""}` === k);
            const { forma, formaId } = dela[0];
            return { forma, formaId, formaNome: nomeDaForma(formaId), valor: soma(dela.map((p) => p.valor)) };
          })
          .sort((a, b) => b.valor - a.valor || texto(a.forma, b.forma) || (a.formaId ?? 0) - (b.formaId ?? 0)),
      };
    },
    async parcelas({ filtro, busca, periodo }, qual, n = PAGINA_FINANCEIRO) {
      const q = chaveDoServico(busca);
      const linhas = parcelas
        .filter(
          (p) =>
            p.saldo > 0 &&
            (filtro === "no_periodo"
              ? !!periodo && devidaNoPeriodo(periodo, p.vencimento, hoje)
              : filtro === "aberto" || estadoDaParcela(p, hoje) === "atrasada")
        )
        .map(linhaDe)
        .filter((l) => !deFora(l.phone) && chaveDoServico(`${l.contatoNome ?? ""} ${l.referencia ?? ""}`).includes(q));
      return numerada(linhas, qual, n, (a, b) => texto(a.vencimento, b.vencimento) || a.id - b.id);
    },
    async recebidos({ periodo, busca }, qual, n = PAGINA_FINANCEIRO) {
      const q = chaveDoServico(busca);
      const linhas = recibos((c) => !deFora(c.phone))
        .filter((g) => !g.estornadoEm && contem(periodo, g.pagoEm))
        .map(({ estornadoEm, motivoEstorno, ...g }): Recebido => {
          void estornadoEm;
          void motivoEstorno;
          const c = acharCobranca(g.cobrancaId);
          return { ...g, phone: c.phone, contatoNome: c.contatoNome, referencia: c.referencia };
        })
        .filter((g) => chaveDoServico([g.contatoNome, g.referencia, g.descricao].filter(Boolean).join(" ")).includes(q));
      return numerada(linhas, qual, n, maisNovo);
    },
    async historico(cobrancaId, depois, n = PAGINA_FINANCEIRO) {
      if (!ehDono()) return [];
      const linhas = eventos
        .filter((e) => e.cobrancaId === cobrancaId)
        .map((e): Evento => ({ id: e.id, acao: e.acao, porNome: e.porNome, criadoEm: e.criadoEm }));
      return pagina(linhas, depois, n, (a, b) => b.id - a.id);
    },
    async lancamento(id) {
      const c = cobrancas.find((x) => x.id === id);
      return c ? lancamentoDe(c) : null;
    },
    async lancamentos(phone, depois, n = PAGINA_FINANCEIRO) {
      const dono = donoDoFone(phone);
      return pagina(cobrancas.filter((c) => c.phone === dono).map(lancamentoDe), depois, n, (a, b) => b.id - a.id);
    },
    async pagamentos(de, depois, n = PAGINA_FINANCEIRO) {
      return pagina(recibos((c) => ("phone" in de ? c.phone === de.phone : c.id === de.cobrancaId)), depois, n, maisNovo);
    },
    async resumoDoContato(phone) {
      const deles = cobrancas.filter((c) => c.phone === phone).map(lancamentoDe);
      return {
        total: soma(deles.map((c) => c.total)),
        pago: soma(deles.map((c) => c.pago)),
        saldo: soma(deles.map((c) => c.saldo)),
        atrasado: soma(deles.map((c) => c.atrasado)),
      };
    },
    async abertos(phones) {
      const vivas = cobrancas.filter((c) => !c.canceladaEm && c.phone !== null);
      return Object.fromEntries(
        phones.flatMap((phone) => {
          const deles = vivas.filter((c) => c.phone === phone).map(lancamentoDe);
          if (!deles.length) return [];
          return [[phone, { saldo: soma(deles.map((c) => c.saldo)), atrasado: soma(deles.map((c) => c.atrasado)), pago: soma(deles.map((c) => c.pago)) }]];
        })
      );
    },
    async abertoDoContato(phone) {
      const deles = cobrancas.filter((c) => c.phone === phone);
      const linhas = deles.flatMap((c) => {
        const ps = daCobranca(c.id);
        const abertas = ps.filter((p) => p.saldo > 0).sort((a, b) => texto(a.vencimento, b.vencimento) || a.id - b.id);
        if (!abertas.length) return [];
        const primeira = abertas[0];
        const [ordem, ordemTotal] = ordemNaCobranca(ps, primeira);
        const atrasadas = abertas.filter((p) => p.vencimento < hoje);
        return [
          {
            cobrancaId: c.id,
            descricao: c.descricao,
            saldo: soma(abertas.map((p) => p.saldo)),
            atrasado: soma(atrasadas.map((p) => p.saldo)),
            atrasadas: atrasadas.length,
            tipo: primeira.tipo,
            ordem,
            ordemTotal,
            vencimento: primeira.vencimento,
            parcela: primeira.saldo,
          },
        ];
      });
      linhas.sort((a, b) => texto(a.vencimento, b.vencimento) || a.cobrancaId - b.cobrancaId);
      return { ultima: deles.length ? Math.max(...deles.map((c) => c.id)) : null, linhas };
    },
    async faltaLancar(busca, qual, n = PAGINA_FINANCEIRO) {
      return numerada(pendentes(busca), qual, n, (a, b) => texto(b.inicio, a.inicio) || b.id - a.id);
    },
    async faltaLancarTotal(busca = "") {
      return Math.min(pendentes(busca).length, 100);
    },
    async previstos(busca, qual, n = PAGINA_FINANCEIRO) {
      return numerada(futuros(busca), qual, n, (a, b) => texto(a.inicio, b.inicio) || a.id - b.id);
    },
    async previstosTotal(busca = "") {
      const lista = futuros(busca);
      return {
        quantidade: lista.length,
        soma: soma(lista.map((h) => h.preco ?? 0)),
        semValor: lista.filter((h) => h.preco === null).length,
      };
    },
    async linhaDoTempo(phone, depois, n = PAGINA_FINANCEIRO) {
      return pagina(linhaDoTempo(phone), depois, n, (a, b) => texto(b.em, a.em) || texto(b.tipo, a.tipo) || b.id - a.id);
    },
    async formas() {
      return formasDaEmpresa();
    },
    async precoDoHorario(servicoId, servicoNome) {
      return precoDoHorario({ servicoId, servicoNome });
    },
    async doHorario(agendamentoId) {
      const r = respostaDe(agendamentoId);
      return {
        situacao: r?.situacao ?? null,
        cobrancaId: cobrancaDoHorario(agendamentoId)?.id ?? null,
        inclusoEm: r?.cobrancaId ?? null,
      };
    },
    async despesas({ situacao, periodo }, qual, n = PAGINA_FINANCEIRO) {
      if (!ehDono()) return { itens: [], total: 0 };
      const pagas = situacao === "pagas";
      const lista = despesas
        .filter((d) => !d.canceladaEm && (pagas ? d.pagoEm && (!periodo || contem(periodo, d.pagoEm)) : !d.pagoEm && (situacao !== "no_periodo" || !periodo || devidaNoPeriodo(periodo, d.vencimento, hoje))))
        .map((d) => ({ id: d.id, descricao: d.descricao, valor: d.valor, vencimento: d.vencimento, pagoEm: d.pagoEm }));
      return numerada(lista, qual, n, (a, b) =>
        pagas ? texto(b.pagoEm ?? "", a.pagoEm ?? "") || b.id - a.id : texto(a.vencimento, b.vencimento) || a.id - b.id
      );
    },
    async buscarServicos(busca) {
      const q = chaveDoServico(busca);
      return salvos
        .filter((s) => s.ativo && chaveDoServico(s.nome).includes(q))
        .map((s) => ({ nome: s.nome, preco: s.preco }))
        .sort((a, b) => chaveDoServico(a.nome).localeCompare(chaveDoServico(b.nome)))
        .slice(0, PAGINA_FINANCEIRO);
    },
    async servicos(busca, qual, n = PAGINA_FINANCEIRO) {
      const q = chaveDoServico(busca);
      const lista = salvos
        .filter((s) => s.ativo && chaveDoServico(s.nome).includes(q))
        .map((s): Servico => ({
          id: s.id, nome: s.nome, preco: s.preco, naAgenda: s.naAgenda, duracaoMin: s.duracaoMin,
          descricao: s.descricao, inclui: s.inclui, combinarAntes: s.combinarAntes,
        }));
      return numerada(lista, qual, n, (a, b) => chaveDoServico(a.nome).localeCompare(chaveDoServico(b.nome)) || a.id - b.id);
    },

    // ----- writes ------------------------------------------------------------
    async criar(c) {
      return criarCobranca(c);
    },
    async corrigir(cobrancaId, corpo) {
      soDono("só o dono pode corrigir uma cobrança");
      const c = validar(corpoDaCorrecao, corpo) as Correcao;
      const antiga = acharCobranca(cobrancaId);
      const repetida = cobrancas.find((x) => x.chave === c.chave);
      if (repetida) {
        if (antiga.substituidaPor !== repetida.id) recusar("chave_reusada");
      } else {
        if (chaves.has(c.chave)) recusar("chave_reusada");
        exigirViva(antiga);
        if (temPagamento(cobrancaId)) recusar("tem_pagamento");
      }
      const novo: NovaCobranca = { ...c, agendamentoId: antiga.agendamentoId ?? undefined };
      // The old one stops being live so the appointment is free for the new one.
      const antes = antiga.canceladaEm;
      antiga.canceladaEm = antes ?? iso();
      let r: { cobrancaId: number; parcelaIds: number[] };
      try {
        r = gravarCobranca(novo, antiga.phone, antiga.contatoNome);
      } catch (e) {
        antiga.canceladaEm = antes;
        throw e;
      }
      if (!repetida) {
        cancelarParcelas(daCobranca(cobrancaId));
        antiga.substituidaPor = r.cobrancaId;
        // What was "Já incluso" in the old charge is in the new one.
        for (const x of resolvidos.values()) if (x.cobrancaId === cobrancaId) x.cobrancaId = r.cobrancaId;
        anotar(cobrancaId, "corrigir_cobranca");
        anotar(r.cobrancaId, "correcao_de");
      }
      return r;
    },
    async receber(cobrancaId, r) {
      return receber(cobrancaId, r);
    },
    async estornar(cobrancaId, corpo) {
      soDono("só o dono pode desfazer um pagamento");
      const p = validar(corpoDoEstorno, corpo);
      return naCobranca(cobrancaId, p.chave, ["estornar", p.recebimentoId], () => {
        const linhas = pagamentos.filter((x) => x.cobrancaId === cobrancaId && x.recebimentoId === p.recebimentoId);
        if (!linhas.length) recusar("nao_encontrado");
        const vivas = linhas.filter((x) => !x.estornadoEm);
        if (!vivas.length) recusar("ja_estornado");
        for (const x of vivas) {
          x.estornadoEm = iso();
          x.motivoEstorno = p.motivo;
          const q = parcelas.find((y) => y.id === x.parcelaId)!;
          q.pago -= x.valor;
          acertar(q);
        }
        anotar(cobrancaId, "estornar");
        return {
          recebimentoId: p.recebimentoId,
          valor: soma(vivas.map((x) => x.valor)),
          partes: vivas.map((x) => ({ pagamentoId: x.id, parcelaId: x.parcelaId, valor: x.valor })),
        };
      });
    },
    async descontar(cobrancaId, corpo) {
      soDono("só o dono pode dar desconto");
      const p = validar(corpoDoDesconto, corpo);
      return naCobranca(cobrancaId, p.chave, ["descontar", p.valor], (c) => {
        const d = distribuirDesconto(daCobranca(cobrancaId), p.valor);
        if (!d.cabe) recusar("sem_saldo");
        if (d.excesso > 0) recusar("desconto_acima", d.cabe);
        for (const { parcela: alvo, valor } of d.partes) {
          const q = parcelas.find((x) => x.id === alvo.id)!;
          q.desconto += valor;
          acertar(q);
        }
        c.desconto += p.valor;
        c.descontoMotivo = p.motivo;
        anotar(cobrancaId, "descontar");
        return { saldo: d.cabe - p.valor, partes: d.partes.map((x) => ({ parcelaId: x.parcela.id, valor: x.valor })) };
      });
    },
    async renegociar(cobrancaId, corpo) {
      soDono("só o dono pode renegociar");
      const p = validar(corpoDaRenegociacao, corpo);
      return naCobranca(cobrancaId, p.chave, ["renegociar", p.parcelas], () => {
        const abertas = daCobranca(cobrancaId).filter((x) => x.saldo > 0);
        const aberto = soma(abertas.map((x) => x.saldo));
        if (!aberto) recusar("sem_saldo");
        const diferenca = diferencaDaSoma(aberto, p.parcelas);
        if (diferenca !== 0) recusar("soma_diferente", diferenca);
        for (const x of abertas) {
          x.renegociado += x.saldo;
          acertar(x);
        }
        const parcelaIds = p.parcelas.map((n) => parcela(cobrancaId, "parte", n.vencimento, n.valor).id);
        anotar(cobrancaId, "renegociar");
        return { renegociado: aberto, parcelaIds };
      });
    },
    async cancelar(cobrancaId, corpo) {
      soDono("só o dono pode cancelar uma cobrança");
      const p = validar(corpoDoCancelamento, corpo);
      return naCobranca(cobrancaId, p.chave, ["cancelar"], (c) => {
        if (temPagamento(cobrancaId)) recusar("tem_pagamento");
        c.canceladaEm = iso();
        c.motivoCancelamento = p.motivo;
        cancelarParcelas(daCobranca(cobrancaId));
        anotar(cobrancaId, "cancelar_cobranca");
        return { cobrancaId };
      });
    },
    async definirExito(cobrancaId, corpo) {
      const p = validar(corpoDoExito, corpo);
      return naCobranca(cobrancaId, p.chave, ["exito", p.base, p.vencimento ?? null], (c) => {
        if (c.exitoPercentual === null) recusar("sem_exito_na_cobranca");
        const antigas = parcelas.filter((x) => x.cobrancaId === cobrancaId && x.tipo === "exito" && !x.canceladaEm);
        if (antigas.some((x) => x.pago > 0 || x.renegociado > 0)) recusar("exito_com_pagamento");
        const valor = p.base === null ? null : valorDoExito(p.base, c.exitoPercentual!);
        if (valor !== null && valor <= 0) recusar("parcela_zero");
        c.desconto -= soma(antigas.map((x) => x.desconto));
        cancelarParcelas(antigas);
        c.exitoSituacao = valor === null ? "sem_exito" : "definido";
        const parcelaId = valor === null ? null : parcela(cobrancaId, "exito", p.vencimento!, valor).id;
        anotar(cobrancaId, "definir_exito");
        return { parcelaId, valor };
      });
    },
    async resolverHorario(agendamentoId, corpo) {
      const p = validar(corpoDoHorario, corpo);
      const ag = agendamentos.find((a) => a.id === agendamentoId) ?? recusar("nao_encontrado");
      const inclusa = p.cobrancaId === undefined ? undefined : acharCobranca(p.cobrancaId);
      return umaVez(p.chave, ["horario", agendamentoId, p.situacao, p.cobrancaId ?? null], () => {
        if (p.situacao === null) resolvidos.delete(agendamentoId);
        else {
          if (ag.status === "cancelado" || (p.situacao === "faltou" && ag.fim > o.agora)) recusar("horario_nao_cobravel");
          if (cobrancaDoHorario(agendamentoId)) recusar("horario_ja_lancado");
          if (inclusa && (inclusa.canceladaEm || !inclusa.phone || !grafiasDe(inclusa.phone).includes(ag.phone.split("@")[0]))) {
            recusar("nao_encontrado");
          }
          resolvidos.set(agendamentoId, { situacao: p.situacao, cobrancaId: inclusa?.id ?? null });
        }
        return { agendamentoId, situacao: p.situacao, ...(inclusa ? { cobrancaId: inclusa.id } : {}) };
      });
    },
    async criarServico(p) {
      return gravarServico(null, p);
    },
    async salvarServico(id, p) {
      return gravarServico(id, p);
    },
    async salvarFormas(corpo) {
      soDono("só o dono muda as formas de pagamento");
      const p = validar(corpoDasFormas, corpo);
      const formas = FORMAS_PADRAO.formas.filter((f) => p.formas.includes(f));
      return umaVez(p.chave, ["formas", formas, p.vezesMaximo], () => {
        if (!formas.length && !personalizadas.some((x) => x.ativa)) recusar("ultima_forma");
        config = { formas, vezesMaximo: p.vezesMaximo };
        return { formas, vezesMaximo: p.vezesMaximo };
      });
    },
    async criarForma(p) {
      return gravarForma(null, p);
    },
    async salvarForma(id, p) {
      return gravarForma(id, p);
    },
    async removerServico(id, p) {
      soDono("só o dono muda a lista de serviços");
      const s = salvos.find((x) => x.id === id) ?? recusar("nao_encontrado");
      return umaVez(p.chave, ["remover_servico", id], () => {
        if (!s.ativo) recusar("nao_encontrado");
        if (s.naAgenda && (o.agendaAtiva ?? true) && !outroNaAgenda(s.id)) recusar("ultimo_servico_da_agenda");
        s.ativo = false;
        return { servicoId: id };
      });
    },
    async criarDespesa(corpo) {
      soDono("só o dono vê as contas a pagar");
      const p = validar(corpoDaDespesa, corpo);
      return umaVez(p.chave, ["despesa", p.descricao, p.valor, p.vencimento], () => {
        const despesaId = seq++;
        despesas.push({ id: despesaId, descricao: p.descricao, valor: p.valor, vencimento: p.vencimento, pagoEm: null, canceladaEm: null });
        return { despesaId };
      });
    },
    async mudarDespesa(id, corpo) {
      soDono("só o dono vê as contas a pagar");
      const m = validar(corpoDaMudancaDaDespesa, corpo);
      const d = despesas.find((x) => x.id === id) ?? recusar("nao_encontrado");
      const { chave, ...pedido } = m;
      return umaVez(chave, ["mudar_despesa", id, pedido], () => {
        if (d.canceladaEm) recusar("despesa_cancelada");
        if (m.acao === "desfazer") {
          if (!d.pagoEm) recusar("despesa_aberta");
          d.pagoEm = null;
        } else if (m.acao === "cancelar") d.canceladaEm = iso();
        else {
          if (d.pagoEm) recusar("despesa_paga");
          if (m.acao === "editar") Object.assign(d, { descricao: m.descricao, valor: m.valor, vencimento: m.vencimento });
          else {
            if ((m.pagoEm ?? hoje) > hoje) recusar("data_futura");
            d.pagoEm = m.pagoEm ?? hoje;
          }
        }
        return m.acao === "pagar" || m.acao === "desfazer" ? { despesaId: id, pagoEm: d.pagoEm } : { despesaId: id };
      });
    },
    async anexarComprovante(pagamentoId, arquivo, chave) {
      const e = validar(corpoDoEnvioDoComprovante, { chave, tipo: arquivo.type, tamanho: arquivo.size });
      const p = pagamentos.find((x) => x.id === pagamentoId) ?? recusar("nao_encontrado");
      const marca = [chave, e.tipo, e.tamanho].join("|");
      if (p.comprovante && p.comprovante !== marca && !ehDono()) recusar("comprovante_so_dono");
      const antes = chaves.get(chave);
      if (antes) {
        if (antes.pedido !== JSON.stringify(["comprovante", pagamentoId]) || p.comprovante !== marca) recusar("chave_reusada");
        return;
      }
      if (acharCobranca(p.cobrancaId).anonimizadaEm) recusar("cobranca_anonimizada");
      p.comprovante = marca;
      chaves.set(chave, { pedido: JSON.stringify(["comprovante", pagamentoId]), resultado: null });
      anotar(p.cobrancaId, "anexar_comprovante");
    },
    async abrirComprovante(pagamentoId) {
      const p = pagamentos.find((x) => x.id === pagamentoId);
      if (!p?.comprovante) recusar("nao_encontrado");
      return "about:blank#comprovante";
    },
  };
}
