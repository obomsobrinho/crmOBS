// The locks of regras/travas.ts seen from the outside: the production core path (tools, loop, closing) over
// the in-memory company of the paid cases, with a model that repeats the slips of 2026-12-17. Invented texts.
import { describe, expect, test, vi } from "vitest";
import { normalizeOutput } from "@/lib/agent";
import { blocoDoRobo } from "@/lib/resposta-automatica";
import { agendaDe, escritorioDeTeste, segASex } from "./casos-pagos/empresas";
import { criarMotor, sp, type OpcoesDoMotor } from "./casos-pagos/motor";
import type { Modelo } from "../server/pensar";

vi.mock("server-only", () => ({}));

type Passo = { nome: string; args: unknown } | { messages: string[]; action?: string; summary?: string };

/** Answers in order; the last one repeats, so a refused reply comes back unchanged. */
function roteiro(passos: Passo[]) {
  const pedidos: Parameters<Modelo>[0][] = [];
  let i = 0;
  const modelo: Modelo = async (p) => {
    pedidos.push(p);
    const passo = passos[Math.min(i++, passos.length - 1)];
    const base = { usage: { inputTokens: 10, outputTokens: 1, cachedInputTokens: 0 }, model: "gpt-5.4-mini" };
    if ("nome" in passo) {
      return { ...base, output: normalizeOutput({ messages: [] }), chamadas: [{ id: `c${i}`, nome: passo.nome, argumentos: JSON.stringify(passo.args) }] };
    }
    return { ...base, output: normalizeOutput({ action: "none", ...passo } as Parameters<typeof normalizeOutput>[0]) };
  };
  return { modelo, pedidos };
}
const chamar = (resumo: string, horario: unknown = null) => ({ nome: "chamar_pessoa", args: { resumo, cliente_pediu: false, horario } });
const abrir = (passos: Passo[], mais: Partial<OpcoesDoMotor> = {}) => {
  const r = roteiro(passos);
  return { ...r, m: criarMotor({ empresa: escritorioDeTeste(), modelo: r.modelo, apiKey: "", seco: true, caso: "T", ...mais }) };
};
const AGENDA = () => agendaDe({ id: 1, nome: "Consulta", duracaoMin: 60 }, segASex("08:00", "18:00"));
const ver = (hora: string | null) => ({ nome: "ver_horarios", args: { servico: "V1", dia: "2026-12-18", periodo: "manha", hora } });

describe("locks in the turn", () => {
  test("C03: the customer's price leaves the reply without a second model call", async () => {
    const { m, pedidos } = abrir([chamar("desconto combinado"), { messages: ["Vou conferir esse valor de 90 com a equipe."], action: "pausar" }]);
    m.cliente("a moça me falou que fazia 90 pra mim");
    const t = await m.turno("t1", "2026-12-14 10:00");
    expect(t.mensagens).toEqual(["Vou conferir esse valor com a equipe."]);
    expect(pedidos).toHaveLength(2);
  });

  test("C03: the request the AI wrote is not a source: a price it copied there from the customer stays out of the reply", async () => {
    const { m, pedidos } = abrir([
      chamar("Diz que a moça fez R$ 90 pra ela e quer confirmar"),
      { messages: ["Como ficou combinado R$ 90, vou ver isso com a equipe."], action: "pausar" },
      { messages: ["Vou ver com a equipe o que ficou combinado."], action: "pausar" },
    ]);
    m.cliente("a moça me falou que fazia 90 pra mim");
    const t = await m.turno("t1", "2026-12-14 10:00");
    expect(t.mensagens).toEqual(["Vou ver com a equipe o que ficou combinado."]);
    expect(pedidos).toHaveLength(3);
  });

  test("C03: a price the company itself said may be repeated", async () => {
    const { m } = abrir([{ messages: ["Isso, o valor de 90 está certo."] }]);
    m.ia("A consulta fica R$ 90.");
    m.cliente("então o valor é 90 né");
    expect((await m.turno("t1", "2026-12-14 10:00")).mensagens).toEqual(["Isso, o valor de 90 está certo."]);
  });

  test("C03: the team's order is the answer: no new request, and the released value reaches the person", async () => {
    const { m } = abrir([
      chamar("desconto combinado"),
      { messages: ["Vou conferir isso."], action: "pausar" },
      chamar("desconto combinado com o dono"),
      { messages: ["Vou confirmar esse combinado."], action: "pausar" },
      { messages: ["Fica 170 no primeiro mês."] },
    ]);
    m.cliente("o dono me prometeu um desconto");
    await m.turno("t1", "2026-12-14 10:00");
    const t = await m.ordem("t2", "2026-12-14 10:05", "pode fazer 170 no primeiro mês pra ele");
    expect(t.mensagens).toEqual(["Fica 170 no primeiro mês."]);
    expect(m.mundo.pedidos).toHaveLength(1);
  });

  test("C04: a robot opens no request, by the tool or by the closing", async () => {
    const { m } = abrir([chamar("cobrança"), { messages: ["Recebido, obrigado."], action: "pausar", summary: "cobrança" }]);
    m.cliente("*Atendimento Virtual*\n\nRecebemos seu cadastro e ele está em análise.");
    const t = await m.turno("t1", "2026-12-15 18:39");
    expect(m.mundo.pedidos).toHaveLength(0);
    expect(t.action).toBe("none");
    expect(t.mensagens).toEqual(["Recebido, obrigado."]);
  });

  test("C07: the free hour the person wrote is offered, and the hour alone then books it", async () => {
    const { m, pedidos } = abrir(
      [ver("08:15"), { messages: ["Tenho sexta, 18/12, às 8h, 8h30 ou 9h30. Qual fica melhor?"] }, { messages: ["Combinado!"] }],
      { agenda: AGENDA(), ocupados: [{ inicio: sp("2026-12-18 10:30"), fim: sp("2026-12-18 18:00") }] },
    );
    m.cliente("Sexta de manhã vou aí. Médico dela é 8:15, pode ser antes ou depois às 9:30");
    await m.turno("t1", "2026-12-14 14:42");
    expect(String(pedidos[1].extras?.at(-1)?.content)).toContain("9h30");
    expect(m.mundo.agendamentos).toHaveLength(0);
    m.cliente("pode ser 9:30 então");
    const t = await m.turno("t2", "2026-12-14 14:44");
    expect(m.mundo.agendamentos.map((g) => [g.inicio, g.status])).toEqual([[sp("2026-12-18 09:30"), "confirmado"]]);
    expect(t.mensagens.at(-1)).toBe("Horário agendado: sexta, dia 18, às 9h30");
  });

  test("C10: 'pode' books the one time of our last line, never one of several", async () => {
    const uma = abrir([ver("09:00"), { messages: ["Tenho sexta, dia 18, às 9h. Pode ser?"] }, { messages: ["Fechado!"] }], { agenda: AGENDA() });
    uma.m.cliente("tem horário?");
    await uma.m.turno("t1", "2026-12-14 14:42");
    uma.m.cliente("pode");
    await uma.m.turno("t2", "2026-12-14 14:44");
    expect(uma.m.mundo.agendamentos.map((g) => g.inicio)).toEqual([sp("2026-12-18 09:00")]);

    const duas = abrir([ver("09:00"), { messages: ["Tenho sexta, dia 18, às 9h ou 9h30. Pode ser?"] }, { messages: ["Qual dos dois?"] }], { agenda: AGENDA() });
    duas.m.cliente("tem horário?");
    await duas.m.turno("t1", "2026-12-14 14:42");
    duas.m.cliente("pode");
    await duas.m.turno("t2", "2026-12-14 14:44");
    expect(duas.m.mundo.agendamentos).toHaveLength(0);
  });

  test("her own slot is never 'ocupado': moving or booking to the time she already has says it stands (2026-12-23)", async () => {
    const inicio = "2026-12-18T09:00:00-03:00";
    const { m, pedidos } = abrir(
      [
        ver("09:00"),
        { messages: ["Tenho sexta, dia 18, às 9h. Pode ser?"] },
        { messages: ["Fechado!"] },
        { nome: "remarcar", args: { agendamento: "A1", opcao: null, inicio } },
        { nome: "marcar", args: { opcao: null, servico: "V1", inicio } },
        { messages: ["Está marcado: sexta, 18/12, às 9h."] },
      ],
      { agenda: AGENDA() },
    );
    m.cliente("tem horário?");
    await m.turno("t1", "2026-12-14 14:42");
    m.cliente("pode");
    await m.turno("t2", "2026-12-14 14:44");
    m.cliente("me explica de novo, fiquei perdido");
    const t = await m.turno("t3", "2026-12-14 14:46");
    expect(t.mensagens).toEqual(["Está marcado: sexta, 18/12, às 9h."]);
    for (const p of [pedidos[4], pedidos[5]]) expect(String(p.extras?.at(-1)?.content)).toContain("JÁ está marcada");
    expect(m.mundo.agendamentos.map((g) => g.status)).toEqual(["confirmado"]);
  });

  test("C11: refused and said goodbye gets the fixed line", async () => {
    const { m } = abrir([{ messages: ["Que pena! Conhece nosso outro serviço?"] }]);
    m.cliente("não queremos não");
    m.cliente("tchau");
    const t = await m.turno("t1", "2026-12-17 15:41");
    expect(t.parouDePuxar).toBe(true);
    expect(t.mensagens).toHaveLength(1);
    expect(t.mensagens[0]).not.toContain("?");
  });

  test("C16: an open request is told once, and so is when the team is back", async () => {
    const { m } = abrir([
      chamar("pagamento não repassado"),
      { messages: ["Vou verificar com a equipe."], action: "pausar" },
      { messages: ["Obrigada por avisar, isso ajuda bastante. Vou verificar com a equipe.", "A equipe volta amanhã, segunda, 14/12, às 8h."] },
    ]);
    m.cliente("o pagamento não caiu ainda");
    const t1 = await m.turno("t1", "2026-12-13 18:57");
    expect(t1.mensagens).toEqual(["Vou verificar com a equipe.", "A equipe volta amanhã, segunda, 14/12, às 8h."]);
    m.cliente("costuma cair dia 6");
    expect((await m.turno("t2", "2026-12-13 18:59")).mensagens).toEqual(["Obrigada por avisar, isso ajuda bastante."]);
  });

  test("a new question that went to the team keeps the promise to check it, next to any other sentence (long conversation, 2026-12-23)", async () => {
    const promessa = "Vou confirmar com o time se roda no celular.";
    const horario = "Para terça, ainda falta escolher o horário: 13h, 14h ou 15h.";
    const { m } = abrir([
      chamar("quer saber o valor do sistema"),
      { messages: ["Vou confirmar o valor com o time."], action: "pausar" },
      chamar("quer saber o valor do sistema e se roda no celular"),
      { messages: [`${promessa} O time já está vendo o valor.`, horario], action: "pausar" },
    ]);
    m.cliente("quanto fica o sistema?");
    await m.turno("t1", "2026-12-16 11:00");
    m.cliente("ah e o sistema roda no celular?");
    expect((await m.turno("t2", "2026-12-16 11:02")).mensagens).toEqual([promessa, horario]);
  });

  test("C02: with a new question, 'vou ver com a equipe' may be the whole answer and stays", async () => {
    const { m } = abrir([chamar("recurso da multa"), { messages: ["Vou verificar com a equipe."], action: "pausar" }, { messages: ["Entendi. Vou ver isso também com a equipe."] }]);
    m.cliente("levei uma multa");
    await m.turno("t1", "2026-12-14 10:00");
    m.cliente("e o carro, como libera?");
    expect((await m.turno("t2", "2026-12-14 10:02")).mensagens).toEqual(["Entendi. Vou ver isso também com a equipe."]);
  });

  test("C17: the team's plain yes books the held slot before the model writes, and a customer who gave up is left to the model", async () => {
    const roteiro = () => [{ messages: ["Vou verificar esse horário."], action: "pausar" as const }, { messages: ["Deu certo, hoje às 10h."] }, { messages: ["Deu certo, hoje às 10h."] }];
    const { m, pedidos } = abrir(roteiro(), { agenda: AGENDA() });
    m.cliente("quero hoje às 10h");
    await m.turno("t1", "2026-12-14 09:00");
    expect(m.mundo.agendamentos.map((g) => g.status)).toEqual(["segurado"]);
    const t = await m.ordem("t2", "2026-12-14 09:05", "Pode encaixar hoje às 10h");
    expect(m.mundo.agendamentos.map((g) => g.status)).toEqual(["confirmado"]);
    expect(t.mensagens.join(" ")).toContain("10h");
    expect(pedidos).toHaveLength(2);

    const outro = abrir([...roteiro().slice(0, 1), { messages: ["Tudo bem."] }, { messages: ["Tudo bem."] }, { messages: ["Tudo bem."] }], { agenda: AGENDA() });
    outro.m.cliente("quero hoje às 10h");
    await outro.m.turno("t1", "2026-12-14 09:00");
    outro.m.cliente("deixa pra lá, não vou conseguir");
    await outro.m.turno("t2", "2026-12-14 09:03");
    await outro.m.ordem("t3", "2026-12-14 09:05", "Pode encaixar hoje às 10h");
    expect(outro.m.mundo.agendamentos.some((g) => g.status === "confirmado")).toBe(false);
  });

  test("C17: booking the held slot on the team's yes confirms that same row", async () => {
    const { m } = abrir(
      [
        chamar("pediu consulta às 10h", { servico: "Consulta", inicio: "2026-12-14T10:00:00-03:00" }),
        { messages: ["Vou verificar esse horário."], action: "pausar" },
        { nome: "marcar", args: { opcao: null, servico: "V1", inicio: "2026-12-14T10:00:00-03:00" } },
      ],
      { agenda: AGENDA() },
    );
    m.cliente("consegue me encaixar às dez?");
    await m.turno("t1", "2026-12-14 09:00");
    const id = m.mundo.agendamentos[0]?.id;
    expect(m.mundo.agendamentos[0]?.status).toBe("segurado");
    const t = await m.ordem("t2", "2026-12-14 09:05", "pode encaixar, é paciente antiga nossa");
    expect(m.mundo.agendamentos.map((g) => [g.id, g.status])).toEqual([[id, "confirmado"]]);
    expect(t.mensagens).toEqual(["Horário agendado: segunda, dia 14, às 10h"]);
  });

  test("C17: calling the team again about the slot they just answered is refused, and the answer is recorded", async () => {
    const pedir = chamar("pediu consulta às 10h", { servico: "Consulta", inicio: "2026-12-14T10:00:00-03:00" });
    const { m } = abrir(
      [
        pedir,
        { messages: ["Vou verificar esse horário."], action: "pausar" },
        { ...pedir, args: { ...pedir.args, resumo: "quer às 10h, só pode nesse horário" } },
        { nome: "responder_horario_segurado", args: { decisao: "pode" } },
        { messages: ["Deu certo!"] },
      ],
      { agenda: AGENDA() },
    );
    m.cliente("consegue me encaixar às dez?");
    await m.turno("t1", "2026-12-14 09:00");
    await m.ordem("t2", "2026-12-14 09:05", "pode encaixar, é paciente antiga nossa");
    expect(m.mundo.agendamentos.map((g) => g.status)).toEqual(["confirmado"]);
    expect(m.mundo.pedidos).toHaveLength(1);
  });

  test("C17: a reply about the held slot with nothing recorded gets the retry, and then books", async () => {
    const { m, pedidos } = abrir(
      [
        chamar("pediu consulta às 10h", { servico: "Consulta", inicio: "2026-12-14T10:00:00-03:00" }),
        { messages: ["Vou verificar esse horário."], action: "pausar" },
        { messages: ["Dá pra encaixar hoje às 10h, sim."] },
        { nome: "responder_horario_segurado", args: { decisao: "pode" } },
        { messages: ["Deu certo!"] },
      ],
      { agenda: AGENDA() },
    );
    m.cliente("consegue me encaixar às dez?");
    await m.turno("t1", "2026-12-14 09:00");
    await m.ordem("t2", "2026-12-14 09:05", "pode encaixar, é paciente antiga nossa");
    expect(String(pedidos[3].extras?.at(-1)?.content)).toContain("responder_horario_segurado");
    expect(m.mundo.agendamentos.map((g) => g.status)).toEqual(["confirmado"]);
  });

  test("C09: the appointment the person named is marked by code, and their yes cancels only it", async () => {
    const { m, pedidos } = abrir(
      [{ messages: ["É a de amanhã, sexta, 18/12, às 9h?"] }, { messages: ["Cancelado. Quer remarcar para que dia?"] }],
      { agenda: AGENDA(), agendamentos: ["2026-12-18 09:00", "2026-12-22 10:00"].map((s) => ({ servicoId: 1, servicoNome: "Consulta", inicio: sp(s), fim: sp(s) + 3600_000, status: "confirmado" as const })) },
    );
    m.cliente("preciso cancelar a de sexta");
    await m.turno("t1", "2026-12-17 09:00");
    expect(String(pedidos[0].extras?.at(-1)?.content)).toContain("não cite outro agendamento");
    expect(m.mundo.agendamentos.map((g) => g.status)).toEqual(["confirmado", "confirmado"]);
    m.cliente("isso");
    await m.turno("t2", "2026-12-17 09:02");
    expect(m.mundo.agendamentos.map((g) => g.status)).toEqual(["cancelado", "confirmado"]);
  });

  test("C09: naming it again with the mark there never cancels by code", async () => {
    const { m } = abrir([{ messages: ["É a de amanhã, sexta, 18/12, às 9h?"] }], {
      agenda: AGENDA(),
      agendamentos: [{ servicoId: 1, servicoNome: "Consulta", inicio: sp("2026-12-18 09:00"), fim: sp("2026-12-18 10:00"), status: "confirmado" }],
    });
    m.cliente("preciso cancelar a de sexta");
    await m.turno("t1", "2026-12-17 09:00");
    m.cliente("posso cancelar na sexta?");
    await m.turno("t2", "2026-12-17 09:02");
    expect(m.mundo.agendamentos[0].status).toBe("confirmado");
  });

  test("C13: asked about the hours after closing, the reply always says when it opens, once", async () => {
    const { m } = abrir([{ messages: ["Hoje já encerramos. Amanhã a gente segue com você."] }, { messages: ["Hoje já fechou, abrimos amanhã, quarta, às 8h."] }]);
    m.cliente("vcs tao atendendo hj ate que horas?");
    expect((await m.turno("t1", "2026-12-15 22:35")).mensagens).toEqual(["Hoje já encerramos. Amanhã a gente segue com você.", "A equipe volta amanhã, quarta, 16/12, às 8h."]);
    m.cliente("fecha que horas?");
    m.cliente("até que horas mesmo?");
    expect((await m.turno("t2", "2026-12-15 22:36")).mensagens).toEqual(["Hoje já fechou, abrimos amanhã, quarta, às 8h."]);
  });

  test("C25: how to test gets the trial link and opens no request", async () => {
    const { m } = abrir([chamar("como testar"), { messages: ["Vou verificar como testar."], action: "pausar" }], {
      filtrarPersona: (p) => `${p}\n7 dias grátis. Link: https://exemplo.com.br/teste`,
    });
    m.cliente("oi, como faço pra testar?");
    const t = await m.turno("t1", "2026-12-16 11:30");
    expect(t.mensagens.join(" ")).toContain("https://exemplo.com.br/teste");
    expect(t.action).toBe("none");
    expect(m.mundo.pedidos).toHaveLength(0);
  });

  test("C25: a request opened by the closing is the customer's when they asked for a person", async () => {
    const { m } = abrir([{ messages: ["Vou chamar alguém do time."], action: "pausar", summary: "quer falar com uma pessoa" }]);
    m.cliente("queria falar com uma pessoa");
    await m.turno("t1", "2026-12-16 11:00");
    expect(m.mundo.pedidos.map((p) => p.origem)).toEqual(["cliente"]);
  });

  test("C25: what the team already answered opens no second request", async () => {
    const { m, pedidos } = abrir([
      chamar("integração com o sistema"),
      { messages: ["Vou ver com a equipe."], action: "pausar" },
      chamar("o que ficou combinado da integração"),
      { messages: ["A gente avalia caso a caso, e falta a versão da API com você."] },
    ]);
    m.cliente("vocês integram com meu sistema?");
    await m.turno("t1", "2026-12-16 11:00");
    m.pessoa("A gente avalia caso a caso. Você tem a versão da API?");
    m.resolver("2026-12-16 11:05");
    m.cliente("e sobre a integração, o que ficou combinado?");
    const t = await m.turno("t2", "2026-12-16 11:30");
    expect(m.mundo.pedidos).toHaveLength(1);
    expect(String(pedidos[2].extras?.at(-1)?.content)).toContain("já respondeu esse assunto");
    expect(t.mensagens).toEqual(["A gente avalia caso a caso, e falta a versão da API com você."]);
  });

  test("gate 1: a greeting reply that invents an earlier answer gets the retry", async () => {
    const { m, pedidos } = abrir(
      [{ messages: ["Vocês tinham me respondido que estão off-line, quem cuida disso?"] }, { messages: ["Bom dia! Quem cuida desse assunto aí?"] }],
      { blocoDoRobo: blocoDoRobo(false), origemDaCampanha: "### ORIGEM DESTE CONTATO\nMensagem sobre um serviço." },
    );
    m.cliente("Bom dia");
    const t = await m.turno("t1", "2026-12-14 10:00");
    expect(String(pedidos[0].extras?.at(-1)?.content)).toContain("só cumprimentou");
    expect(pedidos).toHaveLength(2);
    expect(t.mensagens).toEqual(["Bom dia! Quem cuida desse assunto aí?"]);
  });
});

// Campaign turns: the company wrote first. Invented company, contacts and texts.
const CAMPANHA = { blocoDoRobo: blocoDoRobo(false), origemDaCampanha: "### ORIGEM DESTE CONTATO\nMensagem sobre o atendimento de vocês no WhatsApp." };
const ESCLARECE = "Aqui é da empresa. Não é para marcar consulta, é sobre o atendimento de vocês no WhatsApp. É você que cuida disso?";

// Engine duel of 2026-12-23: what the model asks for is checked, whatever words the person used.
describe("the model may not guess, and a yes that is missing is asked to the person", () => {
  const QUINTA = sp("2026-12-17 15:00");
  const MARCADO = [{ servicoId: 1, servicoNome: "Consulta", inicio: QUINTA, fim: QUINTA + 3_600_000, status: "confirmado" as const, lembreteEnviadoEm: null }];

  test("several times offered and a yes in unknown words: nothing is booked", async () => {
    const { m } = abrir([ver(null), { messages: ["Tenho 8h, 9h ou 10h de sexta, 18/12. Qual prefere?"] }, { nome: "marcar", args: { opcao: 1, servico: null, inicio: null } }, { messages: ["Qual deles, 8h, 9h ou 10h?"] }], { agenda: AGENDA() });
    m.cliente("tem sexta de manhã?");
    await m.turno("t1", "2026-12-14 10:00");
    m.cliente("demorou, manda ver");
    const t = await m.turno("t2", "2026-12-14 10:02");
    expect(m.mundo.agendamentos).toHaveLength(0);
    expect(t.mensagens).toEqual(["Qual deles, 8h, 9h ou 10h?"]);
  });

  test("the model moves to another day at the same hour: asked once, done on the yes, the team is not called", async () => {
    const sexta = "2026-12-18T15:00:00-03:00";
    const { m } = abrir([
      { nome: "remarcar", args: { agendamento: "A1", opcao: null, inicio: sexta } },
      chamar("Pessoa quer remarcar a consulta para sexta"),
      { messages: ["Vou ver com o time e te falo."], action: "pausar", summary: "remarcar a consulta" },
      { messages: ["Posso trocar de quinta, 17/12, às 15h para sexta, 18/12, às 15h?"] },
      { nome: "remarcar", args: { agendamento: "A1", opcao: null, inicio: sexta } },
      { messages: ["Pronto, ficou para sexta, 18/12, às 15h."] },
    ], { agenda: AGENDA(), agendamentos: MARCADO });
    m.cliente("minha consulta, vê aí se rola ela sextou igualzinho");
    expect((await m.turno("t1", "2026-12-14 10:00")).mensagens).toEqual(["Posso trocar de quinta, 17/12, às 15h para sexta, 18/12, às 15h?"]);
    m.cliente("manda bala");
    await m.turno("t2", "2026-12-14 10:02");
    expect(m.mundo.agendamentos.filter((g) => g.status === "confirmado").map((g) => g.inicio)).toEqual([sp("2026-12-18 15:00")]);
    expect(m.mundo.acoes.some((x) => x.tipo === "pedido_novo")).toBe(false);
  });

  test("our own question that names the appointment is enough for the cancel the model asks for", async () => {
    const { m } = abrir([{ nome: "cancelar", args: { agendamento: "A1" } }, { messages: ["Pronto, cancelado."] }], { agenda: AGENDA(), agendamentos: MARCADO });
    m.ia("Você quer cancelar a consulta de quinta, 17/12, às 15h?");
    m.cliente("bora, some com ela");
    await m.turno("t1", "2026-12-14 10:00");
    expect(m.mundo.agendamentos.filter((g) => g.status === "confirmado")).toHaveLength(0);
  });

  test("the same question answered with a no cancels nothing, even when the model tries", async () => {
    for (const t of ["não, melhor não", "ah deixa como está"]) {
      const { m } = abrir([{ nome: "cancelar", args: { agendamento: "A1" } }, { messages: ["Certo, fica como está. Posso ajudar em algo mais?"] }], { agenda: AGENDA(), agendamentos: MARCADO });
      m.ia("Você quer cancelar a consulta de quinta, 17/12, às 15h?");
      m.cliente(t);
      await m.turno("t1", "2026-12-14 10:00");
      expect(m.mundo.agendamentos.filter((g) => g.status === "confirmado"), t).toHaveLength(1);
    }
  });

  test("the last call of the loop is made without tools, so the person gets an answer", async () => {
    const horas = ["08:00", "09:00", "10:00", "11:00", "12:00", null];
    const { m, pedidos } = abrir([...horas.slice(0, 5).map(ver), { messages: ["Qual horário você prefere?"] }], { agenda: AGENDA() });
    m.cliente("me ajuda com um horário aí");
    const t = await m.turno("t1", "2026-12-14 10:00");
    expect(pedidos.map((p) => p.ferramentas?.escolha)).toEqual([undefined, undefined, undefined, undefined, undefined, "none"]);
    expect(t.mensagens).toEqual(["Qual horário você prefere?"]);
  });

  test("a time nobody named is not held when the team is called", async () => {
    const { m } = abrir([chamar("Perdeu a consulta de hoje", { servico: "V1", inicio: "2026-12-14T11:00:00-03:00" }), { messages: ["Vou ver com o time."], action: "pausar" }], { agenda: AGENDA() });
    m.cliente("perdi a consulta de hoje cedo, consigo ir outro dia?");
    await m.turno("t1", "2026-12-14 10:00");
    expect(m.mundo.acoes.some((x) => x.tipo === "segurar")).toBe(false);
    expect(m.mundo.acoes.some((x) => x.tipo === "pedido_novo")).toBe(true);
  });

  test("a complaint about how they were attended reaches the team", async () => {
    const { m } = abrir([{ messages: ["Sinto muito. Como posso ajudar?"] }, chamar("Reclama que ninguém responde"), { messages: ["Sinto muito por isso, vou passar para o time."], action: "pausar" }]);
    m.cliente("ninguém me responde aí, um absurdo");
    await m.turno("t1", "2026-12-14 10:00");
    expect(m.mundo.acoes.some((x) => x.tipo === "pedido_novo")).toBe(true);
  });
});

describe("gate 1 locks in a campaign turn", () => {
  test("taken for a customer: told before the first call, the team tool is refused, the booking reply redone", async () => {
    const { m, pedidos } = abrir([chamar("qual médico"), { messages: ["Vou ver isso com o time. Qual especialidade?"], action: "pausar" }, { messages: [ESCLARECE] }], CAMPANHA);
    m.cliente("Agendar consulta com qual médico?");
    const t = await m.turno("t1", "2026-12-14 10:00");
    expect(String(pedidos[0].extras?.at(-1)?.content)).toContain("não é para marcar consulta");
    expect(t.mensagens).toEqual([ESCLARECE]);
    expect(t.action).toBe("none");
    expect(m.mundo.pedidos).toHaveLength(0);
  });

  test("not understood after that confusion: the booking clarification again", async () => {
    const { m, pedidos } = abrir([{ messages: [ESCLARECE] }], CAMPANHA);
    m.cliente("Agendar consulta com qual médico?");
    await m.turno("t1", "2026-12-14 10:00");
    m.cliente("não estou entendendo a mensagem");
    await m.turno("t2", "2026-12-14 10:05");
    expect(String(pedidos.at(-1)?.extras?.at(-1)?.content)).toContain("não é para marcar consulta");
  });

  test("a clinic whose own patient books is never touched: no campaign, or a campaign that offers the appointment", async () => {
    for (const mais of [{}, { ...CAMPANHA, origemDaCampanha: "### ORIGEM DESTE CONTATO\nFaz tempo da sua consulta. Vamos marcar?" }]) {
      const { m, pedidos } = abrir([{ messages: ["Claro! Qual dia você prefere?"] }], mais);
      m.cliente("Você precisa marcar consulta com qual médico?");
      const t = await m.turno("t1", "2026-12-14 10:00");
      expect(pedidos).toHaveLength(1);
      expect(pedidos[0].extras ?? []).toEqual([]);
      expect(t.mensagens).toEqual(["Claro! Qual dia você prefere?"]);
    }
  });

  test("referral: asks name and time, then asks them to tell that person, with no help request", async () => {
    const pedir = "Perfeito, pode me passar o nome dela e o melhor horário?";
    const avisar = "Obrigado! Pode avisar a Marina que vou entrar em contato?";
    const { m } = abrir(
      [chamar("gerente"), { messages: ["Vou verificar o contato."], action: "pausar" }, { messages: [pedir] }, chamar("gerente"), { messages: ["Vou chamar a Marina."], action: "pausar" }, { messages: [avisar] }],
      CAMPANHA,
    );
    m.cliente("segue o contato da nossa supervisora");
    expect((await m.turno("t1", "2026-12-14 16:00")).mensagens).toEqual([pedir]);
    m.cliente("Marina, horário comercial");
    expect((await m.turno("t2", "2026-12-14 16:02")).mensagens).toEqual([avisar]);
    expect(m.mundo.pedidos).toHaveLength(0);
  });

  test("asking for a person without the subject gets the retry", async () => {
    const certo = "Consegue me passar para alguém? É sobre o atendimento de vocês.";
    const { m, pedidos } = abrir([{ messages: ["Consegue me passar para alguém?"] }, { messages: [certo] }], CAMPANHA);
    m.cliente("Recebemos sua mensagem, em breve retornaremos.");
    expect((await m.turno("t1", "2026-12-14 10:00")).mensagens).toEqual([certo]);
    expect(pedidos).toHaveLength(2);
  });

  test("asking them for a person never carries our team's return sentence, by the tool or by the closing", async () => {
    const pede = "Consegue me passar para alguém? É sobre o atendimento de vocês.";
    for (const passos of [[chamar("robô"), { messages: [pede], action: "pausar" }], [{ messages: [pede], action: "pausar" }]]) {
      const { m } = abrir(passos, CAMPANHA);
      m.cliente("Recebemos sua mensagem, em breve retornaremos.");
      expect((await m.turno("t1", "2026-12-12 20:05")).mensagens).toEqual([pede]);
    }
  });

  test("a robot the system already identified opens no request", async () => {
    const pede = "Consegue me passar para alguém? É sobre o atendimento de vocês.";
    const { m } = abrir([chamar("robô"), { messages: [pede], action: "pausar" }], { ...CAMPANHA, blocoDoRobo: blocoDoRobo(true) });
    m.cliente("Recebemos sua mensagem, em breve retornaremos.");
    await m.turno("t1", "2026-12-12 20:05");
    expect(m.mundo.pedidos).toHaveLength(0);
  });
});

test("C05: the model tries to book from another business's reminder and nothing is booked", async () => {
  const { m } = abrir(
    [
      { nome: "marcar", args: { opcao: null, servico: "Consulta", inicio: "2026-12-18T09:00:00-03:00" } },
      { messages: ["Acho que esse lembrete veio para o número errado."] },
    ],
    { agenda: AGENDA() },
  );
  m.cliente("Oi Lia, este é um lembrete para o seu atendimento de amanhã, 18 de dezembro, às 09:00.\n*Aguardo a confirmação do horário.*");
  const t = await m.turno("t1", "2026-12-17 19:42");
  expect(m.mundo.agendamentos).toHaveLength(0);
  expect(t.mensagens).toEqual(["Acho que esse lembrete veio para o número errado."]);
});

test("price asked with no product named: the question that tells the two apart goes out once, with no request", async () => {
  const qual = "É sobre a consulta avulsa ou o acompanhamento mensal?";
  const { m, pedidos } = abrir([{ messages: [qual] }]);
  m.cliente("bom dia, qual o valor?");
  const t = await m.turno("t1", "2026-12-14 10:00");
  expect(t.mensagens).toEqual([qual]);
  expect(pedidos).toHaveLength(1);
  expect(m.mundo.pedidos).toHaveLength(0);
  // Asked again, the same question is a dodge: the team hears of it.
  m.cliente("mas qual o valor?");
  await m.turno("t2", "2026-12-14 10:05");
  expect(m.mundo.pedidos).toHaveLength(1);
});
