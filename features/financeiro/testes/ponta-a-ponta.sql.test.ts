// End to end: the real database source calls the real route handlers over the real SQL with RLS
// (servidor-falso.ts). Then the PARITY of the memory source of `/design` with it.
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { novoPool, URL_DE_TESTE } from "../../nucleo/testes/banco";
import { um } from "../../nucleo/testes/fila";
import { listaDeTabelasDoContato, TABELAS_MANTIDAS_DO_CONTATO } from "../../../lib/apagar-contato";
import { pedidoDoResumo, periodoDe, periodoLivre } from "../../../lib/financeiro-periodo";
import { diaIsoSP, somarDias } from "../../../lib/fuso";
import { SERVICOS_NA_AGENDA_MAX } from "../../../lib/agenda";
import { CONTATOS_DE_EXEMPLO, fonteDaMemoriaFinanceiro, type AgendamentoDeExemplo } from "../api/memoria";
import type { Evento, FonteFinanceiro, HorarioPendente, LinhaDeParcela, NovaCobranca, Pagina, Recebido, Servico } from "../api/fonte";
import { PATCH as mudarAgendamento } from "@/app/api/agenda/agendamentos/[id]/route";
import { ferramentas, type Empresa } from "./apoio";
import { buscarNaRota, estado, servidorFalso, sessao, type Pessoa } from "./servidor-falso";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { refreshSession: async () => ({ data: {}, error: true }) } }) }));
vi.mock("@/lib/auth", () => ({ getMyClient: async () => sessao() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: estado.pessoa && { id: estado.pessoa.userId } }, error: null }) },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => estado.servico }));
vi.mock("@/lib/team-servidor", () => ({
  membrosDoTenant: async () => [{ userId: estado.pessoa?.userId, email: `${estado.pessoa?.papel}@app.test`, role: estado.pessoa?.papel }],
}));

const chave = () => randomUUID();
const pdf = (nome = "recibo.pdf", tamanho = 8) => new File([new Uint8Array(tamanho)], nome, { type: "application/pdf" });
/** What a refused call throws (`ErroDaApi`). */
const recusa = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    const x = e as { status?: number; codigo?: string | null; message: string };
    if (x.status === undefined) throw e;
    return { status: x.status, codigo: x.codigo, frase: x.message };
  }
  throw new Error("the call was accepted");
};

/** Every numbered page of a table and the one past the end; the total is the same on all of them. */
async function numeradas<T>(ler: (pagina: number) => Promise<Pagina<T>>): Promise<Pagina<T>> {
  const itens: T[] = [];
  let total: number | null = null;
  for (let p = 1; p < 200; p++) {
    const r = await ler(p);
    total ??= r.total;
    expect(r.total, `page ${p}`).toBe(total);
    if (!r.itens.length) {
      expect(itens).toHaveLength(total);
      return { itens, total };
    }
    itens.push(...r.itens);
  }
  throw new Error("pages never end");
}

/** Every page of a keyset list, `n` at a time. */
async function todas<T>(ler: (depois: T | null) => Promise<T[]>): Promise<T[]> {
  const linhas: T[] = [];
  for (;;) {
    const p = await ler(linhas.at(-1) ?? null);
    if (!p.length) return linhas;
    linhas.push(...p);
    if (linhas.length > 200) throw new Error("cursor does not advance");
  }
}

const mesDe = (dia: string) => periodoDe("mes", dia);
const doMes = (dia: string) => pedidoDoResumo(mesDe(dia), dia);

describe.skipIf(!URL_DE_TESTE)("Financeiro: end to end", () => {
  let pool: pg.Pool;
  let f: ReturnType<typeof ferramentas>;
  let mundo: ReturnType<typeof servidorFalso>;
  let hoje: string;

  beforeAll(async () => {
    pool = novoPool();
    f = ferramentas(pool);
    hoje = await f.hoje();
    vi.stubGlobal("fetch", buscarNaRota);
    mundo = servidorFalso(pool);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await pool.end();
  });

  const gente = async (nome: string) => {
    const e = await f.empresa(nome);
    const dono: Pessoa = { clientId: e.id, userId: e.dono, papel: "dono" };
    const atendente: Pessoa = { clientId: e.id, userId: e.atendente, papel: "atendente" };
    return { e, dono, atendente, d: mundo.fonteDe(dono), a: mundo.fonteDe(atendente) };
  };
  const nova = (e: Empresa, valores: number[], extra: Partial<NovaCobranca> = {}): NovaCobranca => ({
    chave: chave(),
    phone: e.fone,
    itens: [{ nome: "Serviço", valor: valores.reduce((s, v) => s + v, 0) + (extra.desconto ?? 0) }],
    parcelas: valores.map((valor, i) => ({ vencimento: somarDias(hoje, i * 30), valor })),
    ...extra,
  });

  it("every write and read of a charge, for the owner", async () => {
    const { e, d } = await gente("e2e-dono");
    const pedido = nova(e, [1000, 2000, 3000], { referencia: "proc 9" });
    const c = await d.criar(pedido);
    expect(await d.criar(pedido)).toEqual(c);
    expect(c.parcelaIds).toHaveLength(3);
    expect((await recusa(d.criar({ ...pedido, referencia: "outra" }))).codigo).toBe("chave_reusada");

    const r = await d.receber(c.cobrancaId, { chave: chave(), valor: 1500, forma: "pix" });
    expect(r.partes.map((p) => p.valor)).toEqual([1000, 500]);
    expect(await recusa(d.receber(c.cobrancaId, { chave: chave(), valor: 99999, forma: "pix" }))).toEqual({
      status: 422,
      codigo: "valor_acima",
      frase: "O valor passa do que falta: R$ 45,00.",
    });
    await d.descontar(c.cobrancaId, { chave: chave(), valor: 500, motivo: "acordo" });
    await d.renegociar(c.cobrancaId, { chave: chave(), parcelas: [{ vencimento: somarDias(hoje, 9), valor: 4000 }] });
    await d.estornar(c.cobrancaId, { chave: chave(), recebimentoId: r.recebimentoId, motivo: "erro" });

    const l = (await d.lancamento(c.cobrancaId))!;
    expect(l).toMatchObject({ total: 5500, pago: 0, saldo: 5500, desconto: 500, substituidaPor: null });
    expect(await d.lancamentos(e.fone, null)).toEqual([l]);
    expect(await d.resumoDoContato(e.fone)).toEqual({ total: 5500, pago: 0, saldo: 5500, atrasado: 0 });
    const { itens: abertas } = await numeradas<LinhaDeParcela>((p) => d.parcelas({ filtro: "aberto", busca: "proc" }, p, 1));
    expect(abertas.map((x) => [x.ordem, x.ordemTotal, x.saldo])).toEqual([[1, 3, 1000], [2, 3, 4000], [3, 3, 500]]);
    expect(await d.parcelas({ filtro: "atrasadas", busca: "" }, 1)).toEqual({ itens: [], total: 0 });
    expect((await d.pagamentos({ phone: e.fone }, null))[0]).toMatchObject({ valor: 1500, motivoEstorno: "erro" });
    expect(await d.pagamentos({ cobrancaId: c.cobrancaId }, null)).toHaveLength(1);
    expect((await d.resumo(pedidoDoResumo(periodoLivre(hoje, somarDias(hoje, 90)), hoje))).aReceber).toBe(5500);
    expect((await todas<Evento>((p) => d.historico(c.cobrancaId, p, 2))).map((x) => [x.acao, x.porNome])).toEqual(
      ["estornar", "renegociar", "descontar", "receber", "criar_cobranca"].map((a) => [a, "dono"]),
    );

    // Success percentage on another charge.
    const x = await d.criar(nova(e, [], { itens: [{ nome: "Causa", valor: 0 }], exitoPercentual: 30 }));
    await d.definirExito(x.cobrancaId, { chave: chave(), base: 10000, vencimento: hoje });
    expect((await d.lancamento(x.cobrancaId))!).toMatchObject({ total: 3000, exitoSituacao: "definido" });
    await d.definirExito(x.cobrancaId, { chave: chave(), base: null });
    await d.cancelar(x.cobrancaId, { chave: chave(), motivo: "fim" });
    expect((await recusa(d.cancelar(x.cobrancaId, { chave: chave(), motivo: "fim" }))).codigo).toBe("cobranca_cancelada");

    // Worth zero: in the history, with no parts and in no total.
    const zero = await d.criar(nova(e, [], { itens: [{ nome: "Cortesia", valor: 900 }], desconto: 900 }));
    expect((await d.lancamento(zero.cobrancaId))!).toMatchObject({ total: 0, parcelas: [], valorBruto: 900 });
    expect((await d.resumo(pedidoDoResumo(periodoLivre(hoje, somarDias(hoje, 90)), hoje))).aReceber).toBe(5500);
    expect(await recusa(d.lancamento(zero.cobrancaId).then(() => d.receber(zero.cobrancaId, { chave: chave(), valor: 1, forma: "pix" })))).toMatchObject({ codigo: "sem_saldo" });
  });

  it("Corrigir swaps the charge in one transaction, keeps the appointment and is refused with a payment", async () => {
    const { e, d, a } = await gente("e2e-corrigir");
    const h = await f.horario(e, 3);
    const c = await d.criar(nova(e, [1000], { agendamentoId: h, phone: undefined }));
    const novo = { chave: chave(), itens: [{ nome: "Certo", valor: 700 }], parcelas: [{ vencimento: hoje, valor: 700 }] };
    expect((await recusa(a.corrigir(c.cobrancaId, novo))).status).toBe(403);
    // A bad correction changes nothing.
    expect((await recusa(d.corrigir(c.cobrancaId, { ...novo, parcelas: [{ vencimento: hoje, valor: 1 }] }))).status).toBe(400);
    const r = await d.corrigir(c.cobrancaId, novo);
    expect(await d.corrigir(c.cobrancaId, novo)).toEqual(r);
    expect((await recusa(d.corrigir(c.cobrancaId, { ...novo, referencia: "x" }))).codigo).toBe("chave_reusada");
    expect((await d.lancamento(c.cobrancaId))!).toMatchObject({ substituidaPor: r.cobrancaId, saldo: 0 });
    expect((await d.lancamento(r.cobrancaId))!).toMatchObject({ total: 700, phone: e.fone, contatoNome: "Ana Souza" });
    expect(await d.doHorario(h)).toEqual({ situacao: null, cobrancaId: r.cobrancaId, inclusoEm: null });
    expect((await d.historico(r.cobrancaId, null)).map((x) => x.acao)).toEqual(["correcao_de", "criar_cobranca"]);
    expect((await d.historico(c.cobrancaId, null))[0].acao).toBe("corrigir_cobranca");
    await d.receber(r.cobrancaId, { chave: chave(), valor: 1, forma: "pix" });
    expect((await recusa(d.corrigir(r.cobrancaId, { ...novo, chave: chave() }))).codigo).toBe("tem_pagamento");
    // A key already used by another write of the company is refused and nothing is canceled.
    const outra = await d.criar(nova(e, [500]));
    const usada = chave();
    await d.criarDespesa({ chave: usada, descricao: "Luz", valor: 1, vencimento: hoje });
    expect((await recusa(d.corrigir(outra.cobrancaId, { ...novo, chave: usada }))).codigo).toBe("chave_reusada");
    expect((await d.lancamento(outra.cobrancaId))!.canceladaEm).toBeNull();
  });

  it("the attendant: charges and receives, sees no totals, and every owner action answers 403", async () => {
    const { e, d, a } = await gente("e2e-atendente");
    const c = await a.criar(nova(e, [1000]));
    const r = await a.receber(c.cobrancaId, { chave: chave(), valor: 100, forma: "dinheiro" });
    expect((await recusa(a.criar(nova(e, [800], { desconto: 200 })))).codigo).toBe("desconto_so_dono");
    await d.criarDespesa({ chave: chave(), descricao: "Luz", valor: 1, vencimento: hoje });
    const escritas: [string, Promise<unknown>][] = [
      ["estornar", a.estornar(c.cobrancaId, { chave: chave(), recebimentoId: r.recebimentoId, motivo: "x" })],
      ["descontar", a.descontar(c.cobrancaId, { chave: chave(), valor: 1, motivo: "x" })],
      ["renegociar", a.renegociar(c.cobrancaId, { chave: chave(), parcelas: [{ vencimento: hoje, valor: 900 }] })],
      ["cancelar", a.cancelar(c.cobrancaId, { chave: chave(), motivo: "x" })],
      ["salvarServico", a.salvarServico(1, { chave: chave(), nome: "x", preco: null })],
      ["removerServico", a.removerServico(1, { chave: chave() })],
      ["criarDespesa", a.criarDespesa({ chave: chave(), descricao: "x", valor: 1, vencimento: hoje })],
      ["mudarDespesa", a.mudarDespesa(1, { acao: "cancelar", chave: chave() })],
    ];
    for (const [nome, p] of escritas) {
      expect({ nome, ...(await recusa(p)) }).toMatchObject({ nome, status: 403, codigo: "sem_permissao" });
    }
    expect((await recusa(a.resumo(doMes(hoje)))).codigo).toBe("sem_permissao");
    expect(await a.despesas({ situacao: "a_pagar" }, 1)).toEqual({ itens: [], total: 0 });
    expect(await a.historico(c.cobrancaId, null)).toEqual([]);
    expect((await a.recebidos({ periodo: mesDe(hoje), busca: "" }, 1)).total).toBe(1);
    expect((await a.lancamento(c.cobrancaId))!.saldo).toBe(900);
  });

  it("receipt: retry with the same key is the same answer; replacing is the owner's", async () => {
    const { e, d, a } = await gente("e2e-recibo");
    const c = await a.criar(nova(e, [1000]));
    const r = await a.receber(c.cobrancaId, { chave: chave(), valor: 100, forma: "pix" });
    const id = r.partes[0].pagamentoId;
    const k = chave();
    const antes = mundo.storage.objetos.size;
    await a.anexarComprovante(id, pdf(), k);
    await a.anexarComprovante(id, pdf(), k);
    expect(mundo.storage.objetos.size).toBe(antes + 1);
    expect(await d.abrirComprovante(id)).toContain(`/${e.id}/`);
    expect((await recusa(a.anexarComprovante(id, pdf("outro.pdf", 9), chave()))).codigo).toBe("comprovante_so_dono");
    expect((await recusa(d.anexarComprovante(id, pdf("outro.pdf", 9), k))).codigo).toBe("chave_reusada");
    const removidos = mundo.storage.removidos.length;
    await d.anexarComprovante(id, pdf("outro.pdf", 9), chave());
    expect(mundo.storage.removidos.length).toBe(removidos + 1);
    // The database refuses too, so a race past the route changes nothing.
    await expect(
      f.escrever("financeiro_anexar_comprovante", e, { p_pagamento_id: id, p_path: `${e.id}/${randomUUID()}.pdf` }),
    ).rejects.toThrow("comprovante_so_dono");
  });

  it("services, payables, agenda queue: every remaining method", async () => {
    const { e, d, a } = await gente("e2e-resto");
    await d.criar(nova(e, [1000], { itens: [{ nome: "Corte", valor: 600 }, { nome: "Barba", valor: 400 }] }));
    expect(await d.buscarServicos("cor")).toEqual([{ nome: "Corte", preco: 600 }]);
    const { itens: lista } = await numeradas<Servico>((p) => d.servicos("", p, 1));
    expect(lista.map((s) => s.nome)).toEqual(["Barba", "Corte"]);
    await d.salvarServico(lista[0].id, { chave: chave(), nome: "Barba longa", preco: 500 });
    await d.removerServico(lista[1].id, { chave: chave() });
    expect((await d.servicos("", 1)).itens.map((s) => [s.nome, s.preco])).toEqual([["Barba longa", 500]]);
    expect((await recusa(d.removerServico(lista[1].id, { chave: chave() }))).codigo).toBe("nao_encontrado");

    const { despesaId } = await d.criarDespesa({ chave: chave(), descricao: "Aluguel", valor: 700, vencimento: hoje });
    await d.mudarDespesa(despesaId, { acao: "editar", chave: chave(), descricao: "Aluguel", valor: 800, vencimento: hoje });
    await d.mudarDespesa(despesaId, { acao: "pagar", chave: chave() });
    expect((await d.despesas({ situacao: "pagas" }, 1)).itens.map((x) => [x.valor, x.pagoEm])).toEqual([[800, hoje]]);
    await d.mudarDespesa(despesaId, { acao: "desfazer", chave: chave() });
    expect((await d.despesas({ situacao: "a_pagar" }, 1)).itens.map((x) => x.id)).toEqual([despesaId]);
    await d.mudarDespesa(despesaId, { acao: "cancelar", chave: chave() });
    expect((await recusa(d.mudarDespesa(despesaId, { acao: "pagar", chave: chave() }))).codigo).toBe("despesa_cancelada");

    const h1 = await f.horario(e, 2);
    const h2 = await f.horario(e, 4);
    expect((await numeradas<HorarioPendente>((p) => a.faltaLancar("", p, 1))).itens.map((x) => x.id)).toEqual([h1, h2]);
    expect(await a.faltaLancarTotal()).toBe(2);
    await a.resolverHorario(h1, { chave: chave(), situacao: "faltou" });
    expect(await a.doHorario(h1)).toEqual({ situacao: "faltou", cobrancaId: null, inclusoEm: null });
    await a.resolverHorario(h1, { chave: chave(), situacao: null });
    expect((await recusa(a.resolverHorario(await f.horario(e, -48), { chave: chave(), situacao: "faltou" }))).codigo).toBe(
      "horario_nao_cobravel",
    );
  });

  it("a blocked company reads and writes nothing (402); another company sees and changes nothing", async () => {
    const { e, dono, d } = await gente("e2e-bloqueada");
    const c = await d.criar(nova(e, [1000]));
    const r = await d.receber(c.cobrancaId, { chave: chave(), valor: 100, forma: "pix" });
    await d.anexarComprovante(r.partes[0].pagamentoId, pdf(), chave());
    const bloqueada = mundo.fonteDe({ ...dono, bloqueada: true });
    expect((await recusa(bloqueada.criar(nova(e, [1])))).status).toBe(402);
    expect((await recusa(bloqueada.receber(c.cobrancaId, { chave: chave(), valor: 1, forma: "pix" }))).status).toBe(402);
    expect((await recusa(bloqueada.anexarComprovante(r.partes[0].pagamentoId, pdf(), chave()))).status).toBe(402);
    expect((await bloqueada.lancamento(c.cobrancaId))!.saldo).toBe(900);
    expect(await bloqueada.abrirComprovante(r.partes[0].pagamentoId)).toContain("https://");

    const b = await gente("e2e-outra");
    expect((await recusa(b.d.receber(c.cobrancaId, { chave: chave(), valor: 1, forma: "pix" }))).codigo).toBe("nao_encontrado");
    expect((await recusa(b.d.cancelar(c.cobrancaId, { chave: chave(), motivo: "x" }))).codigo).toBe("nao_encontrado");
    expect((await recusa(b.d.abrirComprovante(r.partes[0].pagamentoId))).codigo).toBe("nao_encontrado");
    expect((await recusa(b.d.anexarComprovante(r.partes[0].pagamentoId, pdf(), chave()))).codigo).toBe("nao_encontrado");
    expect(await b.d.lancamento(c.cobrancaId)).toBeNull();
    // A browser that asks for the other company's id gets nothing from RLS.
    const intruso = mundo.fonteDe({ clientId: e.id, userId: b.dono.userId, papel: "dono" });
    expect(await intruso.lancamento(c.cobrancaId)).toBeNull();
    expect(await intruso.parcelas({ filtro: "aberto", busca: "" }, 1)).toEqual({ itens: [], total: 0 });
    expect(await intruso.recebidos({ periodo: mesDe(hoje), busca: "" }, 1)).toEqual({ itens: [], total: 0 });
    expect(await intruso.historico(c.cobrancaId, null)).toEqual([]);
    expect((await recusa(intruso.resumo(doMes(hoje)))).status).toBe(403);
  });

  it("Recebidos adds up to Entrou except the notices number, page by page, and searches", async () => {
    const { e, dono, d } = await gente("e2e-recebidos");
    const avisos = "5500922220000@s.whatsapp.net";
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Avisos')", [e.id, avisos]);
    const doAviso = await d.criar(nova(e, [50], { phone: avisos }));
    await d.receber(doAviso.cobrancaId, { chave: chave(), valor: 50, forma: "pix" });
    for (let i = 1; i <= 12; i++) {
      const c = await d.criar(nova(e, [100 * i, 10], { itens: [{ nome: i === 3 ? "Clareamento" : "Consulta", valor: 100 * i + 10 }] }));
      await d.receber(c.cobrancaId, { chave: chave(), valor: 100 * i + 5, forma: "pix", pagoEm: i === 12 ? somarDias(`${hoje.slice(0, 7)}-01`, -1) : hoje });
    }
    const tela = mundo.fonteDe(dono, ["5500922220000"]);
    const { itens: linhas } = await numeradas<Recebido>((p) => tela.recebidos({ periodo: mesDe(hoje), busca: "" }, p, 5));
    expect(linhas).toHaveLength(11);
    const entrou = (await tela.resumo(doMes(hoje))).entrou;
    expect(linhas.reduce((s, x) => s + x.valor, 0)).toBe(entrou - 50);
    expect((await tela.recebidos({ periodo: mesDe(hoje), busca: "claream" }, 1)).itens.map((x) => x.valor)).toEqual([305]);
    expect((await tela.recebidos({ periodo: mesDe(hoje), busca: "ANA SOUZA" }, 1)).itens).toHaveLength(10);
  });

  it("the current contact name shows in lists, sheet and search; the last one stays", async () => {
    const { e, d } = await gente("e2e-nome");
    const c = await d.criar(nova(e, [100]));
    await d.receber(c.cobrancaId, { chave: chave(), valor: 1, forma: "pix" });
    // Renamed by the browser itself, with its column grant.
    await f.como(e.dono, async (cli) => {
      await cli.query("update public.dados_cliente set display_name = 'Júlia Prado' where client_id = $1", [e.id]);
      await cli.query("commit");
    });
    expect((await d.lancamento(c.cobrancaId))!.contatoNome).toBe("Júlia Prado");
    expect((await d.parcelas({ filtro: "aberto", busca: "julia" }, 1)).itens[0].contatoNome).toBe("Júlia Prado");
    expect((await d.parcelas({ filtro: "aberto", busca: "souza" }, 1)).total).toBe(0);
    expect((await d.recebidos({ periodo: mesDe(hoje), busca: "prado" }, 1)).itens[0].contatoNome).toBe("Júlia Prado");
    await pool.query("update public.dados_cliente set display_name = ' ', nomewpp = 'Você' where client_id = $1", [e.id]);
    expect((await d.lancamento(c.cobrancaId))!.contatoNome).toBe("Júlia Prado");
  });

  it("an appointment in another spelling is charged on the existing contact, only when one matches", async () => {
    const { e, d } = await gente("e2e-nono");
    const sem9 = "551188887777@s.whatsapp.net";
    const com9 = "5511988887777@s.whatsapp.net";
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Nona')", [e.id, sem9]);
    const horario = async (horas: number) =>
      Number(
        (
          await um<{ id: string }>(
            pool,
            `insert into public.agendamentos (client_id, phone, nome, servico_nome, inicio, fim, origem)
             values ($1,$2,'Na agenda','Corte', now() - make_interval(hours => $3::int) - interval '30 minutes', now() - make_interval(hours => $3::int), 'time') returning id`,
            [e.id, com9, horas],
          )
        ).id,
      );
    const c = await d.criar(nova(e, [100], { phone: undefined, agendamentoId: await horario(2) }));
    expect((await d.lancamento(c.cobrancaId))!).toMatchObject({ phone: sem9, contatoNome: "Nona" });
    // Two contacts match: the appointment's own number.
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Outra')", [e.id, com9.replace("@s.whatsapp.net", "")]);
    const c2 = await d.criar(nova(e, [100], { phone: undefined, agendamentoId: await horario(5) }));
    expect((await d.lancamento(c2.cobrancaId))!.phone).toBe(com9);
  });

  it("a charged appointment is not canceled nor moved: the database and the team route refuse", async () => {
    const { e, dono, d } = await gente("e2e-agenda");
    const h = await f.horario(e, 2);
    const c = await d.criar(nova(e, [100], { phone: undefined, agendamentoId: h }));
    const mudar = (sql: string) => pool.query(`update public.agendamentos set ${sql} where id = $1`, [h]);
    for (const sql of ["status = 'cancelado', cancelado_em = now()", "inicio = inicio - interval '1 hour'", "fim = fim + interval '1 minute'"]) {
      await expect(mudar(sql)).rejects.toThrow("horario_ja_lancado");
    }
    await mudar("resumo = 'ok', status = 'confirmado'");

    estado.pessoa = dono;
    for (const corpo of [{ acao: "cancelar" }, { acao: "remarcar", inicio: new Date().toISOString() }]) {
      const res = await mudarAgendamento(
        new NextRequest(`http://app.test/api/agenda/agendamentos/${h}`, { method: "PATCH", body: JSON.stringify(corpo) }),
        { params: Promise.resolve({ id: String(h) }) },
      );
      expect([res.status, (await res.json()).codigo]).toEqual([409, "horario_ja_lancado"]);
    }
    await d.cancelar(c.cobrancaId, { chave: chave(), motivo: "x" });
    await mudar("status = 'cancelado', cancelado_em = now()");
  });

  describe("the contact queue: creation and deletion never cross", () => {
    const montar = async (nome: string, comHorario: boolean) => {
      const e = await f.empresa(nome);
      const agendamento = comHorario ? await f.horario(e, 2) : null;
      return { e, agendamento };
    };
    const criarSql = (c: pg.PoolClient, e: Empresa, agendamento: number | null) =>
      c.query(
        `select public.financeiro_criar_cobranca($1,$2,'dono',$3,$4,'Ana Souza','[{"nome":"x","valor":100}]',
           $5::jsonb, p_agendamento_id => $6) r`,
        [e.id, e.dono, chave(), e.fone, JSON.stringify([{ vencimento: hoje, valor: 100 }]), agendamento],
      );
    const apagarSql = (c: pg.PoolClient, e: Empresa) =>
      c.query("select public.apagar_contato_e_financeiro($1,$2,$3,$4)", [
        e.id, e.fone, listaDeTabelasDoContato(), [...TABELAS_MANTIDAS_DO_CONTATO],
      ]);
    /** Waits until the session is blocked on a lock: the proof that the two calls queue. */
    const bloqueada = async (c: pg.PoolClient) => {
      const { rows } = await c.query("select pg_backend_pid() pid");
      return async () => {
        for (let i = 0; i < 100; i++) {
          const { rows: r } = await pool.query("select wait_event_type from pg_stat_activity where pid = $1", [rows[0].pid]);
          if (r[0]?.wait_event_type === "Lock") return true;
          await new Promise((ok) => setTimeout(ok, 20));
        }
        return false;
      };
    };
    const duas = async <T>(fn: (a: pg.PoolClient, b: pg.PoolClient) => Promise<T>) => {
      const a = await pool.connect();
      const b = await pool.connect();
      try {
        return await fn(a, b);
      } finally {
        await a.query("rollback");
        await b.query("rollback");
        a.release();
        b.release();
      }
    };
    const vivas = async (e: Empresa) =>
      (await pool.query("select phone, contato_nome from public.financeiro_cobrancas where client_id = $1", [e.id])).rows;

    for (const comHorario of [false, true]) {
      const como = comHorario ? "from an appointment" : "by hand";

      it(`deletion first, then a charge ${como}: it waits and is refused`, async () => {
        const { e, agendamento } = await montar(`fila-a-${comHorario}`, comHorario);
        await duas(async (a, b) => {
          const espera = await bloqueada(b);
          await a.query("begin");
          await apagarSql(a, e);
          await b.query("begin");
          const criacao = criarSql(b, e, agendamento).then(() => "accepted", (x: Error) => x.message);
          expect(await espera()).toBe(true);
          await a.query("commit");
          expect(await criacao).toBe(comHorario ? "nao_encontrado" : "contato_nao_encontrado");
        });
        expect(await vivas(e)).toEqual([]);
      });

      it(`a charge ${como} first, then deletion: it waits and anonymizes it`, async () => {
        const { e, agendamento } = await montar(`fila-b-${comHorario}`, comHorario);
        await duas(async (a, b) => {
          const espera = await bloqueada(b);
          await a.query("begin");
          await criarSql(a, e, agendamento);
          await b.query("begin");
          const apagado = apagarSql(b, e).then(() => "deleted", (x: Error) => x.message);
          expect(await espera()).toBe(true);
          await a.query("commit");
          expect(await apagado).toBe("deleted");
          await b.query("commit");
        });
        expect(await vivas(e)).toEqual([{ phone: null, contato_nome: null }]);
      });
    }

    // A third session holds the installments, so the write stops halfway, holding what it already
    // locked; then the rename arrives. Neither may die of a deadlock.
    for (const nome of ["Corrigir", "a payment"] as const) {
      it(`${nome} and a rename of the contact do not deadlock`, async () => {
        const { e } = await montar(`renomear-${nome[0]}`, false);
        const { cobrancaId } = await f.criar(e, { p_parcelas: [{ vencimento: hoje, valor: 100 }] });
        const c = await pool.connect();
        try {
          await duas(async (a, b) => {
            await c.query("begin");
            await c.query("select 1 from public.financeiro_parcelas where cobranca_id = $1 for update", [cobrancaId]);
            await a.query("begin");
            await b.query("begin");
            const sql =
              nome === "Corrigir"
                ? `select public.financeiro_corrigir_cobranca($1,$2,'dono',$3,$4,'[{"nome":"x","valor":0}]')`
                : `select public.financeiro_receber($1,$2,'dono',$3,$4,100,null,'pix')`;
            const esperaB = await bloqueada(b);
            const escrita = b.query(sql, [e.id, e.dono, cobrancaId, chave()]).then(async () => {
              await b.query("commit");
              return "ok";
            }, async (x: Error) => {
              await b.query("rollback");
              return x.message;
            });
            expect(await esperaB()).toBe(true);
            const esperaA = await bloqueada(a);
            const renomeado = a
              .query("update public.dados_cliente set display_name = 'Nome Novo' where client_id = $1", [e.id])
              .then(async () => {
                await a.query("commit");
                return "ok";
              }, async (x: Error) => {
                await a.query("rollback");
                return x.message;
              });
            expect(await esperaA()).toBe(true);
            await c.query("rollback");
            expect(await Promise.all([escrita, renomeado])).toEqual(["ok", "ok"]);
          });
        } finally {
          c.release();
        }
      });
    }

    it("Corrigir and deletion queue the same way", async () => {
      const { e } = await montar("fila-corrigir", false);
      const { cobrancaId } = await f.criar(e, { p_parcelas: [{ vencimento: hoje, valor: 100 }] });
      await duas(async (a, b) => {
        const espera = await bloqueada(b);
        await a.query("begin");
        await apagarSql(a, e);
        await b.query("begin");
        const corrigida = b
          .query(`select public.financeiro_corrigir_cobranca($1,$2,'dono',$3,$4,'[{"nome":"x","valor":0}]')`, [e.id, e.dono, cobrancaId, chave()])
          .then(() => "accepted", (x: Error) => x.message);
        expect(await espera()).toBe(true);
        await a.query("commit");
        expect(await corrigida).toBe("cobranca_anonimizada");
      });
    });
  });

  // -------------------------------------------------------------------------
  // Parity: the same script on the memory source and on the database.
  // -------------------------------------------------------------------------
  it("the memory source answers like the database, method by method", async () => {
    const e = await f.empresa("paridade");
    await pool.query("delete from public.dados_cliente where client_id = $1", [e.id]);
    const contatos = CONTATOS_DE_EXEMPLO.clinica;
    for (const c of contatos) {
      await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,$3)", [e.id, c.phone, c.nome]);
    }
    const avisos = contatos[5].phone;
    const agora = Date.now();
    const hora = 3_600_000;
    const horarios: Omit<AgendamentoDeExemplo, "id">[] = [
      [-30, 0, "Corte"],
      [-50, 1, "Retorno"],
      [-70, 2, "Corte"],
      [-90, 5, "Corte"],
      [+48, 3, "Corte"],
      [-100, 0, "Corte", "cancelado"],
      [+72, 0, "Avaliação"],
    ].map(([h, quem, servicoNome, status]) => ({
      ...contatos[quem as number],
      nome: contatos[quem as number].nome,
      servicoId: null,
      servicoNome: servicoNome as string,
      inicio: agora + (h as number) * hora,
      fim: agora + (h as number) * hora + hora / 2,
      status: (status ?? "confirmado") as "confirmado" | "cancelado",
    }));
    await pool.query("update public.clients set agenda_config = '{\"ativa\": true}' where id = $1", [e.id]);
    const noBanco: number[] = [];
    for (const h of horarios) {
      const r = await um<{ id: string }>(
        pool,
        `insert into public.agendamentos (client_id, phone, nome, servico_nome, inicio, fim, origem, status, cancelado_em)
         values ($1,$2,$3,$4,$5,$6,'time',$7, case when $7 = 'cancelado' then now() end) returning id`,
        [e.id, h.phone, h.nome, h.servicoNome, new Date(h.inicio), new Date(h.fim), h.status],
      );
      noBanco.push(Number(r.id));
    }

    let papel: "dono" | "atendente" = "dono";
    const memoria = fonteDaMemoriaFinanceiro({
      agora,
      vazio: true,
      dono: () => papel === "dono",
      fora: [avisos],
      agendamentos: horarios.map((h, i) => ({ ...h, id: 900 + i })),
    });
    const banco = {
      dono: mundo.fonteDe({ clientId: e.id, userId: e.dono, papel: "dono", avisos: `${avisos}@s.whatsapp.net` }, [avisos]),
      atendente: mundo.fonteDe({ clientId: e.id, userId: e.atendente, papel: "atendente", avisos: `${avisos}@s.whatsapp.net` }, [avisos]),
    };

    const hojeSP = diaIsoSP(agora);
    const emMemoria = await roteiro(() => memoria, (p) => (papel = p), horarios.map((_, i) => 900 + i), hojeSP);
    let quem: "dono" | "atendente" = "dono";
    const emBanco = await roteiro(() => banco[quem], (p) => (quem = p), noBanco, hojeSP);

    expect(emMemoria.length).toBe(emBanco.length);
    const diferentes = emBanco
      .map((passo, i) => ({ passo: passo[0], banco: passo[1], memoria: emMemoria[i][1] }))
      .filter((x) => JSON.stringify(x.banco) !== JSON.stringify(x.memoria));
    expect(diferentes).toEqual([]);
    expect(emBanco.length).toBeGreaterThan(140);
    // The new steps must have done something, not only been refused alike.
    const feito = new Map(emBanco);
    expect(feito.get("incluir")).toMatchObject({ situacao: "incluso" });
    expect(feito.get("atendido depois de incluso")).toMatchObject({ erro: [409, "horario_incluso", expect.any(String)] });
    expect(feito.get(`agenda cheia ${SERVICOS_NA_AGENDA_MAX}`)).toMatchObject({ erro: [409, "limite_da_agenda", expect.any(String)] });
    expect(feito.get("ligar na agenda cheia")).toMatchObject({ erro: [409, "limite_da_agenda", expect.any(String)] });
    // The canceled charge of an appointment has its own row, and the appointment keeps one.
    const marinaNaLinha = feito.get("linha marina") as { tipo: string; agendamentoId: unknown; canceladaEm: unknown }[];
    expect(marinaNaLinha.filter((l) => l.tipo === "cobranca" && l.agendamentoId !== null && l.canceladaEm !== null)).toHaveLength(1);
    expect(feito.get("receber convenio")).toHaveProperty("partes");
    expect((feito.get("linha marina") as unknown[]).length).toBeGreaterThan(3);
    expect((feito.get("previstos ") as { total: number }).total).toBe(2);
    expect((feito.get("previstos total sem o incluso") as { quantidade: number }).quantidade).toBe(1);
    expect(feito.get("faltou no futuro de novo")).toMatchObject({ erro: [409, "horario_nao_cobravel", expect.any(String)] });
    expect((feito.get("corrigida com o atendimento") as { atendimentos: unknown[] }).atendimentos).toHaveLength(1);
  });
});

const IDS = new Set([
  "ultima",
  "id", "cobrancaId", "parcelaId", "parcelaIds", "pagamentoId", "despesaId", "comprovanteDe", "agendamentoId",
  "servicoId", "substituidaPor", "recebimentoId", "formaId", "inclusoEm", "inclusoCobrancaId",
]);
const INSTANTES = new Set(["criadoEm", "canceladaEm", "anonimizadaEm", "estornadoEm", "em", "confirmadoEm"]);

/** Ids, instants and key order differ between the two sources by nature; everything else may not. */
function normalizar(v: unknown, campo = ""): unknown {
  if (v === null || v === undefined) return null;
  if (IDS.has(campo)) return "#";
  if (INSTANTES.has(campo)) return "instante";
  if (campo === "inicio" || campo === "fim") return Date.parse(v as string);
  if (Array.isArray(v)) return v.map((x) => normalizar(x));
  if (campo === "porNome") return (v as string).toLowerCase();
  if (typeof v !== "object") return v;
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, normalizar((v as Record<string, unknown>)[k], k)]));
}

async function roteiro(
  fonte: () => FonteFinanceiro,
  virar: (papel: "dono" | "atendente") => void,
  ag: number[],
  hoje: string,
) {
  const passos: [string, unknown][] = [];
  const contatos = CONTATOS_DE_EXEMPLO.clinica;
  const [marina, carlos, beatriz] = contatos.map((c) => c.phone);
  const avisos = contatos[5].phone;
  let n = 0;
  const k = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const em = (dias: number) => somarDias(hoje, dias);

  async function passo<T>(nome: string, fazer: () => Promise<T>): Promise<T> {
    try {
      const r = await fazer();
      passos.push([nome, normalizar(r)]);
      return r;
    } catch (x) {
      const e = x as { status?: number; codigo?: string; message: string };
      if (e.status === undefined) throw x;
      passos.push([nome, { erro: [e.status, e.codigo, e.message] }]);
      return undefined as T;
    }
  }
  const paginas = <T>(nome: string, ler: (depois: T | null) => Promise<T[]>) => passo(nome, () => todas(ler));
  const tabela = <T>(nome: string, ler: (pagina: number) => Promise<Pagina<T>>) => passo(nome, () => numeradas(ler));
  const nova = (phone: string | undefined, itens: [string, number][], partes: [number, number][], extra: Partial<NovaCobranca> = {}) => ({
    chave: k(),
    phone,
    itens: itens.map(([nome, valor]) => ({ nome, valor })),
    parcelas: partes.map(([dias, valor]) => ({ vencimento: em(dias), valor })),
    ...extra,
  });
  const f = () => fonte();

  // creation and its refusals
  const p1 = nova(marina, [["Avaliação", 30000], ["Limpeza", 10000]], [[-40, 10000], [-10, 10000], [20, 20000]], { referencia: "proc 1" });
  const c1 = await passo("criar", () => f().criar(p1));
  await passo("criar de novo", () => f().criar(p1));
  await passo("criar mesma chave, outro valor", () => f().criar({ ...p1, referencia: "x" }));
  await passo("soma errada", () => f().criar(nova(carlos, [["A", 100]], [[1, 90]])));
  await passo("sem contato", () => f().criar(nova("5500900000099", [["A", 100]], [[1, 100]])));
  await passo("avisos", () => f().criar(nova(avisos, [["A", 100]], [[1, 100]])));
  await passo("desconto acima", () => f().criar(nova(carlos, [["A", 100]], [], { desconto: 101 })));
  await passo("horario futuro", () => f().criar(nova(undefined, [["A", 100]], [[1, 100]], { agendamentoId: ag[4] })));
  await passo("horario inexistente", () => f().criar(nova(undefined, [["A", 100]], [[1, 100]], { agendamentoId: 999999 })));
  const c2 = await passo("criar com desconto", () =>
    f().criar(nova(carlos, [["Manutenção", 9000]], [[5, 4000], [35, 4000]], { desconto: 1000, descontoMotivo: "cortesia" })));
  const zero = await passo("criar de graça", () => f().criar(nova(beatriz, [["Retorno", 0]], [])));
  // Only a courtesy: a charge with nothing owed nor paid, not "no charge".
  expect(await passo("abertos de so cortesia", () => f().abertos([beatriz]))).toEqual({ [beatriz]: { saldo: 0, atrasado: 0, pago: 0 } });
  const c3 = await passo("criar com exito", () => f().criar(nova(beatriz, [["Causa", 0]], [], { exitoPercentual: 20 })));

  // paid at once
  const paga = nova(carlos, [["Limpeza", 8000]], [[0, 8000]], { pagamento: { valor: 5000, forma: "cartao_credito", vezes: 2 } });
  await passo("criar paga", () => f().criar(paga));
  await passo("criar paga de novo", () => f().criar(paga));
  await passo("criar paga, outro pagamento", () => f().criar({ ...paga, pagamento: { valor: 1, forma: "pix" } }));
  await passo("entrada paga", () => f().criar(nova(carlos, [["B", 900]], [[0, 300], [30, 600]], { pagamento: { valor: 300, forma: "pix", pagoEm: em(-3) } })));
  await passo("pagar acima na criacao", () => f().criar(nova(carlos, [["B", 900]], [[0, 900]], { pagamento: { valor: 901, forma: "pix" } })));
  await passo("pagar no futuro na criacao", () => f().criar(nova(carlos, [["B", 900]], [[0, 900]], { pagamento: { valor: 900, forma: "pix", pagoEm: em(1) } })));
  await passo("pagar cortesia", () => f().criar(nova(carlos, [["B", 0]], [], { pagamento: { valor: 1, forma: "pix" } })));

  // payments
  const chaveDoPagamento = k();
  const r1 = await passo("receber", () => f().receber(c1.cobrancaId, { chave: chaveDoPagamento, valor: 4000, forma: "pix", pagoEm: em(-1) }));
  await passo("receber de novo", () => f().receber(c1.cobrancaId, { chave: chaveDoPagamento, valor: 4000, forma: "pix", pagoEm: em(-1) }));
  await passo("receber chave reusada", () => f().receber(c1.cobrancaId, { chave: chaveDoPagamento, valor: 1, forma: "pix" }));
  await passo("receber futuro", () => f().receber(c1.cobrancaId, { chave: k(), valor: 1, forma: "pix", pagoEm: em(1) }));
  await passo("receber acima", () => f().receber(c1.cobrancaId, { chave: k(), valor: 999999, forma: "pix" }));
  await passo("receber sem saldo", () => f().receber(zero.cobrancaId, { chave: k(), valor: 1, forma: "pix" }));
  await passo("receber parcela quitada", () => f().receber(c1.cobrancaId, { chave: k(), valor: 1, forma: "pix", parcelaId: 999999 }));
  await passo("receber inexistente", () => f().receber(999999, { chave: k(), valor: 1, forma: "pix" }));
  await passo("receber cartao", () => f().receber(c2.cobrancaId, { chave: k(), valor: 1000, forma: "cartao_credito", vezes: 3, observacao: "ok" }));

  // owner changes
  await passo("descontar", () => f().descontar(c1.cobrancaId, { chave: k(), valor: 500, motivo: "m" }));
  await passo("descontar acima", () => f().descontar(c1.cobrancaId, { chave: k(), valor: 999999, motivo: "m" }));
  await passo("renegociar soma errada", () => f().renegociar(c1.cobrancaId, { chave: k(), parcelas: [{ vencimento: em(3), valor: 1 }] }));
  await passo("renegociar", () => f().renegociar(c1.cobrancaId, { chave: k(), parcelas: [{ vencimento: em(3), valor: 35500 }] }));
  await passo("lancamento renegociado", () => f().lancamento(c1.cobrancaId));
  await passo("abertas renegociado", () => f().parcelas({ filtro: "aberto", busca: "" }, 1));
  const chaveDoEstorno = k();
  await passo("estornar", () => f().estornar(c1.cobrancaId, { chave: chaveDoEstorno, recebimentoId: r1.recebimentoId, motivo: "m" }));
  await passo("estornar de novo", () => f().estornar(c1.cobrancaId, { chave: chaveDoEstorno, recebimentoId: r1.recebimentoId, motivo: "m" }));
  await passo("ja estornado", () => f().estornar(c1.cobrancaId, { chave: k(), recebimentoId: r1.recebimentoId, motivo: "m" }));
  await passo("estorno inexistente", () => f().estornar(c1.cobrancaId, { chave: k(), recebimentoId: k(), motivo: "m" }));
  await passo("abertas depois do estorno", () => f().parcelas({ filtro: "atrasadas", busca: "" }, 1));
  await passo("exito sem percentual", () => f().definirExito(c1.cobrancaId, { chave: k(), base: 100, vencimento: hoje }));
  await passo("exito", () => f().definirExito(c3.cobrancaId, { chave: k(), base: 100001, vencimento: em(2) }));
  await passo("exito de novo", () => f().definirExito(c3.cobrancaId, { chave: k(), base: 200000, vencimento: em(4) }));
  await passo("cancelar com pagamento", () => f().cancelar(c2.cobrancaId, { chave: k(), motivo: "m" }));
  await passo("corrigir com pagamento", () =>
    f().corrigir(c2.cobrancaId, { chave: k(), itens: [{ nome: "A", valor: 1 }], parcelas: [{ vencimento: hoje, valor: 1 }] }));
  const conserto = { chave: k(), itens: [{ nome: "Retorno", valor: 500 }], parcelas: [{ vencimento: em(8), valor: 500 }] };
  const c4 = await passo("corrigir", () => f().corrigir(zero.cobrancaId, conserto));
  await passo("corrigir de novo", () => f().corrigir(zero.cobrancaId, conserto));
  await passo("corrigida", () => f().lancamento(zero.cobrancaId));
  await passo("cancelar", () => f().cancelar(c4.cobrancaId, { chave: k(), motivo: "m" }));
  await passo("cancelada de novo", () => f().cancelar(c4.cobrancaId, { chave: k(), motivo: "m" }));

  // agenda
  await tabela("falta lancar", (p) => f().faltaLancar("", p, 1));
  await passo("falta total", () => f().faltaLancarTotal());
  await passo("faltou", () => f().resolverHorario(ag[1], { chave: k(), situacao: "faltou" }));
  await passo("do horario", () => f().doHorario(ag[1]));
  await passo("faltou futuro", () => f().resolverHorario(ag[4], { chave: k(), situacao: "faltou" }));
  await passo("desfazer faltou", () => f().resolverHorario(ag[1], { chave: k(), situacao: null }));
  const doHorario = nova(undefined, [["Corte", 2500]], [[0, 2500]], { agendamentoId: ag[0] });
  const cancelavel = await passo("criar do horario", () => f().criar(doHorario));
  await passo("horario ja lancado", () => f().criar({ ...doHorario, chave: k() }));
  await passo("faltou em lancado", () => f().resolverHorario(ag[0], { chave: k(), situacao: "faltou" }));
  await passo("do horario lancado", () => f().doHorario(ag[0]));
  await tabela("falta depois", (p) => f().faltaLancar("", p, 2));

  // services
  await passo("buscar servicos", () => f().buscarServicos("a"));
  const servicos = (await tabela("servicos", (p) => f().servicos("", p, 2))).itens;
  await passo("salvar servico", () => f().salvarServico(servicos[0].id, { chave: k(), nome: "Novo nome", preco: 10 }));
  await passo("servico repetido", () => f().salvarServico(servicos[1].id, { chave: k(), nome: "NOVO NOME", preco: 10 }));
  await passo("remover servico", () => f().removerServico(servicos[1].id, { chave: k() }));
  await passo("remover removido", () => f().removerServico(servicos[1].id, { chave: k() }));
  await passo("servicos depois", () => f().servicos("", 1));

  // payment methods
  await passo("formas", () => f().formas());
  const chaveDaForma = k();
  const convenio = await passo("criar forma", () => f().criarForma({ chave: chaveDaForma, nome: "Convênio", ativa: true }));
  await passo("criar forma de novo", () => f().criarForma({ chave: chaveDaForma, nome: "Convênio", ativa: true }));
  await passo("criar forma mesma chave", () => f().criarForma({ chave: chaveDaForma, nome: "Outra", ativa: true }));
  await passo("forma reservada", () => f().criarForma({ chave: k(), nome: "cartao de CREDITO", ativa: true }));
  await passo("forma repetida", () => f().criarForma({ chave: k(), nome: "convenio", ativa: true }));
  await passo("forma sem nome", () => f().criarForma({ chave: k(), nome: " ", ativa: true }));
  const cheque = await passo("criar forma desligada", () => f().criarForma({ chave: k(), nome: "Cheque", ativa: false }));
  await passo("forma inexistente", () => f().salvarForma(999999, { chave: k(), nome: "X", ativa: true }));
  await passo("formas salvas", () => f().salvarFormas({ chave: k(), formas: ["dinheiro", "pix", "pix", "cartao_credito"], vezesMaximo: 3 }));
  await passo("formas lidas", () => f().formas());
  await passo("limite invalido", () => f().salvarFormas({ chave: k(), formas: ["pix"], vezesMaximo: 0 }));
  const c5 = await passo("criar para as formas", () => f().criar(nova(marina, [["Tratamento", 90000]], [[2, 90000]])));
  const emC5 = (nome: string, forma: "pix" | "cartao_credito" | "cartao_debito" | "personalizada", extra: { formaId?: number; vezes?: number } = {}) =>
    passo(nome, () => f().receber(c5.cobrancaId, { chave: k(), valor: 100, forma, ...extra }));
  await emC5("receber convenio", "personalizada", { formaId: convenio.formaId });
  await emC5("receber forma desligada", "personalizada", { formaId: cheque.formaId });
  await emC5("receber pronta desligada", "cartao_debito");
  await emC5("receber personalizada sem id", "personalizada");
  await emC5("receber forma de outro", "personalizada", { formaId: 999999 });
  await emC5("receber acima do limite de vezes", "cartao_credito", { vezes: 4 });
  await emC5("receber no limite de vezes", "cartao_credito", { vezes: 3 });
  await passo("criar paga no convenio", () =>
    f().criar(nova(marina, [["Exame", 500]], [[0, 500]], { pagamento: { valor: 500, forma: "personalizada", formaId: convenio.formaId } })));
  await passo("renomear forma", () => f().salvarForma(convenio.formaId, { chave: k(), nome: "Convênio Vida", ativa: true }));
  await passo("pagamentos com o nome novo", () => f().pagamentos({ phone: marina }, null));
  await passo("recebidos com o nome novo", () => f().recebidos({ periodo: mesDe(hoje), busca: "" }, 1));
  await passo("resumo por forma", () => f().resumo(doMes(hoje)));
  await passo("so a propria", () => f().salvarFormas({ chave: k(), formas: [], vezesMaximo: 1 }));
  await passo("desligar a ultima", () => f().salvarForma(convenio.formaId, { chave: k(), nome: "Convênio Vida", ativa: false }));
  await passo("religar prontas", () => f().salvarFormas({ chave: k(), formas: ["pix", "cartao_credito", "cartao_debito", "dinheiro"], vezesMaximo: 24 }));
  await passo("desligar convenio", () => f().salvarForma(convenio.formaId, { chave: k(), nome: "Convênio Vida", ativa: false }));
  await passo("sem nenhuma", () => f().salvarFormas({ chave: k(), formas: [], vezesMaximo: 1 }));
  await passo("formas no fim", () => f().formas());

  // services in and out of the agenda
  const servicoNovo = { chave: k(), nome: "Pilates", preco: 7000, naAgenda: true, duracaoMin: 50, descricao: " Aula em grupo ", inclui: "Um\nDois", combinarAntes: "" };
  const pilates = await passo("criar servico", () => f().criarServico(servicoNovo));
  await passo("criar servico de novo", () => f().criarServico(servicoNovo));
  await passo("criar servico repetido", () => f().criarServico({ chave: k(), nome: "PILATES", preco: null }));
  await passo("servico com texto", () => f().servicos("pilates", 1));
  await passo("texto fica", () => f().salvarServico(pilates.servicoId, { chave: k(), nome: "Pilates", preco: 7000, naAgenda: true, duracaoMin: 50, inclui: "" }));
  await passo("servico com texto depois", () => f().servicos("pilates", 1));
  await passo("nome longo na agenda", () => f().criarServico({ chave: k(), nome: "n".repeat(81), preco: null, naAgenda: true, duracaoMin: 30 }));
  await passo("nome longo fora", () => f().criarServico({ chave: k(), nome: "m".repeat(81), preco: null }));
  await passo("agenda sem duracao", () => f().criarServico({ chave: k(), nome: "Yoga", preco: null, naAgenda: true }));
  await passo("duracao invalida", () => f().criarServico({ chave: k(), nome: "Yoga", preco: null, naAgenda: true, duracaoMin: 4 }));
  await passo("ultimo da agenda sai", () => f().salvarServico(pilates.servicoId, { chave: k(), nome: "Pilates", preco: 7000, naAgenda: false }));
  await passo("ultimo da agenda removido", () => f().removerServico(pilates.servicoId, { chave: k() }));
  const yoga = await passo("segundo da agenda", () => f().criarServico({ chave: k(), nome: "Yoga", preco: null, naAgenda: true, duracaoMin: 30 }));
  await passo("sai da agenda", () => f().salvarServico(yoga.servicoId, { chave: k(), nome: "Yoga", preco: null, naAgenda: false }));
  for (let i = 1; i <= SERVICOS_NA_AGENDA_MAX; i++) {
    await passo(`agenda cheia ${i}`, () => f().criarServico({ chave: k(), nome: `Aula ${i}`, preco: null, naAgenda: true, duracaoMin: 30 }));
  }
  await passo("ligar na agenda cheia", () => f().salvarServico(yoga.servicoId, { chave: k(), nome: "Yoga", preco: null, naAgenda: true, duracaoMin: 30 }));
  await tabela("servicos com agenda", (p) => f().servicos("", p, 3));
  await passo("buscar na agenda e fora", () => f().buscarServicos("a"));

  // "A confirmar", "Previstos", "Já incluso" and the timeline
  for (const busca of ["", "marina", "zzz"]) {
    await tabela(`previstos ${busca}`, (p) => f().previstos(busca, p, 1));
    await passo(`previstos total ${busca}`, () => f().previstosTotal(busca));
  }
  await tabela("a confirmar com busca", (p) => f().faltaLancar("beatriz", p, 1));
  await passo("a confirmar total com busca", () => f().faltaLancarTotal("beatriz"));
  const c6 = await passo("criar tratamento", () => f().criar(nova(beatriz, [["Pacote", 60000]], [[-5, 30000], [25, 30000]])));
  await passo("incluir sem cobranca", () => f().resolverHorario(ag[2], { chave: k(), situacao: "incluso" }));
  await passo("incluir em outro contato", () => f().resolverHorario(ag[2], { chave: k(), situacao: "incluso", cobrancaId: c5.cobrancaId }));
  const chaveDoIncluso = k();
  await passo("incluir", () => f().resolverHorario(ag[2], { chave: chaveDoIncluso, situacao: "incluso", cobrancaId: c6.cobrancaId }));
  await passo("incluir de novo", () => f().resolverHorario(ag[2], { chave: chaveDoIncluso, situacao: "incluso", cobrancaId: c6.cobrancaId }));
  await passo("do horario incluso", () => f().doHorario(ag[2]));
  await passo("atendido depois de incluso", () => f().criar(nova(undefined, [["Corte", 100]], [[1, 100]], { agendamentoId: ag[2] })));
  // A future appointment may be part of a service; it leaves "Previstos" and shows in the charge.
  await passo("faltou no futuro de novo", () => f().resolverHorario(ag[6], { chave: k(), situacao: "faltou" }));
  await passo("incluir futuro", () => f().resolverHorario(ag[6], { chave: k(), situacao: "incluso", cobrancaId: c5.cobrancaId }));
  await tabela("previstos sem o incluso", (p) => f().previstos("", p, 1));
  await passo("previstos total sem o incluso", () => f().previstosTotal());
  await passo("lancamento com o futuro", () => f().lancamento(c5.cobrancaId));
  await passo("lancamento do horario", () => f().lancamento(cancelavel.cobrancaId));
  await passo("linha com o futuro", () => f().linhaDoTempo(marina, null));
  await passo("tirar o futuro", () => f().resolverHorario(ag[6], { chave: k(), situacao: null }));
  await passo("lancamento sem o futuro", () => f().lancamento(c5.cobrancaId));
  await passo("incluir futuro de novo", () => f().resolverHorario(ag[6], { chave: k(), situacao: "incluso", cobrancaId: c5.cobrancaId }));
  await passo("cancelar a do horario", () => f().cancelar(cancelavel.cobrancaId, { chave: k(), motivo: "m" }));
  await passo("a confirmar sem o incluso", () => f().faltaLancarTotal("beatriz"));
  await passo("faltou para a linha", () => f().resolverHorario(ag[1], { chave: k(), situacao: "faltou" }));
  for (const [nome, phone] of [["marina", marina], ["carlos", carlos], ["beatriz", beatriz]] as const) {
    await paginas(`linha ${nome}`, (d: Parameters<FonteFinanceiro["linhaDoTempo"]>[1]) => f().linhaDoTempo(phone, d, 2));
  }
  const c7 = await passo("corrigir o tratamento", () =>
    f().corrigir(c6.cobrancaId, { chave: k(), itens: [{ nome: "Pacote novo", valor: 100 }], parcelas: [{ vencimento: em(1), valor: 100 }] }));
  await passo("incluso segue a corrigida", () => f().doHorario(ag[2]));
  await passo("corrigida com o atendimento", () => f().lancamento(c7.cobrancaId));
  await passo("cancelar a incluidora", () => f().cancelar(c7.cobrancaId, { chave: k(), motivo: "m" }));
  await passo("incluso some", () => f().doHorario(ag[2]));
  await paginas("linha depois do cancelamento", (d: Parameters<FonteFinanceiro["linhaDoTempo"]>[1]) => f().linhaDoTempo(beatriz, d, 2));

  // payables
  const d1 = await passo("despesa", () => f().criarDespesa({ chave: k(), descricao: "Aluguel", valor: 1000, vencimento: em(-35) }));
  await passo("despesa 2", () => f().criarDespesa({ chave: k(), descricao: "Luz", valor: 200, vencimento: em(1) }));
  await passo("editar", () => f().mudarDespesa(d1.despesaId, { acao: "editar", chave: k(), descricao: "Aluguel", valor: 1100, vencimento: em(-35) }));
  await tabela("a pagar", (p) => f().despesas({ situacao: "a_pagar" }, p, 1));
  await passo("pagar futuro", () => f().mudarDespesa(d1.despesaId, { acao: "pagar", chave: k(), pagoEm: em(1) }));
  await passo("pagar", () => f().mudarDespesa(d1.despesaId, { acao: "pagar", chave: k() }));
  await passo("pagar paga", () => f().mudarDespesa(d1.despesaId, { acao: "pagar", chave: k() }));
  await passo("pagas", () => f().despesas({ situacao: "pagas" }, 1));
  await passo("resumo", () => f().resumo(doMes(hoje)));
  for (const p of [periodoDe("dia", hoje), periodoDe("semana", hoje), periodoDe("mes", em(-35)), periodoLivre(em(-60), em(40)), periodoLivre(em(-20), em(2))]) {
    await passo(`resumo ${p.modo}`, () => f().resumo(pedidoDoResumo(p, hoje)));
    await tabela(`contas ${p.modo}`, (q) => f().despesas({ situacao: "no_periodo", periodo: p }, q, 1));
    await passo(`pagas ${p.modo}`, () => f().despesas({ situacao: "pagas", periodo: p }, 1));
    await tabela(`vencem ${p.modo}`, (q) => f().parcelas({ filtro: "no_periodo", busca: "", periodo: p }, q, 1));
    await passo(`recebidos ${p.modo}`, () => f().recebidos({ periodo: p, busca: "" }, 1));
  }
  await passo("cancelar paga", () => f().mudarDespesa(d1.despesaId, { acao: "cancelar", chave: k() }));
  await passo("desfazer cancelada", () => f().mudarDespesa(d1.despesaId, { acao: "desfazer", chave: k() }));

  // receipts
  const pagamento = r1.partes[0].pagamentoId;
  const chaveDoArquivo = k();
  await passo("abrir sem arquivo", () => f().abrirComprovante(pagamento));
  await passo("anexar", () => f().anexarComprovante(pagamento, pdf(), chaveDoArquivo));
  await passo("anexar de novo", () => f().anexarComprovante(pagamento, pdf(), chaveDoArquivo));
  await passo("outro arquivo, mesma chave", () => f().anexarComprovante(pagamento, pdf("b.pdf", 9), chaveDoArquivo));
  await passo("tipo recusado", () => f().anexarComprovante(pagamento, new File(["x"], "a.txt", { type: "text/plain" }), k()));
  await passo("anexar inexistente", () => f().anexarComprovante(999999, pdf(), k()));

  // reads, page by page
  for (const filtro of ["atrasadas", "aberto"] as const) {
    for (const busca of ["", "marina", "PROC", "zzz"]) {
      await tabela(`parcelas ${filtro} ${busca}`, (p) => f().parcelas({ filtro, busca }, p, 1));
    }
  }
  for (const busca of ["", "carlos", "limpeza"]) {
    await tabela(`recebidos ${busca}`, (p) => f().recebidos({ periodo: mesDe(hoje), busca }, p, 1));
  }
  for (const phone of [marina, carlos, beatriz]) {
    await paginas("lancamentos", (d: Parameters<FonteFinanceiro["lancamentos"]>[1]) => f().lancamentos(phone, d, 1));
    await paginas("pagamentos", (d: Parameters<FonteFinanceiro["pagamentos"]>[1]) => f().pagamentos({ phone }, d, 1));
    await passo("resumo do contato", () => f().resumoDoContato(phone));
    await passo("aberto do contato", () => f().abertoDoContato(phone));
  }
  await passo("abertos da pagina", () => f().abertos([marina, carlos, beatriz]));
  await passo("abertos de ninguem", () => f().abertos([]));
  await passo("pagamentos de um", () => f().pagamentos({ cobrancaId: c1.cobrancaId }, null));
  await passo("lancamento inexistente", () => f().lancamento(999999));
  for (const c of [c1, c3, c4]) {
    await paginas("historico", (d: Parameters<FonteFinanceiro["historico"]>[1]) => f().historico(c.cobrancaId, d, 2));
  }

  // the attendant
  virar("atendente");
  await passo("att resumo", () => f().resumo(doMes(hoje)));
  await passo("att despesas", () => f().despesas({ situacao: "a_pagar" }, 1));
  await passo("att historico", () => f().historico(c1.cobrancaId, null));
  await passo("att desconto na criacao", () => f().criar(nova(carlos, [["A", 100]], [[1, 90]], { desconto: 10 })));
  await passo("att estornar", () => f().estornar(c1.cobrancaId, { chave: k(), recebimentoId: r1.recebimentoId, motivo: "m" }));
  await passo("att descontar", () => f().descontar(c1.cobrancaId, { chave: k(), valor: 1, motivo: "m" }));
  await passo("att renegociar", () => f().renegociar(c1.cobrancaId, { chave: k(), parcelas: [{ vencimento: hoje, valor: 1 }] }));
  await passo("att cancelar", () => f().cancelar(c1.cobrancaId, { chave: k(), motivo: "m" }));
  await passo("att corrigir", () => f().corrigir(c1.cobrancaId, { chave: k(), itens: [{ nome: "A", valor: 0 }], parcelas: [] }));
  await passo("att salvar", () => f().salvarServico(servicos[0].id, { chave: k(), nome: "x", preco: null }));
  await passo("att remover", () => f().removerServico(servicos[0].id, { chave: k() }));
  await passo("att despesa", () => f().criarDespesa({ chave: k(), descricao: "x", valor: 1, vencimento: hoje }));
  await passo("att mudar despesa", () => f().mudarDespesa(d1.despesaId, { acao: "cancelar", chave: k() }));
  await passo("att trocar arquivo", () => f().anexarComprovante(pagamento, pdf("c.pdf", 10), k()));
  await passo("att formas", () => f().formas());
  await passo("att salvar formas", () => f().salvarFormas({ chave: k(), formas: ["pix"], vezesMaximo: 1 }));
  await passo("att criar forma", () => f().criarForma({ chave: k(), nome: "x", ativa: true }));
  await passo("att salvar forma", () => f().salvarForma(convenio.formaId, { chave: k(), nome: "x", ativa: true }));
  await passo("att criar servico", () => f().criarServico({ chave: k(), nome: "x", preco: null }));
  await passo("att linha", () => f().linhaDoTempo(marina, null));
  await passo("att preco pelo id", () => f().precoDoHorario(servicos[0].id, "outro nome"));
  await passo("att preco pelo nome", () => f().precoDoHorario(null, servicos[0].nome.toUpperCase()));
  await passo("att preco sem servico", () => f().precoDoHorario(null, "nada disso"));
  // The same contact written without the ninth digit, as an appointment may carry it.
  await paginas("lancamentos pela outra grafia", (d: Parameters<FonteFinanceiro["lancamentos"]>[1]) =>
    f().lancamentos(marina.slice(0, 4) + marina.slice(5), d, 1));
  await passo("att previstos total", () => f().previstosTotal());
  virar("dono");
  await passo("trocar arquivo", () => f().anexarComprovante(pagamento, pdf("c.pdf", 10), k()));
  return passos;
}
