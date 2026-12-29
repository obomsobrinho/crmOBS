import type { z } from "zod";
import { ErroDaApi } from "@/lib/query/erro";
import {
  FORMAS,
  PAGINA_FINANCEIRO,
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
  type SituacaoDoHorario,
  type TipoDeParcela,
} from "@/lib/financeiro";
import { grafiasDeDigitos } from "@/lib/avisos";
import { diaIsoSP, inicioDoDiaSP, somarDias } from "@/lib/fuso";
import { recusa, type CodigoDoFinanceiro } from "../erros";
import {
  corpoDaCobranca,
  corpoDaCorrecao,
  corpoDaDespesa,
  corpoDaMudancaDaDespesa,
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
import { type Intervalo, contem, porMes } from "@/lib/financeiro-periodo";
import type {
  AcaoDoHistorico,
  Correcao,
  Despesa,
  Evento,
  FonteFinanceiro,
  HorarioPendente,
  Lancamento,
  LinhaDeParcela,
  NovaCobranca,
  Pagamento,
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
}

export interface OpcoesDaMemoria {
  agora: number;
  empresa?: EmpresaDeExemplo;
  vazio?: boolean;
  /** Saved services instead of the example's (the agenda preview has its own names). */
  servicos?: [string, number | null][];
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

/** The saved services of the example (cents). */
const SERVICOS: Record<EmpresaDeExemplo, [string, number | null][]> = {
  clinica: [["Avaliação", 25000], ["Retorno", 12000], ["Ajuste", null]],
  advocacia: [["Contrato de locação", 80000], ["Consulta inicial", 30000]],
};
/** Active services of the agenda that are not in the saved list: they also show in the search. */
const DA_AGENDA: Record<EmpresaDeExemplo, string[]> = { clinica: ["Limpeza"], advocacia: ["Reunião"] };

type CamposDoLancamento = Omit<Lancamento, "total" | "pago" | "saldo" | "atrasado" | "parcelas">;
interface LinhaLancamento extends CamposDoLancamento {
  agendamentoId: number | null;
  chave: string;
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
  const resolvidos = new Map<number, SituacaoDoHorario>();
  /** One key per write, like `financeiro_eventos.chave`. */
  const chaves = new Map<string, { pedido: string; resultado: unknown }>();
  let seq = 1;
  const salvos: LinhaServico[] = o.vazio
    ? []
    : (o.servicos ?? SERVICOS[empresa]).map(([nome, preco]) => ({ id: seq++, nome, preco, ativo: true }));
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

  /** The period running today also owes what is late from earlier ones. */
  const devidaNo = (p: Intervalo, vencimento: string) => vencimento <= p.ate && (vencimento >= p.de || contem(p, hoje));
  const salvoComo = (nome: string) => salvos.find((s) => s.ativo && chaveDoServico(s.nome) === chaveDoServico(nome));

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
        if (ag.fim > o.agora) recusar("horario_nao_cobravel");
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
        if (!salvoComo(i.nome)) salvos.push({ id: seq++, nome: i.nome, preco: i.valor || null, ativo: true });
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
    const pedido = ["receber", r.valor, r.pagoEm ?? null, r.forma, r.parcelaId ?? null, vezes];
    return naCobranca(cobrancaId, r.chave, pedido, () => {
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
    const pagar = (cobrancaId: number, valor: number, quando: string, forma: Pagamento["forma"], vezes?: number) =>
      receber(cobrancaId, { chave: semente(), valor, forma, vezes, pagoEm: quando });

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
      criar(1, [["Manutenção", 45000]], [[dia(3), 15000], [somarMeses(dia(3), 1), 15000], [somarMeses(dia(3), 2), 15000]]);
      criar(2, [["Avaliação e limpeza", 25000]], [[dia(5), 25000]]);
      const paga = criar(3, [["Ajuste", 18000]], [[dia(-2), 18000]]);
      pagar(paga, 18000, hoje, "dinheiro");
      const parcial = criar(4, [["Restauração", 42000]], [[dia(-3), 42000]]);
      pagar(parcial, 10000, dia(-3), "cartao_debito");
    } else {
      const acao = criar(0, [["Ação trabalhista", 250000]], [[dia(-20), 150000], [dia(10), 100000]], {
        referencia: "0001234-56.2027",
        exitoPercentual: 30,
      });
      pagar(acao, 150000, dia(-20), "transferencia");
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

  const lancamentoDe = ({ agendamentoId, chave, ...c }: LinhaLancamento): Lancamento => {
    void agendamentoId;
    void chave;
    const ps = daCobranca(c.id);
    const vivas = ps.filter((p) => !p.canceladaEm);
    return {
      ...c,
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

  const pendentes = (): HorarioPendente[] =>
    agendamentos
      .filter(
        (a) =>
          a.fim <= o.agora &&
          !deFora(a.phone) &&
          !resolvidos.has(a.id) &&
          !cobrancas.some((c) => c.agendamentoId === a.id && !c.canceladaEm)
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
        preco: salvoComo(a.servicoNome)?.preco ?? null,
      }));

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
        aReceber: soma(abertas.filter((p) => contem(r, p.vencimento)).map((p) => p.saldo)),
        atrasado: soma(abertas.filter((p) => p.vencimento < hoje).map((p) => p.saldo)),
        contasPagas,
        contasAPagar: soma(
          contas.filter((d) => !d.pagoEm && devidaNo(r, d.vencimento)).map((d) => d.valor)
        ),
        sobra: entrou - contasPagas,
        emAberto: soma(abertas.map((p) => p.saldo)),
        grafico: [...colunas.values()].sort((a, b) => texto(a.dia, b.dia)),
        formas: FORMAS.map((forma) => ({ forma, valor: soma(doPeriodo.filter((p) => p.forma === forma).map((p) => p.valor)) }))
          .filter((f) => f.valor > 0)
          .sort((a, b) => b.valor - a.valor || texto(a.forma, b.forma)),
      };
    },
    async parcelas({ filtro, busca, periodo }, depois, n = PAGINA_FINANCEIRO) {
      const q = chaveDoServico(busca);
      const linhas = parcelas
        .filter(
          (p) =>
            p.saldo > 0 &&
            (filtro === "no_periodo"
              ? !!periodo && contem(periodo, p.vencimento)
              : estadoDaParcela(p, hoje) === (filtro === "atrasadas" ? "atrasada" : "a_vencer"))
        )
        .map(linhaDe)
        .filter((l) => !deFora(l.phone) && chaveDoServico(`${l.contatoNome ?? ""} ${l.referencia ?? ""}`).includes(q));
      return pagina(linhas, depois, n, (a, b) => texto(a.vencimento, b.vencimento) || a.id - b.id);
    },
    async recebidos({ periodo, busca }, depois, n = PAGINA_FINANCEIRO) {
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
      return pagina(linhas, depois, n, maisNovo);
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
      return pagina(cobrancas.filter((c) => c.phone === phone).map(lancamentoDe), depois, n, (a, b) => b.id - a.id);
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
    async faltaLancar(depois, n = PAGINA_FINANCEIRO) {
      return pagina(pendentes(), depois, n, (a, b) => texto(b.inicio, a.inicio) || b.id - a.id);
    },
    async faltaLancarTotal() {
      return Math.min(pendentes().length, 100);
    },
    async doHorario(agendamentoId) {
      return {
        situacao: resolvidos.get(agendamentoId) ?? null,
        cobrancaId: cobrancas.find((c) => c.agendamentoId === agendamentoId && !c.canceladaEm)?.id ?? null,
      };
    },
    async despesas({ situacao, periodo }, depois, n = PAGINA_FINANCEIRO) {
      if (!ehDono()) return [];
      const pagas = situacao === "pagas";
      const lista = despesas
        .filter((d) => !d.canceladaEm && (pagas ? d.pagoEm && (!periodo || contem(periodo, d.pagoEm)) : !d.pagoEm && (situacao !== "no_periodo" || !periodo || devidaNo(periodo, d.vencimento))))
        .map((d) => ({ id: d.id, descricao: d.descricao, valor: d.valor, vencimento: d.vencimento, pagoEm: d.pagoEm }));
      return pagina(lista, depois, n, (a, b) =>
        pagas ? texto(b.pagoEm ?? "", a.pagoEm ?? "") || b.id - a.id : texto(a.vencimento, b.vencimento) || a.id - b.id
      );
    },
    async buscarServicos(busca) {
      const q = chaveDoServico(busca);
      const daAgenda = DA_AGENDA[empresa].filter((nome) => !o.vazio && !salvoComo(nome)).map((nome) => ({ nome, preco: null }));
      return [...salvos.filter((s) => s.ativo).map((s) => ({ nome: s.nome, preco: s.preco })), ...daAgenda]
        .filter((s) => chaveDoServico(s.nome).includes(q))
        .sort((a, b) => chaveDoServico(a.nome).localeCompare(chaveDoServico(b.nome)))
        .slice(0, PAGINA_FINANCEIRO);
    },
    async servicos(busca, depois, n = PAGINA_FINANCEIRO) {
      const q = chaveDoServico(busca);
      const lista = salvos
        .filter((s) => s.ativo && chaveDoServico(s.nome).includes(q))
        .map((s) => ({ id: s.id, nome: s.nome, preco: s.preco }));
      return pagina(lista, depois, n, (a, b) => chaveDoServico(a.nome).localeCompare(chaveDoServico(b.nome)) || a.id - b.id);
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
      return umaVez(p.chave, ["horario", agendamentoId, p.situacao], () => {
        if (p.situacao === null) resolvidos.delete(agendamentoId);
        else {
          if (ag.fim > o.agora) recusar("horario_nao_cobravel");
          if (cobrancas.some((c) => c.agendamentoId === agendamentoId && !c.canceladaEm)) recusar("horario_ja_lancado");
          resolvidos.set(agendamentoId, p.situacao);
        }
        return { agendamentoId, situacao: p.situacao };
      });
    },
    async salvarServico(id, corpo) {
      soDono("só o dono muda a lista de serviços");
      const p = validar(corpoDoServico, corpo);
      const s = salvos.find((x) => x.id === id) ?? recusar("nao_encontrado");
      return umaVez(p.chave, ["servico", id, p.nome, p.preco], () => {
        if (!s.ativo) recusar("nao_encontrado");
        const outro = salvoComo(p.nome);
        if (outro && outro.id !== id) recusar("servico_repetido");
        Object.assign(s, { nome: p.nome, preco: p.preco });
        return { servicoId: id };
      });
    },
    async removerServico(id, p) {
      soDono("só o dono muda a lista de serviços");
      const s = salvos.find((x) => x.id === id) ?? recusar("nao_encontrado");
      return umaVez(p.chave, ["remover_servico", id], () => {
        if (!s.ativo) recusar("nao_encontrado");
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
