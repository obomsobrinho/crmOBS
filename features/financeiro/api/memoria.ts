import { ErroDaApi } from "@/lib/query/erro";
import {
  PAGINA_FINANCEIRO,
  chaveDoServico,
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
import { diaIsoSP, inicioDoDiaSP, somarDias } from "@/lib/fuso";
import { recusa, type CodigoDoFinanceiro } from "../erros";
import type {
  Despesa,
  FonteFinanceiro,
  HorarioPendente,
  Lancamento,
  LinhaDeParcela,
  NovaCobranca,
  Pagamento,
  Parcela,
  Recebimento,
  Servico,
} from "./fonte";

/**
 * The same interface as the database source, in memory, for `/design` (no database, no routes).
 * The charging rules come from `lib/financeiro.ts`; refusals use the same codes and sentences as
 * the routes. Fake phones only (area code 00).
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
  dono?: boolean;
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
}
interface LinhaParcela extends Parcela {
  cobrancaId: number;
  quitadaEm: string | null;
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
  comprovante: string | null;
  estornadoEm: string | null;
  motivoEstorno: string | null;
}
interface LinhaDespesa extends Despesa {
  canceladaEm: string | null;
}

const recusar = (codigo: CodigoDoFinanceiro, detalhe?: number): never => {
  const r = recusa(codigo, detalhe === undefined ? null : String(detalhe));
  throw new ErroDaApi(r.status, r.frase, codigo);
};

/** One keyset page of an already filtered and ordered list. */
function pagina<T extends { id: number }>(linhas: T[], depois: T | null, n: number): T[] {
  const i = depois ? linhas.findIndex((l) => l.id === depois.id) + 1 : 0;
  return linhas.slice(i, i + n);
}

export function fonteDaMemoriaFinanceiro(o: OpcoesDaMemoria): FonteFinanceiro & {
  contatos(busca: string): Promise<{ phone: string; nome: string | null }[]>;
} {
  const empresa = o.empresa ?? "clinica";
  const dono = o.dono ?? true;
  const hoje = diaIsoSP(o.agora);
  const contatos = CONTATOS_DE_EXEMPLO[empresa].map((c, i) =>
    i === 0 && o.telefoneDoContato ? { ...c, phone: o.telefoneDoContato } : c
  );
  const cobrancas: LinhaLancamento[] = [];
  const parcelas: LinhaParcela[] = [];
  const pagamentos: LinhaPagamento[] = [];
  const despesas: LinhaDespesa[] = [];
  const resolvidos = new Map<number, SituacaoDoHorario>();
  const chaves = new Map<string, unknown>();
  let seq = 1;
  const salvos: Servico[] = o.vazio ? [] : (o.servicos ?? SERVICOS[empresa]).map(([nome, preco]) => ({ id: seq++, nome, preco }));
  const iso = () => new Date(o.agora).toISOString();
  const nomeDe = (phone: string) => contatos.find((c) => c.phone === phone)?.nome ?? null;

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
      numero: parcelas.filter((x) => x.cobrancaId === cobrancaId).length + 1,
      tipo,
      vencimento,
      valor,
      desconto: 0,
      renegociado: 0,
      pago: 0,
      saldo: valor,
      quitadaEm: null,
      canceladaEm: null,
    };
    parcelas.push(p);
    return p;
  };

  const acertar = (p: LinhaParcela, dia: string = hoje) => {
    p.saldo = saldoDaParcela(p);
    p.quitadaEm = p.saldo === 0 && p.pago > 0 && !p.canceladaEm ? (p.quitadaEm ?? `${dia}T15:00:00.000Z`) : null;
  };

  const salvoComo = (nome: string) => salvos.find((s) => chaveDoServico(s.nome) === chaveDoServico(nome));

  const criarCobranca = (c: NovaCobranca) => {
    const ag = c.agendamentoId ? agendamentos.find((a) => a.id === c.agendamentoId) : undefined;
    if (c.agendamentoId) {
      if (!ag || ag.fim > o.agora) recusar("horario_nao_cobravel");
      if (cobrancas.some((x) => x.agendamentoId === c.agendamentoId && !x.canceladaEm)) recusar("horario_ja_lancado");
    }
    const phone = ag?.phone ?? c.phone;
    if (!phone) recusar("contato_obrigatorio");
    const itens = c.itens.map((i) => ({ nome: i.nome.trim(), valor: i.valor }));
    if (!itens.length || itens.some((i) => !i.nome)) recusar("item_invalido");
    const bruto = totalDosItens(itens);
    const desconto = c.desconto ?? 0;
    if (desconto > bruto) recusar("desconto_acima", bruto);
    if (bruto - desconto === 0 && !c.exitoPercentual) recusar("cobranca_vazia");
    const diferenca = diferencaDaSoma(bruto - desconto, c.parcelas);
    if (diferenca !== 0) recusar("soma_diferente", diferenca);
    const id = seq++;
    cobrancas.push({
      id,
      phone: phone!,
      contatoNome: ag?.nome ?? nomeDe(phone!),
      descricao: descricaoDosItens(itens),
      referencia: c.referencia?.trim() || null,
      agendamentoId: c.agendamentoId ?? null,
      criadoEm: iso(),
      valorBruto: bruto,
      desconto,
      descontoMotivo: desconto ? c.descontoMotivo?.trim() || null : null,
      exitoPercentual: c.exitoPercentual ?? null,
      exitoSituacao: c.exitoPercentual ? "a_definir" : null,
      canceladaEm: null,
      motivoCancelamento: null,
      anonimizadaEm: null,
      itens,
    });
    const ids = c.parcelas.map((l) => parcela(id, "parte", l.vencimento, l.valor).id);
    for (const i of itens) {
      if (!salvoComo(i.nome)) salvos.push({ id: seq++, nome: i.nome, preco: i.valor || null });
    }
    if (c.agendamentoId) resolvidos.delete(c.agendamentoId);
    return { cobrancaId: id, parcelaIds: ids };
  };

  const acharCobranca = (id: number) => cobrancas.find((x) => x.id === id) ?? recusar("nao_encontrado");
  const viva = (id: number) => {
    const c = acharCobranca(id);
    if (c.anonimizadaEm) recusar("cobranca_anonimizada");
    if (c.canceladaEm) recusar("cobranca_cancelada");
    return c;
  };
  const doDono = () => {
    if (!dono) recusar("sem_permissao");
  };
  const daCobranca = (id: number) =>
    parcelas.filter((p) => p.cobrancaId === id).sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numero - b.numero);

  const receber = (cobrancaId: number, r: Recebimento) => {
    const antes = chaves.get(r.chave);
    if (antes) return antes as { recebimentoId: string; partes: { pagamentoId: number; parcelaId: number; numero: number; valor: number }[] };
    viva(cobrancaId);
    const dia = r.pagoEm ?? hoje;
    if (dia > hoje) recusar("data_futura");
    const vezes = r.vezes && r.vezes > 1 ? r.vezes : null;
    if (vezes && r.forma !== "cartao_credito") recusar("vezes_invalidas");
    const d = distribuirPagamento(daCobranca(cobrancaId), r.valor, r.parcelaId);
    if (!d) recusar(r.parcelaId ? "parcela_sem_saldo" : "sem_saldo");
    if (d!.excesso > 0) recusar("valor_acima", d!.cabe);
    const partes = d!.partes.map(({ parcela: alvo, valor }) => {
      const p = parcelas.find((x) => x.id === alvo.id)!;
      p.pago += valor;
      acertar(p, dia);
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
    const resultado = { recebimentoId: r.chave, partes };
    chaves.set(r.chave, resultado);
    return resultado;
  };

  // ----- example data -------------------------------------------------------
  if (!o.vazio) {
    const dia = (n: number) => somarDias(hoje, n);
    let n = 0;
    const criar = (quem: number, itens: [string, number][], partes: [string, number][], extra: Partial<NovaCobranca> = {}) =>
      criarCobranca({
        chave: `semente-${n++}`,
        phone: contatos[quem].phone,
        itens: itens.map(([nome, valor]) => ({ nome, valor })),
        parcelas: partes.map(([vencimento, valor]) => ({ vencimento, valor })),
        ...extra,
      }).cobrancaId;
    const pagar = (cobrancaId: number, valor: number, quando: string, forma: Pagamento["forma"], vezes?: number) =>
      receber(cobrancaId, { chave: `pago-${n++}`, valor, forma, vezes, pagoEm: quando });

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
    if (o.muitos) {
      for (let i = 1; i <= 22; i++) criar(i % contatos.length, [[`Cobrança extra ${i}`, 1000 * i]], [[dia(20 + i), 1000 * i]]);
    }
    const conta = (descricao: string, valor: number, vencimento: string, pagoEm: string | null = null) =>
      despesas.push({ id: seq++, descricao, valor, vencimento, pagoEm, canceladaEm: null });
    conta("Aluguel", 220000, dia(-4));
    conta("Energia", 34000, dia(6));
    conta("Internet", 12990, dia(11));
    conta("Material de limpeza", 8500, dia(-9), dia(-9));
  }

  // ----- reads ---------------------------------------------------------------
  const linhaDe = (p: LinhaParcela): LinhaDeParcela => {
    const c = acharCobranca(p.cobrancaId);
    const todas = daCobranca(p.cobrancaId);
    const [ordem, ordemTotal] = ordemNaCobranca(todas, p);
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
      quitadaEm: p.quitadaEm,
      total: lancamentoDe(c).total,
      phone: c.phone,
      contatoNome: c.contatoNome,
      descricao: c.descricao,
      referencia: c.referencia,
    };
  };

  const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

  const lancamentoDe = (c: LinhaLancamento): Lancamento => {
    const ps = daCobranca(c.id);
    const vivas = ps.filter((p) => !p.canceladaEm);
    return {
      ...c,
      itens: c.itens.map((i) => ({ ...i })),
      total: soma(vivas.map((p) => p.valor - p.desconto - p.renegociado)),
      pago: soma(ps.map((p) => p.pago)),
      saldo: soma(ps.map((p) => p.saldo)),
      atrasado: soma(ps.filter((p) => p.vencimento < hoje).map((p) => p.saldo)),
      parcelas: ps.map((p) => ({ ...p })),
    };
  };

  /** One line per receipt of money, newest first. */
  const recibos = (de: (c: LinhaLancamento) => boolean): Pagamento[] => {
    const lista = new Map<string, Pagamento>();
    for (const g of pagamentos) {
      const c = acharCobranca(g.cobrancaId);
      if (!de(c)) continue;
      const k = `${g.recebimentoId}:${g.cobrancaId}`;
      const ja = lista.get(k);
      if (ja) {
        ja.valor += g.valor;
        if (g.comprovante) Object.assign(ja, { comprovanteDe: g.id, temComprovante: true });
        continue;
      }
      lista.set(k, {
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
      });
    }
    return [...lista.values()].sort((a, b) => b.pagoEm.localeCompare(a.pagoEm) || b.id - a.id);
  };

  const pendentes = (): HorarioPendente[] =>
    agendamentos
      .filter((a) => a.fim <= o.agora && !resolvidos.has(a.id) && !cobrancas.some((c) => c.agendamentoId === a.id && !c.canceladaEm))
      .sort((a, b) => b.inicio - a.inicio || b.id - a.id)
      .map((a) => ({
        id: a.id,
        phone: a.phone,
        nomeDoAgendamento: a.nome,
        displayName: null,
        nomeWpp: null,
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
    async resumo(mes) {
      doDono();
      const vivos = pagamentos.filter((p) => !p.estornadoEm && p.pagoEm.startsWith(mes));
      const abertas = parcelas.filter((p) => p.saldo > 0);
      const entrou = soma(vivos.map((p) => p.valor));
      const doMes = despesas.filter((d) => !d.canceladaEm);
      const contasPagas = soma(doMes.filter((d) => d.pagoEm?.startsWith(mes)).map((d) => d.valor));
      return {
        entrou,
        aReceber: soma(
          abertas.filter((p) => p.vencimento.startsWith(mes) && (mes !== hoje.slice(0, 7) || p.vencimento >= hoje)).map((p) => p.saldo)
        ),
        atrasado: soma(abertas.filter((p) => p.vencimento < hoje).map((p) => p.saldo)),
        contasPagas,
        // The current month also owes what is late from earlier ones.
        contasAPagar: soma(
          doMes
            .filter((d) => !d.pagoEm && (d.vencimento.startsWith(mes) || (mes === hoje.slice(0, 7) && d.vencimento < hoje)))
            .map((d) => d.valor)
        ),
        sobra: entrou - contasPagas,
      };
    },
    async parcelas({ filtro, busca }, depois, n = PAGINA_FINANCEIRO) {
      const q = busca.trim().toLowerCase();
      const linhas = parcelas
        .filter((p) => {
          if (p.canceladaEm) return false;
          if (filtro === "pagas") return p.quitadaEm !== null;
          return p.saldo > 0 && estadoDaParcela(p, hoje) === (filtro === "atrasadas" ? "atrasada" : "a_vencer");
        })
        .sort((a, b) =>
          filtro === "pagas"
            ? (b.quitadaEm ?? "").localeCompare(a.quitadaEm ?? "") || b.id - a.id
            : a.vencimento.localeCompare(b.vencimento) || a.id - b.id
        )
        .map(linhaDe)
        .filter((l) => !q || `${l.contatoNome ?? ""} ${l.referencia ?? ""}`.toLowerCase().includes(q));
      return pagina(linhas, depois, n);
    },
    async lancamento(id) {
      const c = cobrancas.find((x) => x.id === id);
      return c ? lancamentoDe(c) : null;
    },
    async lancamentos(phone, depois, n = PAGINA_FINANCEIRO) {
      return pagina(cobrancas.filter((c) => c.phone === phone).sort((a, b) => b.id - a.id).map(lancamentoDe), depois, n);
    },
    async pagamentos(de, depois, n = PAGINA_FINANCEIRO) {
      return pagina(recibos((c) => ("phone" in de ? c.phone === de.phone : c.id === de.cobrancaId)), depois, n);
    },
    async resumoDoContato(phone) {
      const deles = cobrancas.filter((c) => c.phone === phone).map(lancamentoDe);
      const pago = soma(deles.map((c) => c.pago));
      const saldo = soma(deles.map((c) => c.saldo));
      return { total: soma(deles.map((c) => c.total)), pago, saldo, atrasado: soma(deles.map((c) => c.atrasado)) };
    },
    async faltaLancar(depois, n = PAGINA_FINANCEIRO) {
      return pagina(pendentes(), depois, n);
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
    async despesas(situacao, depois, n = PAGINA_FINANCEIRO) {
      if (!dono) return [];
      const lista = despesas
        .filter((d) => !d.canceladaEm && (situacao === "pagas" ? d.pagoEm : !d.pagoEm))
        .sort((a, b) =>
          situacao === "pagas" ? (b.pagoEm ?? "").localeCompare(a.pagoEm ?? "") || b.id - a.id : a.vencimento.localeCompare(b.vencimento) || a.id - b.id
        )
        .map((d) => ({ id: d.id, descricao: d.descricao, valor: d.valor, vencimento: d.vencimento, pagoEm: d.pagoEm }));
      return pagina(lista, depois, n);
    },
    async buscarServicos(busca) {
      const q = chaveDoServico(busca);
      const daAgenda = DA_AGENDA[empresa].filter((nome) => !o.vazio && !salvoComo(nome)).map((nome) => ({ nome, preco: null }));
      return [...salvos.map((s) => ({ nome: s.nome, preco: s.preco })), ...daAgenda]
        .filter((s) => chaveDoServico(s.nome).includes(q))
        .sort((a, b) => chaveDoServico(a.nome).localeCompare(chaveDoServico(b.nome)))
        .slice(0, PAGINA_FINANCEIRO);
    },
    async servicos(busca, depois, n = PAGINA_FINANCEIRO) {
      const q = chaveDoServico(busca);
      const lista = salvos
        .filter((s) => chaveDoServico(s.nome).includes(q))
        .sort((a, b) => chaveDoServico(a.nome).localeCompare(chaveDoServico(b.nome)) || a.id - b.id);
      return pagina(lista.map((s) => ({ ...s })), depois, n);
    },

    // ----- writes ------------------------------------------------------------
    async criar(c) {
      const antes = chaves.get(c.chave);
      if (antes) return antes as { cobrancaId: number; parcelaIds: number[] };
      const r = criarCobranca(c);
      chaves.set(c.chave, r);
      return r;
    },
    async receber(cobrancaId, r) {
      return receber(cobrancaId, r);
    },
    async estornar(cobrancaId, p) {
      doDono();
      viva(cobrancaId);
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
    },
    async descontar(cobrancaId, p) {
      doDono();
      const c = viva(cobrancaId);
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
    },
    async renegociar(cobrancaId, p) {
      doDono();
      viva(cobrancaId);
      const abertas = daCobranca(cobrancaId).filter((x) => x.saldo > 0);
      const aberto = soma(abertas.map((x) => x.saldo));
      if (!aberto) recusar("sem_saldo");
      const diferenca = diferencaDaSoma(aberto, p.parcelas);
      if (diferenca !== 0) recusar("soma_diferente", diferenca);
      for (const x of abertas) {
        x.renegociado += x.saldo;
        acertar(x);
      }
      for (const n of p.parcelas) parcela(cobrancaId, "parte", n.vencimento, n.valor);
    },
    async cancelar(cobrancaId, p) {
      doDono();
      const c = viva(cobrancaId);
      if (pagamentos.some((x) => x.cobrancaId === cobrancaId && !x.estornadoEm)) recusar("tem_pagamento");
      c.canceladaEm = iso();
      c.motivoCancelamento = p.motivo;
      for (const x of parcelas.filter((y) => y.cobrancaId === cobrancaId)) {
        x.canceladaEm = iso();
        acertar(x);
      }
    },
    async definirExito(cobrancaId, p) {
      const c = viva(cobrancaId);
      if (c.exitoPercentual === null) recusar("sem_exito_na_cobranca");
      const antigas = parcelas.filter((x) => x.cobrancaId === cobrancaId && x.tipo === "exito" && !x.canceladaEm);
      if (antigas.some((x) => x.pago > 0 || x.renegociado > 0)) recusar("exito_com_pagamento");
      for (const x of antigas) {
        c.desconto -= x.desconto;
        x.canceladaEm = iso();
        acertar(x);
      }
      c.exitoSituacao = p.base === null ? "sem_exito" : "definido";
      if (p.base !== null) parcela(cobrancaId, "exito", p.vencimento!, valorDoExito(p.base, c.exitoPercentual!));
    },
    async resolverHorario(agendamentoId, p) {
      if (cobrancas.some((c) => c.agendamentoId === agendamentoId && !c.canceladaEm)) recusar("horario_ja_lancado");
      if (p.situacao === null) resolvidos.delete(agendamentoId);
      else resolvidos.set(agendamentoId, p.situacao);
    },
    async salvarServico(id, p) {
      doDono();
      const s = salvos.find((x) => x.id === id) ?? recusar("nao_encontrado");
      const outro = salvoComo(p.nome);
      if (outro && outro.id !== id) recusar("servico_repetido");
      Object.assign(s, { nome: p.nome.trim(), preco: p.preco });
    },
    async removerServico(id) {
      doDono();
      const i = salvos.findIndex((x) => x.id === id);
      if (i < 0) recusar("nao_encontrado");
      salvos.splice(i, 1);
    },
    async criarDespesa(p) {
      doDono();
      const despesaId = seq++;
      despesas.push({ id: despesaId, descricao: p.descricao, valor: p.valor, vencimento: p.vencimento, pagoEm: null, canceladaEm: null });
      return { despesaId };
    },
    async mudarDespesa(id, m) {
      doDono();
      const d = despesas.find((x) => x.id === id) ?? recusar("nao_encontrado");
      if (d.canceladaEm) recusar("despesa_cancelada");
      if (m.acao === "desfazer") {
        if (!d.pagoEm) recusar("despesa_aberta");
        d.pagoEm = null;
        return;
      }
      if (d.pagoEm) recusar("despesa_paga");
      if (m.acao === "editar") Object.assign(d, { descricao: m.descricao, valor: m.valor, vencimento: m.vencimento });
      else if (m.acao === "pagar") d.pagoEm = m.pagoEm ?? hoje;
      else d.canceladaEm = iso();
    },
    async anexarComprovante(pagamentoId, arquivo) {
      const p = pagamentos.find((x) => x.id === pagamentoId) ?? recusar("nao_encontrado");
      p.comprovante = arquivo.name;
    },
    async abrirComprovante(pagamentoId) {
      const p = pagamentos.find((x) => x.id === pagamentoId);
      if (!p?.comprovante) recusar("nao_encontrado");
      return "about:blank#comprovante";
    },
  };
}
