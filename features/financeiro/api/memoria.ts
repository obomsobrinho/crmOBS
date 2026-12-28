import { ErroDaApi } from "@/lib/query/erro";
import {
  PAGINA_FINANCEIRO,
  diferencaDaSoma,
  distribuirPagamento,
  estadoDaParcela,
  saldoDaParcela,
  somarMeses,
  valorDoExito,
  type ParcelaNova,
  type SituacaoDoHorario,
  type TipoDeParcela,
} from "@/lib/financeiro";
import { diaIsoSP, inicioDoDiaSP, somarDias } from "@/lib/fuso";
import { recusa, type CodigoDoFinanceiro } from "../erros";
import type {
  Cobranca,
  Despesa,
  Evento,
  FonteFinanceiro,
  HorarioPendente,
  LinhaDeParcela,
  Pagamento,
  Parcela,
  NovaCobranca,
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

/** Suggested price of each service of the example (cents). */
const PRECOS: Record<number, number | null> = { 1: 25000, 2: 12000, 3: null };

interface LinhaCobranca extends Cobranca {
  ordem: number;
}
interface LinhaParcela extends Parcela {
  cobrancaId: number;
}
interface LinhaPagamento extends Pagamento {
  cobrancaId: number;
  comprovante: string | null;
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
  const cobrancas: LinhaCobranca[] = [];
  const parcelas: LinhaParcela[] = [];
  const pagamentos: LinhaPagamento[] = [];
  const despesas: LinhaDespesa[] = [];
  const eventos: (Evento & { cobrancaId: number })[] = [];
  const resolvidos = new Map<number, SituacaoDoHorario>();
  const chaves = new Map<string, unknown>();
  let seq = 1;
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

  const evento = (cobrancaId: number, acao: string) =>
    eventos.push({ id: seq++, cobrancaId, acao, porNome: dono ? "Franck" : "Recepção", criadoEm: iso(), detalhe: {} });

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

  const criarCobranca = (c: NovaCobranca) => {
    const ag = c.agendamentoId ? agendamentos.find((a) => a.id === c.agendamentoId) : undefined;
    if (c.agendamentoId) {
      if (!ag || ag.fim > o.agora) recusar("horario_nao_cobravel");
      if (cobrancas.some((x) => x.agendamentoId === c.agendamentoId && !x.canceladaEm)) recusar("horario_ja_lancado");
    }
    const phone = ag?.phone ?? c.phone;
    if (!phone) recusar("contato_obrigatorio");
    if (!c.descricao.trim()) recusar("descricao_invalida");
    const linhas: ParcelaNova[] = c.parcelas ?? [];
    if (!linhas.length && !c.mensal && !c.exitoPercentual) recusar("cobranca_vazia");
    if (c.total !== undefined && diferencaDaSoma(c.total, linhas) !== 0) recusar("soma_diferente", diferencaDaSoma(c.total, linhas));
    const id = seq++;
    cobrancas.push({
      id,
      ordem: cobrancas.length,
      phone: phone!,
      contatoNome: ag?.nome ?? nomeDe(phone!),
      descricao: c.descricao.trim(),
      referencia: c.referencia?.trim() || null,
      agendamentoId: c.agendamentoId ?? null,
      mensalValor: c.mensal?.valor ?? null,
      mensalDia: c.mensal ? Number(c.mensal.primeiroVencimento.slice(8)) : null,
      mensalAte: null,
      mensalSemFim: !!c.mensal && c.mensal.meses === null,
      exitoPercentual: c.exitoPercentual ?? null,
      exitoBase: null,
      exitoSituacao: c.exitoPercentual ? "a_definir" : null,
      criadaEm: iso(),
      canceladaEm: null,
      motivoCancelamento: null,
      anonimizadaEm: null,
    });
    const ids = linhas.map((l) => parcela(id, l.tipo, l.vencimento, l.valor).id);
    if (c.mensal) {
      for (let i = 0; i < (c.mensal.meses ?? 12); i++) {
        ids.push(parcela(id, "mensal", somarMeses(c.mensal.primeiroVencimento, i), c.mensal.valor).id);
      }
    }
    if (c.agendamentoId) resolvidos.delete(c.agendamentoId);
    evento(id, "criar_cobranca");
    return { cobrancaId: id, parcelaIds: ids };
  };

  const acharCobranca = (id: number) => {
    const c = cobrancas.find((x) => x.id === id) ?? recusar("nao_encontrado");
    return c;
  };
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

  const receber = (
    cobrancaId: number,
    r: { chave: string; valor: number; forma: Pagamento["forma"]; pagoEm?: string; observacao?: string | null; parcelaId?: number }
  ) => {
    const antes = chaves.get(r.chave);
    if (antes) return antes as { recebimentoId: string; partes: { pagamentoId: number; parcelaId: number; numero: number; valor: number }[] };
    viva(cobrancaId);
    const dia = r.pagoEm ?? hoje;
    if (dia > hoje) recusar("data_futura");
    const d = distribuirPagamento(daCobranca(cobrancaId), r.valor, hoje, r.parcelaId);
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
        observacao: r.observacao?.trim() || null,
        temComprovante: false,
        comprovante: null,
        registradoPor: null,
        estornadoEm: null,
        motivoEstorno: null,
      });
      return { pagamentoId, parcelaId: p.id, numero: p.numero, valor };
    });
    const resultado = { recebimentoId: r.chave, partes };
    chaves.set(r.chave, resultado);
    evento(cobrancaId, "receber");
    return resultado;
  };

  // ----- example data -------------------------------------------------------
  if (!o.vazio) {
    const dia = (n: number) => somarDias(hoje, n);
    let n = 0;
    const criar = (quem: number, descricao: string, extra: Omit<NovaCobranca, "chave" | "descricao" | "phone">) =>
      criarCobranca({ chave: `semente-${n++}`, phone: contatos[quem].phone, descricao, ...extra }).cobrancaId;
    const pagar = (cobrancaId: number, valor: number, quando: string, forma: Pagamento["forma"]) =>
      receber(cobrancaId, { chave: `pago-${n++}`, valor, forma, pagoEm: quando });
    const linha = (tipo: ParcelaNova["tipo"], vencimento: string, valor: number) => ({ tipo, vencimento, valor });

    if (empresa === "clinica") {
      const tratamento = criar(0, "Tratamento completo", {
        parcelas: [
          linha("entrada", dia(-42), 30000),
          linha("parcela", dia(-12), 30000),
          linha("parcela", dia(18), 30000),
          linha("parcela", dia(48), 30000),
        ],
      });
      pagar(tratamento, 30000, dia(-42), "pix");
      criar(1, "Manutenção", { mensal: { valor: 15000, primeiroVencimento: dia(3), meses: null } });
      criar(2, "Avaliação e limpeza", { parcelas: [linha("unica", dia(5), 25000)] });
      const paga = criar(3, "Ajuste", { parcelas: [linha("unica", dia(-2), 18000)] });
      pagar(paga, 18000, hoje, "dinheiro");
      const parcial = criar(4, "Restauração", { parcelas: [linha("unica", dia(-3), 42000)] });
      pagar(parcial, 10000, dia(-3), "cartao_debito");
    } else {
      const acao = criar(0, "Ação trabalhista", { referencia: "0001234-56.2027", exitoPercentual: 30, parcelas: [linha("entrada", dia(-20), 150000), linha("parcela", dia(10), 100000)] });
      pagar(acao, 150000, dia(-20), "transferencia");
      criar(2, "Acompanhamento mensal", { referencia: "Contrato 18", mensal: { valor: 90000, primeiroVencimento: dia(-8), meses: null } });
      criar(1, "Contrato de locação", { parcelas: [linha("unica", dia(12), 80000)] });
      criar(3, "Acordo de família", { exitoPercentual: 20 });
    }
    if (o.muitos) {
      for (let i = 1; i <= 22; i++) criar(i % contatos.length, `Cobrança extra ${i}`, { parcelas: [linha("unica", dia(20 + i), 1000 * i)] });
    }
    const conta = (descricao: string, valor: number, vencimento: string, pagoEm: string | null = null) =>
      despesas.push({ id: seq++, descricao, valor, vencimento, pagoEm, canceladaEm: null });
    conta("Aluguel", 220000, dia(-4));
    conta("Energia", 34000, dia(6));
    conta("Internet", 12990, dia(11));
    conta("Material de limpeza", 8500, dia(-9), dia(-9));
    eventos.length = 0;
    for (const c of cobrancas) evento(c.id, "criar_cobranca");
  }

  // ----- reads ---------------------------------------------------------------
  const linhaDe = (p: LinhaParcela): LinhaDeParcela => {
    const c = acharCobranca(p.cobrancaId);
    const irmas = parcelas.filter((x) => x.cobrancaId === p.cobrancaId && x.tipo === p.tipo && !x.canceladaEm);
    return {
      ...p,
      ordem: irmas.findIndex((x) => x.id === p.id) + 1,
      ordemTotal: irmas.length,
      phone: c.phone,
      contatoNome: c.contatoNome,
      descricao: c.descricao,
      referencia: c.referencia,
      agendamentoId: c.agendamentoId,
    };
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
        preco: a.servicoId ? (PRECOS[a.servicoId] ?? null) : null,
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
      const soma = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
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
        contasAPagar: soma(doMes.filter((d) => !d.pagoEm && d.vencimento.startsWith(mes)).map((d) => d.valor)),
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
    async cobranca(id) {
      const c = cobrancas.find((x) => x.id === id);
      if (!c) return null;
      return {
        cobranca: { ...c },
        parcelas: daCobranca(id).map((p) => ({ ...p })),
        pagamentos: pagamentos.filter((p) => p.cobrancaId === id).map((p) => ({ ...p })),
      };
    },
    async historia(cobrancaId, depois, n = PAGINA_FINANCEIRO) {
      if (!dono) return [];
      return pagina(eventos.filter((e) => e.cobrancaId === cobrancaId).sort((a, b) => b.id - a.id), depois as (Evento & { cobrancaId: number }) | null, n);
    },
    async cobrancasDoContato(phone, depois, n = PAGINA_FINANCEIRO) {
      const lista = cobrancas
        .filter((c) => c.phone === phone)
        .sort((a, b) => b.id - a.id)
        .map((c) => {
          const ps = daCobranca(c.id);
          return {
            id: c.id,
            descricao: c.descricao,
            referencia: c.referencia,
            criadaEm: c.criadaEm,
            canceladaEm: c.canceladaEm,
            exitoPercentual: c.exitoPercentual,
            exitoSituacao: c.exitoSituacao,
            mensalValor: c.mensalValor,
            mensalSemFim: c.mensalSemFim,
            mensalAte: c.mensalAte,
            total: ps.filter((p) => !p.canceladaEm).reduce((s, p) => s + p.valor - p.desconto - p.renegociado, 0),
            pago: ps.reduce((s, p) => s + p.pago, 0),
            saldo: ps.reduce((s, p) => s + p.saldo, 0),
            atrasado: ps.filter((p) => p.saldo > 0 && p.vencimento < hoje).reduce((s, p) => s + p.saldo, 0),
          };
        });
      return pagina(lista, depois, n);
    },
    async resumoDoContato(phone) {
      const ids = new Set(cobrancas.filter((c) => c.phone === phone).map((c) => c.id));
      const abertas = parcelas.filter((p) => ids.has(p.cobrancaId) && p.saldo > 0);
      return {
        aberto: abertas.reduce((s, p) => s + p.saldo, 0),
        atrasado: abertas.filter((p) => p.vencimento < hoje).reduce((s, p) => s + p.saldo, 0),
      };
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
    async precosDosServicos() {
      return { ...PRECOS };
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
      evento(cobrancaId, "estornar");
    },
    async descontar(cobrancaId, p) {
      doDono();
      viva(cobrancaId);
      const q = parcelas.find((x) => x.id === p.parcelaId && x.cobrancaId === cobrancaId) ?? recusar("nao_encontrado");
      if (p.valor > q.saldo) recusar("desconto_acima", q.saldo);
      q.desconto += p.valor;
      acertar(q);
      evento(cobrancaId, "descontar");
    },
    async renegociar(cobrancaId, p) {
      doDono();
      const c = viva(cobrancaId);
      if (c.mensalSemFim) recusar("mensal_ativo");
      const abertas = daCobranca(cobrancaId).filter((x) => x.saldo > 0);
      const aberto = abertas.reduce((s, x) => s + x.saldo, 0);
      if (!aberto) recusar("sem_saldo");
      const diferenca = diferencaDaSoma(aberto, p.parcelas);
      if (diferenca !== 0) recusar("soma_diferente", diferenca);
      for (const x of abertas) {
        x.renegociado += x.saldo;
        acertar(x);
      }
      for (const n of p.parcelas) parcela(cobrancaId, "parcela", n.vencimento, n.valor);
      evento(cobrancaId, "renegociar");
    },
    async cancelar(cobrancaId, p) {
      doDono();
      const c = viva(cobrancaId);
      if (pagamentos.some((x) => x.cobrancaId === cobrancaId && !x.estornadoEm)) recusar("tem_pagamento");
      c.canceladaEm = iso();
      c.motivoCancelamento = p.motivo;
      c.mensalSemFim = false;
      for (const x of parcelas.filter((y) => y.cobrancaId === cobrancaId)) {
        x.canceladaEm = iso();
        acertar(x);
      }
      evento(cobrancaId, "cancelar_cobranca");
    },
    async definirExito(cobrancaId, p) {
      const c = viva(cobrancaId);
      if (c.exitoPercentual === null) recusar("sem_exito_na_cobranca");
      const antigas = parcelas.filter((x) => x.cobrancaId === cobrancaId && x.tipo === "exito" && !x.canceladaEm);
      if (antigas.some((x) => x.pago > 0 || x.renegociado > 0)) recusar("exito_com_pagamento");
      for (const x of antigas) {
        x.canceladaEm = iso();
        acertar(x);
      }
      c.exitoBase = p.base;
      c.exitoSituacao = p.base === null ? "sem_exito" : "definido";
      if (p.base !== null) parcela(cobrancaId, "exito", p.vencimento!, valorDoExito(p.base, c.exitoPercentual!));
      evento(cobrancaId, "definir_exito");
    },
    async encerrarMensal(cobrancaId, p) {
      doDono();
      const c = viva(cobrancaId);
      if (c.mensalValor === null) recusar("sem_mensalidade");
      for (const x of parcelas.filter(
        (y) => y.cobrancaId === cobrancaId && y.tipo === "mensal" && y.vencimento > p.aPartir && y.pago === 0 && y.desconto === 0 && y.renegociado === 0
      )) {
        x.canceladaEm = iso();
        acertar(x);
      }
      c.mensalAte = p.aPartir;
      c.mensalSemFim = false;
      evento(cobrancaId, "encerrar_mensal");
    },
    async resolverHorario(agendamentoId, p) {
      if (cobrancas.some((c) => c.agendamentoId === agendamentoId && !c.canceladaEm)) recusar("horario_ja_lancado");
      if (p.situacao === null) resolvidos.delete(agendamentoId);
      else resolvidos.set(agendamentoId, p.situacao);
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
      p.temComprovante = true;
      evento(p.cobrancaId, "anexar_comprovante");
    },
    async abrirComprovante(pagamentoId) {
      const p = pagamentos.find((x) => x.id === pagamentoId);
      if (!p?.comprovante) recusar("nao_encontrado");
      return "about:blank#comprovante";
    },
  };
}
