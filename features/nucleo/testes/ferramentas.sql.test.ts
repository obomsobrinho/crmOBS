// The tool adapters against the real `nucleo_*` functions (T2-07, T2-22, T2-25, T2-26, T2-34, T2-36).
import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AGENDA_PADRAO, feriadoQueFecha } from "@/lib/agenda";
import type { BusinessHours } from "@/lib/agent-prompt";
import type { PedidoEmAberto } from "@/lib/fila-de-pedidos";
import type { MidiaDoCatalogo } from "@/lib/midias";
import { diaIsoSP } from "@/lib/fuso";
import { criarDados } from "../server/dados";
import { criarExecutar, type AmbienteDasFerramentas } from "../server/ferramentas";
import { criarModeloDoNucleo, type Colhido } from "../server/modelo-do-nucleo";
import { normalizeOutput } from "@/lib/agent";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { rpcDoPg } from "./falsos";
import { um } from "./fila";

vi.mock("server-only", () => ({}));

const FONE = "5511900000003@s.whatsapp.net";
const dia = { open: true, from: "08:00", to: "18:00" };
const HORAS = { dom: dia, seg: dia, ter: dia, qua: dia, qui: dia, sex: dia, sab: dia } as BusinessHours;

/** 10h in São Paulo, three or more days ahead, never a holiday. */
function horarioLivre(dias = 3): number {
  for (let n = dias; ; n++) {
    const d = new Date(Date.now() + n * 86_400_000);
    d.setUTCHours(13, 0, 0, 0);
    if (!feriadoQueFecha(diaIsoSP(d), AGENDA_PADRAO)) return d.getTime();
  }
}

/** About an hour ahead, on the next half hour (inside the 120 minute minimum notice). */
function horarioPerto(minutos = 60): number {
  const d = new Date(Date.now() + minutos * 60_000);
  d.setUTCSeconds(0, 0);
  const resto = (d.getUTCMinutes() % 30 + 30) % 30;
  if (resto) d.setUTCMinutes(d.getUTCMinutes() + (30 - resto));
  return d.getTime();
}

describe.skipIf(!URL_DE_TESTE)("núcleo: ferramentas contra o banco", () => {
  let pool: pg.Pool;
  let c: string;
  let servicoId: number;
  const inicio = horarioLivre();
  const iso = new Date(inicio).toISOString();

  beforeAll(() => {
    pool = novoPool();
  });
  afterAll(() => pool.end());

  beforeEach(async () => {
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    c = await criarEmpresa(pool, "ferramentas");
    await pool.query("insert into public.dados_cliente (client_id, telefone, nomewpp) values ($1,$2,'Ana')", [c, FONE]);
    await pool.query("insert into public.conversations (client_id, phone) values ($1,$2)", [c, FONE]);
    servicoId = Number(
      (await um<{ id: string }>(pool, "insert into public.agenda_servicos (client_id, nome, duracao_min) values ($1,'Corte',30) returning id", [c])).id,
    );
  });

  const agendamentos = async () =>
    (await pool.query("select status, inicio from public.agendamentos where client_id = $1 order by id", [c])).rows as { status: string }[];

  function ambiente(
    extra: Partial<AmbienteDasFerramentas> = {},
    daPessoa: { id: number; inicio: number; servicoId?: number | null }[] = [],
    o: { midias?: MidiaDoCatalogo[]; pedidos?: PedidoEmAberto[] } = {},
  ) {
    return criarExecutar({
      d: criarDados(rpcDoPg(pool)),
      e: { clientId: c, phone: FONE },
      modo: "real",
      rodadaId: randomUUID(),
      versao: 1,
      temMensagem: true,
      ordem: null,
      contexto: {
        agenda: {
          config: { ...AGENDA_PADRAO, ativa: true },
          servicos: [{ id: servicoId, nome: "Corte", duracaoMin: 30 }],
          daPessoa: daPessoa.map((g, i) => ({ codigo: `A${i + 1}`, servicoId, servicoNome: "Corte", fim: g.inicio + 1_800_000, ...g })),
          hours: HORAS,
          atendimento: HORAS,
        },
        pedidos: o.pedidos ?? [],
        midias: o.midias ?? [],
        agoraMs: Date.now(),
        agenteId: null,
      },
      aviso: (resumo) => `pedido {id}: ${resumo}`,
      buscar: async () => [],
      ocupados: async () =>
        (await pool.query("select inicio, fim from public.agendamentos where client_id = $1 and status <> 'cancelado'", [c])).rows.map((r) => ({
          inicio: r.inicio.getTime(),
          fim: r.fim.getTime(),
        })),
      agora: Date.now(),
      ...extra,
    });
  }

  it("D19 horario exato agenda na hora, with the fixed sentence", async () => {
    const r = await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso });
    expect(r.estado).toBe("feita");
    expect(r.resposta).toMatch(/^Horário agendado: .+, dia \d+, às 10h$/);
    expect(r.saida?.action).toBe("agendar");
    expect(await agendamentos()).toMatchObject([{ status: "confirmado" }]);
  });

  it("D19 never books without a customer message, nor a taken slot", async () => {
    expect((await ambiente({ temMensagem: false })("marcar", { opcao: null, servico: "Corte", inicio: iso })).estado).toBe("recusada");
    await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso });
    expect((await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso })).estado).toBe("recusada");
    expect(await agendamentos()).toHaveLength(1);
  });

  it("D12 the round that offers never books; the customer's answer does", async () => {
    const args = { servico: "Corte", dia: diaIsoSP(inicio), periodo: "manha" };
    const oferta = await ambiente()("ver_horarios", args);
    const id = Number(/opção (\d+)/.exec(oferta.texto)![1]);
    const mesma = await ambiente()("marcar", { opcao: id, servico: null, inicio: null });
    expect(mesma).toMatchObject({ estado: "recusada" });
    const depois = await ambiente({ versao: 2 })("marcar", { opcao: id, servico: null, inicio: null });
    expect(depois.estado).toBe("feita");
    expect(depois.resposta).toBeUndefined();
  });

  it("D35 cancelar confirma qual, then cancels and asks for the new day", async () => {
    await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso });
    const { id } = await um<{ id: string }>(pool, "select id from public.agendamentos where client_id = $1", [c]);
    const meus = [{ id: Number(id), inicio }];
    const primeira = await ambiente({}, meus)("cancelar", { agendamento: "A1" });
    expect(primeira.texto).toContain("confirme com a pessoa");
    expect(await agendamentos()).toMatchObject([{ status: "confirmado" }]);
    const segunda = await ambiente({ versao: 2 }, meus)("cancelar", { agendamento: "A1" });
    expect(segunda.estado).toBe("feita");
    expect(segunda.texto).toContain("para que dia a pessoa quer remarcar");
    expect(await agendamentos()).toMatchObject([{ status: "cancelado" }]);
  });

  it("a move under 24 hours says so to the team (owner, 2026-12-22)", async () => {
    await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso });
    // A move writes a new row, so the one still standing is read again each time.
    const mover = async (periodo: string, horasAntes: number, versao: number) => {
      const g = await um<{ id: string; inicio: Date }>(pool, "select id, inicio from public.agendamentos where client_id = $1 and status = 'confirmado'", [c]);
      const agora = g.inicio.getTime() - horasAntes * 3600_000;
      const oferta = await ambiente({ versao, agora })("ver_horarios", { servico: "Corte", dia: diaIsoSP(inicio), periodo });
      const opcao = Number(/opção (\d+)/.exec(oferta.texto)![1]);
      const meus = [{ id: Number(g.id), inicio: g.inicio.getTime() }];
      const r = await ambiente({ versao: versao + 1, agora }, meus)("remarcar", { agendamento: "A1", opcao, inicio: null });
      expect(r.estado).toBe("feita");
      return r.saida?.summary ?? "";
    };
    const cedo = await mover("tarde", 30, 1);
    expect(cedo).toContain("Remarcou Corte de ");
    expect(cedo).not.toContain("menos de 24 horas");
    expect(await mover("manha", 23, 3)).toContain("menos de 24 horas");
  });

  it("a service that left the agenda is not moved, and the one that remains never takes its place", async () => {
    await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso });
    const { id } = await um<{ id: string }>(pool, "select id from public.agendamentos where client_id = $1", [c]);
    const outro = Number(
      (await um<{ id: string }>(pool, "insert into public.agenda_servicos (client_id, nome, duracao_min) values ($1,'Barba',30) returning id", [c])).id,
    );
    await pool.query("update public.agenda_servicos set na_agenda = false where id = $1", [servicoId]);
    const agenda = { config: { ...AGENDA_PADRAO, ativa: true }, servicos: [{ id: outro, nome: "Barba", duracaoMin: 30 }], hours: HORAS, atendimento: HORAS };
    const semServico = (servicoDoHorario: number | null, modo: "real" | "observa" = "real") =>
      ambiente({
        modo,
        versao: 2,
        confirmado: { trocar: Number(id) },
        contexto: {
          agenda: { ...agenda, daPessoa: [{ codigo: "A1", id: Number(id), servicoId: servicoDoHorario, servicoNome: "Corte", inicio, fim: inicio + 1_800_000 }] },
          pedidos: [],
          midias: [],
          agoraMs: Date.now(),
          agenteId: null,
        },
      });
    const novo = new Date(inicio + 86_400_000).toISOString();
    const recusa = { estado: "recusada", texto: "Serviço não encontrado." };
    expect(await semServico(servicoId)("remarcar", { agendamento: "A1", opcao: null, inicio: novo })).toEqual(recusa);
    const oferta = await semServico(servicoId)("ver_horarios", { servico: "Barba", dia: diaIsoSP(inicio + 86_400_000), periodo: "tarde" });
    const opcao = Number(/opção (\d+)/.exec(oferta.texto)![1]);
    expect(await semServico(servicoId)("remarcar", { agendamento: "A1", opcao, inicio: null })).toEqual(recusa);
    expect(await agendamentos()).toMatchObject([{ status: "confirmado", inicio: new Date(inicio) }]);
    // A legacy appointment with no service is not caught by this rule: it keeps today's path.
    const antigo = await semServico(null, "observa")("remarcar", { agendamento: "A1", opcao: null, inicio: novo });
    expect(antigo.estado).toBe("faria");
  });

  it("D11 D14 a request holds the slot; the team's answer confirms it", async () => {
    const pedido = await ambiente()("chamar_pessoa", { resumo: "Quer às 10h", cliente_pediu: false, horario: { servico: "Corte", inicio: iso } });
    expect(pedido.estado).toBe("feita");
    expect(await agendamentos()).toMatchObject([{ status: "segurado" }]);
    const { id, origem } = await um<{ id: string; origem: string }>(pool, "select id, origem from public.handoffs where client_id = $1", [c]);
    expect(origem).toBe("ia");
    const sim = await ambiente({ ordem: { handoffId: Number(id), segurado: inicio }, temMensagem: false })("responder_horario_segurado", { decisao: "pode" });
    expect(sim.estado).toBe("feita");
    expect(await agendamentos()).toMatchObject([{ status: "confirmado" }]);
  });

  it("D14 a reply the check refuses still opens the request, once, with its notice", async () => {
    let colhido: Colhido | undefined;
    const modelo = criarModeloDoNucleo({
      d: criarDados(rpcDoPg(pool)),
      e: { clientId: c, phone: FONE },
      modo: "real",
      rodadaId: randomUUID(),
      versao: 1,
      temMensagem: true,
      ordem: null,
      aviso: (resumo) => `pedido {id}: ${resumo}`,
      buscar: async () => [],
      ocupados: async () => [],
      aceitos: [{ valor: "R$ 40", origem: "pessoa", fonte: "pedido 1" }],
      modelo: async () => ({ output: normalizeOutput({ messages: ["Fica R$ 40"] }), usage: null, model: "gpt-5.4-mini" }),
      agora: () => Date.now(),
      colher: (x) => (colhido = x),
    });
    const contexto = { agenda: null, pedidos: [], midias: [], agoraMs: Date.now(), agenteId: null };
    const rodada = await modelo({ persona: "P", history: [], message: "quanto custa?", apiKey: "k" }, contexto);
    // O12: a value a person typed earlier passes the check and is recorded with its source.
    expect(colhido).toBeUndefined();
    const fim = await rodada.fechar(rodada.output, false);
    expect(fim).toEqual({ agendou: false, pedidoNaFila: false });
    expect(colhido?.valores).toMatchObject([{ valor: "R$ 40", origem: "pessoa" }]);
    expect((await rodada.fechar(rodada.output, true)).pedidoNaFila).toBe(true);
    const acoes = await pool.query("select tipo, resultado->>'aviso' as aviso from public.nucleo_acoes where client_id = $1", [c]);
    expect(acoes.rows).toHaveLength(1);
    expect(acoes.rows[0]).toMatchObject({ tipo: "abrir_pedido" });
    expect(acoes.rows[0].aviso).toMatch(/^pedido \d+: /);
  });

  it("T2-05b enviar_midia picks a catalog media for the reply, unknown keys refused", async () => {
    const midia: MidiaDoCatalogo = {
      chave: "tabela", tipo: "image", path: `${c}/tabela.jpg`, mime: "image/jpeg",
      nomeArquivo: "tabela.jpg", descricao: "tabela de preços", quandoEnviar: "quando perguntarem o preço", legenda: "Tabela",
    };
    const ex = ambiente({}, [], { midias: [midia] });
    const r = await ex("enviar_midia", { chave: "tabela" });
    expect(r).toMatchObject({ estado: "lido", saida: { midia: "tabela" } });
    expect((await ex("enviar_midia", { chave: "outra" })).estado).toBe("recusada");
    expect((await ambiente()("enviar_midia", { chave: "tabela" })).estado).toBe("recusada");
  });

  it("T2-28 one request per subject; origem cliente vs ia by cliente_pediu", async () => {
    const ex = ambiente();
    const primeira = await ex("chamar_pessoa", { resumo: "Quero desconto no pacote", cliente_pediu: true, horario: null });
    expect(primeira.estado).toBe("feita");
    expect(primeira.saida).toMatchObject({ action: "pausar" });
    const { id } = await um<{ id: string }>(pool, "select id from public.handoffs where client_id = $1", [c]);
    expect(await um<{ origem: string }>(pool, "select origem from public.handoffs where id = $1", [id])).toEqual({ origem: "cliente" });
    expect(primeira.texto).toContain("Pedido de ajuda aberto");

    // A new fact on the same subject updates the open request instead of opening a second one.
    const ex2 = ambiente({}, [], { pedidos: [{ id: Number(id), summary: "Quero desconto no pacote", motivo: null }] });
    const segunda = await ex2("chamar_pessoa", { resumo: "Quero desconto no pacote e tambem uma data", cliente_pediu: false, horario: null });
    expect(segunda.estado).toBe("feita");
    const linhas = (await pool.query("select summary, origem from public.handoffs where client_id = $1", [c])).rows as { summary: string; origem: string }[];
    expect(linhas).toEqual([{ summary: "Quero desconto no pacote e tambem uma data", origem: "cliente" }]);
    // D3 sem repetir aviso em 30 minutos: an update carries no new notice in the core path.
    const acao = await um<{ aviso: string | null; novo: boolean }>(
      pool, "select resultado->>'aviso' as aviso, (resultado->>'novo')::boolean as novo from public.nucleo_acoes where client_id = $1 order by id desc limit 1", [c],
    );
    expect(acao).toEqual({ aviso: null, novo: false });

    // A different subject with cliente_pediu false is the AI's own request.
    const ex3 = ambiente({}, [], { pedidos: [{ id: Number(id), summary: "Quero desconto no pacote e tambem uma data", motivo: null }] });
    await ex3("chamar_pessoa", { resumo: "Preciso de nota fiscal", cliente_pediu: false, horario: null });
    const origens = (await pool.query("select origem from public.handoffs where client_id = $1 order by id", [c])).rows.map((r) => r.origem);
    expect(origens).toEqual(["cliente", "ia"]);

    // C25: the person asks for someone about a request the AI had opened: it is theirs now, and stays theirs.
    const nota = await um<{ id: string }>(pool, "select id from public.handoffs where client_id = $1 and origem = 'ia'", [c]);
    const origemDaNota = async () => (await um<{ origem: string }>(pool, "select origem from public.handoffs where id = $1", [nota.id])).origem;
    const ex4 = ambiente({}, [], { pedidos: [{ id: Number(nota.id), summary: "Preciso de nota fiscal", motivo: null }] });
    await ex4("chamar_pessoa", { resumo: "Preciso de nota fiscal e quer falar com uma pessoa", cliente_pediu: true, horario: null });
    expect(await origemDaNota()).toBe("cliente");
    await pool.query("update public.handoffs set origem = 'falha' where id = $1", [nota.id]);
    await ex4("chamar_pessoa", { resumo: "Preciso de nota fiscal hoje, com uma pessoa", cliente_pediu: true, horario: null });
    expect(await origemDaNota()).toBe("falha");
  });

  it("D17 aviso na hora: outside business hours the notice still goes out at once", async () => {
    const ex = ambiente({ voltaDoTime: "amanhã, segunda, às 9h" });
    const r = await ex("chamar_pessoa", { resumo: "Precisa de desconto", cliente_pediu: false, horario: null });
    expect(r.estado).toBe("feita");
    expect(r.texto).toContain("A frase de quando a equipe volta já vai junto da sua resposta");
    const acao = await um<{ aviso: string; novo: boolean }>(
      pool, "select resultado->>'aviso' as aviso, (resultado->>'novo')::boolean as novo from public.nucleo_acoes where client_id = $1", [c],
    );
    expect(acao.novo).toBe(true);
    expect(acao.aviso).toMatch(/^pedido \d+: /);
  });

  it("D22 dia distante avisa na hora: a slot 30 days ahead is held and noticed at once", async () => {
    const longe = horarioLivre(30);
    const r = await ambiente()("chamar_pessoa", {
      resumo: "Quer dia distante", cliente_pediu: false,
      horario: { servico: "Corte", inicio: new Date(longe).toISOString() },
    });
    expect(r.estado).toBe("feita");
    expect(await agendamentos()).toMatchObject([{ status: "segurado" }]);
    const acao = await um<{ aviso: string }>(
      pool, "select resultado->>'aviso' as aviso from public.nucleo_acoes where client_id = $1", [c],
    );
    expect(acao.aviso).toMatch(/^pedido \d+: /);
  });

  it("D35 remarcar confirma antes: two appointments, the AI names which one", async () => {
    await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso });
    const outroInicio = horarioLivre(5);
    await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: new Date(outroInicio).toISOString() });
    const rows = (await pool.query("select id, inicio from public.agendamentos where client_id = $1 order by id", [c])).rows as { id: string; inicio: Date }[];
    expect(rows).toHaveLength(2);
    const meus = [
      { id: Number(rows[0].id), inicio },
      { id: Number(rows[1].id), inicio: outroInicio },
    ];
    const oferta = await ambiente({}, meus)("ver_horarios", { servico: "Corte", dia: diaIsoSP(inicio), periodo: "manha" });
    const opcaoId = Number(/opção (\d+)/.exec(oferta.texto)![1]);
    // Before the customer's new message (same version the offer was made at), nothing moves.
    const antes = await ambiente({}, meus)("remarcar", { agendamento: "A2", opcao: opcaoId, inicio: null });
    expect(antes.estado).toBe("recusada");
    const depois = await ambiente({ versao: 2 }, meus)("remarcar", { agendamento: "A2", opcao: opcaoId, inicio: null });
    expect(depois.estado).toBe("feita");
    const finais = (await pool.query("select inicio, status from public.agendamentos where client_id = $1 and status = 'confirmado' order by inicio", [c])).rows as { inicio: Date; status: string }[];
    // The named appointment (A2, the later one) is the one that moved to the offered slot; A1 stayed.
    expect(finais).toHaveLength(2);
    expect(finais.some((f) => f.inicio.getTime() === inicio)).toBe(true);
    expect(finais.some((f) => f.inicio.getTime() === outroInicio)).toBe(false);
  });

  it("T2-38 nao pode releases the held slot and the next offer shows it again", async () => {
    const pedido = await ambiente()("chamar_pessoa", { resumo: "Quer às 10h", cliente_pediu: false, horario: { servico: "Corte", inicio: iso } });
    expect(pedido.estado).toBe("feita");
    expect(await agendamentos()).toMatchObject([{ status: "segurado" }]);
    const { id } = await um<{ id: string }>(pool, "select id from public.handoffs where client_id = $1", [c]);
    const nao = await ambiente({ ordem: { handoffId: Number(id), segurado: inicio }, temMensagem: false })(
      "responder_horario_segurado", { decisao: "nao_pode" },
    );
    expect(nao.estado).toBe("feita");
    expect(await agendamentos()).toEqual([]);
    const oferta = await ambiente()("ver_horarios", { servico: "Corte", dia: diaIsoSP(inicio), periodo: "manha" });
    expect(oferta.texto).toContain("Horários livres de Corte");
    expect(oferta.texto).toMatch(/opção \d+:/);
    // The released time itself is bookable again.
    expect((await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: iso })).estado).toBe("feita");
  });

  it("T2-38 pode confirms the held slot in place and lifts the minimum notice for that slot only", async () => {
    const perto = horarioPerto(60);
    const pertoIso = new Date(perto).toISOString();
    const pedido = await ambiente()("chamar_pessoa", { resumo: "Quer logo", cliente_pediu: false, horario: { servico: "Corte", inicio: pertoIso } });
    expect(pedido.estado).toBe("feita");
    const { id } = await um<{ id: string }>(pool, "select id from public.handoffs where client_id = $1 and horario_segurado_id is not null", [c]);
    expect(id).toBeTruthy();
    const sim = await ambiente({ ordem: { handoffId: Number(id), segurado: perto }, temMensagem: false })(
      "responder_horario_segurado", { decisao: "pode" },
    );
    expect(sim.estado).toBe("feita");
    expect(await agendamentos()).toMatchObject([{ status: "confirmado" }]);
    // The same minimum notice still refuses a direct booking of another near slot.
    const direto = await ambiente()("marcar", { opcao: null, servico: "Corte", inicio: new Date(horarioPerto(90)).toISOString() });
    expect(direto.estado).toBe("recusada");
    expect(await agendamentos()).toHaveLength(1);
  });

  it("D14 conversa continua com pedido aberto (T2-39 open requests block reaches the model)", async () => {
    let visto: { pedidosAbertos?: string[]; pedidosResolvidos?: unknown; nucleo?: { regras?: string } } | undefined;
    const modelo = criarModeloDoNucleo({
      d: criarDados(rpcDoPg(pool)),
      e: { clientId: c, phone: FONE },
      modo: "real",
      rodadaId: randomUUID(),
      versao: 1,
      temMensagem: true,
      ordem: null,
      aviso: () => null,
      buscar: async () => [],
      ocupados: async () => [],
      aceitos: [],
      modelo: async (p) => {
        visto = p as typeof visto;
        return { output: normalizeOutput({ messages: ["seguimos"] }), usage: null, model: "gpt-5.4-mini" };
      },
      agora: () => Date.now(),
      colher: () => {},
    });
    const contexto = { agenda: null, pedidos: [{ id: 9, summary: "Desconto no pacote", motivo: null }], midias: [], agoraMs: Date.now(), agenteId: null };
    const chamada = {
      persona: "P", history: [], message: "e aí?", apiKey: "k",
      pedidosAbertos: ["Desconto no pacote"], pedidosResolvidos: ["Pedido X resolvido hoje"],
    } as Parameters<Parameters<typeof criarModeloDoNucleo>[0]["modelo"]>[0];
    await modelo(chamada, contexto as never);
    expect(visto?.pedidosAbertos).toEqual(["Desconto no pacote"]);
    expect(visto?.pedidosResolvidos).toBeTruthy();
    expect(visto?.nucleo?.regras).toContain("siga atendendo os outros assuntos");
  });

  it("T3-14 buscar_conversa_antiga: injected scope, nothing-found text, fontes empty (never a guardrail source)", async () => {
    const antiga = await um<{ id: string }>(
      pool,
      "insert into public.chat_messages (client_id, phone, user_message) values ($1,$2,'o preço era 50 na época') returning id",
      [c, FONE],
    );
    const recente = await um<{ id: string }>(
      pool,
      "insert into public.chat_messages (client_id, phone, user_message) values ($1,$2,'mensagem recente') returning id",
      [c, FONE],
    );
    const executar = ambiente(
      { buscaAntiga: { antesDe: Number(recente.id), numeroDeAvisos: null } },
    );
    const achou = await executar("buscar_conversa_antiga", { texto: "preço época" });
    expect(achou.estado).toBe("lido");
    expect(achou.texto).toContain("o preço era 50");
    expect(achou.fontes).toEqual([]);
    expect(Number(antiga.id)).toBeLessThan(Number(recente.id));
    const nada = await executar("buscar_conversa_antiga", { texto: "assunto inexistente" });
    expect(nada.texto).toContain("nunca invente");
    // The same call twice in a round runs once is pensar's dedupe (T2-11), proved there.
  });

  it("observa writes nothing", async () => {
    const obs = ambiente({ modo: "observa" });
    expect((await obs("marcar", { opcao: null, servico: "Corte", inicio: iso })).estado).toBe("faria");
    expect((await obs("chamar_pessoa", { resumo: "x", cliente_pediu: true, horario: null })).estado).toBe("faria");
    await obs("ver_horarios", { servico: "Corte", dia: diaIsoSP(inicio), periodo: "manha" });
    expect(await agendamentos()).toHaveLength(0);
    for (const t of ["handoffs", "nucleo_propostas", "nucleo_acoes"]) {
      expect((await pool.query(`select 1 from public.${t} where client_id = $1`, [c])).rowCount).toBe(0);
    }
  });
});
