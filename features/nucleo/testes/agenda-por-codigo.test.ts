// What the code decides about an appointment that exists, and about a day left open (attendance test of
// 2026-12-22). The phrases here are other ways of saying the rows of the sheet, never the rows themselves.
import { describe, expect, test, vi } from "vitest";
import { AGENDA_PADRAO, type AgendamentoDaPessoa, type Intervalo } from "@/lib/agenda";
import type { BusinessHours } from "@/lib/agent-prompt";
import type { ContextoDoModelo } from "@/lib/turno-do-nucleo";
import { jaPerguntouSeTroca } from "../regras/travas";
import { prepararReserva } from "../server/reserva-por-codigo";

vi.mock("server-only", () => ({}));

const em = (s: string) => Date.parse(`${s}:00-03:00`);
const iso = (s: string) => new Date(em(s)).toISOString();
const HORAS = Object.fromEntries(
  ["seg", "ter", "qua", "qui", "sex", "sab", "dom"].map((d) => [d, { open: d !== "sab" && d !== "dom", from: "08:00", to: "18:00" }]),
) as BusinessHours;
/** Monday. */
const AGORA = em("2027-03-01T10:00");
const HORA = 3_600_000;
const g = (n: number, inicio: string, mais: Partial<AgendamentoDaPessoa> = {}): AgendamentoDaPessoa => ({
  codigo: `A${n}`, id: 100 + n, servicoId: 1, servicoNome: "Consulta", inicio: em(inicio), fim: em(inicio) + HORA, lembreteEnviadoEm: null, confirmadoEm: null, ...mais,
});
/** Thursday, March 4, 15h. */
const QUI = g(1, "2027-03-04T15:00");
const TER = g(2, "2027-03-09T09:00");

type Extra = { daPessoa?: AgendamentoDaPessoa[]; ocupados?: Intervalo[]; ultima?: string; historia?: { role: string; content: string }[]; marcas?: { servico: string; inicio: string; expiraEm: string }[]; pedidos?: ContextoDoModelo["pedidos"] };
function pedir(texto: string | string[], x: Extra = {}) {
  const contexto: ContextoDoModelo = {
    agenda: {
      config: { ...AGENDA_PADRAO, ativa: true, antecedenciaMin: 120, intervaloMin: 0, inicio: "hora", horario: HORAS },
      servicos: [{ id: 1, nome: "Consulta", duracaoMin: 60 }], daPessoa: x.daPessoa ?? [], hours: HORAS, atendimento: HORAS,
    },
    pedidos: x.pedidos ?? [], midias: [], agoraMs: AGORA, agenteId: null,
  };
  const historia = x.historia ?? (x.ultima ? [{ role: "assistant", content: x.ultima }] : []);
  const todas = async () => x.marcas ?? [];
  return prepararReserva({
    mensagens: [texto].flat().map((t) => ({ texto: t, em: AGORA })), agora: AGORA, contexto, temMensagem: true, ordem: null,
    ocupados: async () => [...(x.ocupados ?? []), ...(x.daPessoa ?? []).map((a) => ({ inicio: a.inicio, fim: a.fim }))],
    oferta: todas, todas, historia, ultimaFala: historia.findLast((t) => t.role === "assistant")?.content ?? null,
  });
}
const opcao = (inicio: string) => ({ servico: "Consulta", inicio: iso(inicio), expiraEm: iso("2027-03-02T10:00") });
const marca = (tipo: string, a: AgendamentoDaPessoa, inicio = a.inicio) => ({ servico: `${tipo}:${a.id}`, inicio: new Date(inicio).toISOString(), expiraEm: iso("2027-03-02T10:00") });

describe("a day with no hour never books (rehearsal of 2026-12-23)", () => {
  test("nobody named an hour: the model cannot pick one", async () => {
    expect((await pedir("pode ser quinta"))?.naoMarcar).toContain("não disse a hora");
    expect(await pedir("queria um sistema pra oficina, hoje é tudo no caderno")).toBeNull();
  });
  test("an hour said before, or in our last line, still lets the day settle it", async () => {
    expect((await pedir("pode ser quinta", { historia: [{ role: "user", content: "queria às 15h" }, { role: "assistant", content: "Que dia?" }] }))?.naoMarcar).toBeUndefined();
    expect((await pedir("quinta", { ultima: "Às 15h tenho quinta ou sexta. Qual dia?" }))?.naoMarcar).toBeUndefined();
  });
});

describe("move asked with no move word (production conversation, 2026-12-23)", () => {
  const pedido = "ih, quinta tenho que levar o carro na revisão. pode ser sexta no mesmo horário?";
  test("her day is out and another day at the same hour is asked: asks once, and the yes moves", async () => {
    const r = await pedir(pedido, { daPessoa: [QUI] });
    expect(r?.chamada).toEqual({ nome: "remarcar", args: { agendamento: "A1", opcao: null, inicio: iso("2027-03-05T15:00") } });
    expect(r?.confirmado).toBeUndefined();
    const historia = [{ role: "user", content: pedido }, { role: "assistant", content: "Posso passar de quinta, 04/03, às 15h, para sexta, 05/03, às 15h?" }];
    const sim = await pedir("isso, pode trocar", { daPessoa: [QUI], historia, marcas: [marca("remarcar", QUI, em("2027-03-05T15:00"))] });
    expect(sim).toMatchObject({ chamada: { nome: "remarcar", args: { inicio: iso("2027-03-05T15:00") } }, confirmado: { trocar: 101 } });
  });
  test.each(["pode ser sexta no mesmo horário pra minha irmã?", "quero sexta no mesmo horário da de quinta também"])("not a move: %s", async (t) => {
    expect((await pedir(t, { daPessoa: [QUI] }))?.chamada?.nome).not.toBe("remarcar");
  });
  test("once moved, the old ask is over: asking when it is reads the agenda, and a later yes moves nothing", async () => {
    const SEX = g(1, "2027-03-05T15:00");
    const historia = [
      { role: "user", content: pedido },
      { role: "assistant", content: "Posso passar de quinta, 04/03, às 15h, para sexta, 05/03, às 15h?" },
      { role: "user", content: "isso" },
      { role: "assistant", content: "Pronto, a consulta ficou para sexta, 05/03, às 15h." },
    ];
    const r = await pedir("que dia ficou mesmo?", { daPessoa: [SEX], historia });
    expect(r?.chamada).toBeUndefined();
    expect(r?.sistema).toContain("sexta");
    expect(r?.naoMarcar).toBeTruthy();
    expect((await pedir("pode ser no mesmo horário", { daPessoa: [SEX], historia }))?.chamada?.nome).not.toBe("remarcar");
    expect(await pedir("que dia ficou mesmo?", { historia: [{ role: "assistant", content: "Tenho sexta às 9h ou 10h." }] })).toBeNull();
  });
  test("our question may say it without a move word", () => {
    const fala = "Você quis dizer sexta, 05/03, às 15h, no lugar da consulta de quinta?";
    expect(jaPerguntouSeTroca(fala, QUI.inicio, em("2027-03-05T15:00"), ["isso, pode trocar"])).toBe(true);
    expect(jaPerguntouSeTroca(fala, QUI.inicio, em("2027-03-05T15:00"), ["não, deixa"])).toBe(false);
  });
});

describe("cancel", () => {
  test.each(["cancela minha consulta por favor", "oi, quero desmarcar", "tem como cancelar a de quinta?", "preciso desmarcar a consulta do dia 4"])("one appointment, asked: %s", async (t) => {
    const r = await pedir(t, { daPessoa: [QUI] });
    expect(r?.chamada).toEqual({ nome: "cancelar", args: { agendamento: "A1" } });
    expect(r?.confirmado).toBeUndefined();
  });
  test("two appointments: only the one named; none named goes to the model", async () => {
    expect((await pedir("quero cancelar a de terça", { daPessoa: [QUI, TER] }))?.chamada?.args).toEqual({ agendamento: "A2" });
    expect((await pedir("cancela a consulta", { daPessoa: [QUI, TER] }))?.chamada).toBeUndefined();
  });
  test.each(["não quero cancelar não", "talvez eu cancele, te aviso", "desmarcaram a consulta da minha irmã", "se eu cancelar pago multa?", "não vou cancelar"])("never cancels: %s", async (t) => {
    expect((await pedir(t, { daPessoa: [QUI] }))?.chamada).toBeUndefined();
  });
  test("how it is done is a question, not a cancel", async () => {
    const r = await pedir("caso eu precise desmarcar, como faço?", { daPessoa: [QUI] });
    expect(r?.chamada).toBeUndefined();
    expect(r?.sistema).toContain("não cancele nada");
  });
  const pergunta = [{ role: "user", content: "quero cancelar minha consulta" }, { role: "assistant", content: "É a consulta de quinta, 04/03, às 15h?" }];
  test.each(["sim", "isso", "essa mesma", "sim, a de quinta às 15h", "isso, pode desmarcar por favor", "é sim, dia 4"])("the yes cancels at once: %s", async (t) => {
    for (const marcas of [[], [marca("cancelar", QUI)]]) {
      const r = await pedir(t, { daPessoa: [QUI], historia: pergunta, marcas });
      expect(r?.chamada).toEqual({ nome: "cancelar", args: { agendamento: "A1" } });
      expect(r?.confirmado).toEqual({ cancelar: 101 });
    }
  });
  test.each(["não, a de terça", "sim, mas quanto custa outra?", "sim, a de sexta", "isso, às 16h", "deixa pra lá"])("not that yes: %s", async (t) => {
    expect((await pedir(t, { daPessoa: [QUI], historia: pergunta, marcas: [marca("cancelar", QUI)] }))?.confirmado).toBeUndefined();
  });
  test("yes to a reminder never cancels", async () => {
    const r = await pedir("sim", { daPessoa: [QUI], ultima: "Seu horário de quinta, 04/03, às 15h está reservado. Posso confirmar sua presença? Responda SIM." });
    expect(r?.chamada?.nome).not.toBe("cancelar");
  });
});

describe("move", () => {
  test("day and hour named at once: asks before moving", async () => {
    const r = await pedir("dá pra mudar minha consulta de quinta pra sexta às 9h?", { daPessoa: [QUI] });
    expect(r?.chamada).toEqual({ nome: "remarcar", args: { agendamento: "A1", opcao: null, inicio: iso("2027-03-05T09:00") } });
    expect(r?.confirmado).toBeUndefined();
  });
  test("only the hour changes: same day", async () => {
    expect((await pedir("quero trocar o horário da consulta das 15h pras 16h", { daPessoa: [QUI] }))?.chamada?.args).toMatchObject({ inicio: iso("2027-03-04T16:00") });
  });
  test("the appointment's day is out and another is asked", async () => {
    const r = await pedir("tive um imprevisto na quinta, consigo ir na sexta?", { daPessoa: [QUI] });
    expect(r?.chamada).toBeUndefined();
    expect(r?.sistema).toContain("sexta");
    expect(r?.sistema).toContain("não cancele");
  });
  test("asked before, the hour named now moves it", async () => {
    const historia = [{ role: "user", content: "queria reagendar minha consulta pra sexta" }, { role: "assistant", content: "Na sexta, 05/03, tenho 9h, 10h ou 11h. Qual fica melhor?" }];
    const marcas = [opcao("2027-03-05T09:00"), opcao("2027-03-05T10:00"), opcao("2027-03-05T11:00")];
    for (const t of ["às 10h", "pode ser a segunda opção", "10h tá ótimo", "sexta às 10h"]) {
      const r = await pedir(t, { daPessoa: [QUI], historia, marcas });
      expect(r?.chamada?.args, t).toEqual({ agendamento: "A1", opcao: null, inicio: iso("2027-03-05T10:00") });
      expect(r?.confirmado).toEqual({ trocar: 101 });
    }
  });
  test("the yes to the move we asked about", async () => {
    const historia = [{ role: "user", content: "passa minha consulta pra sexta 9h" }, { role: "assistant", content: "Posso trocar de quinta, 04/03, às 15h para sexta, 05/03, às 9h?" }];
    const r = await pedir("sim, pode trocar", { daPessoa: [QUI], historia, marcas: [marca("remarcar", QUI, em("2027-03-05T09:00"))] });
    expect(r).toMatchObject({ chamada: { nome: "remarcar", args: { inicio: iso("2027-03-05T09:00") } }, confirmado: { trocar: 101 } });
  });
  test("the new time is taken: says so, offers others, nothing is moved", async () => {
    const r = await pedir("muda minha consulta pra sexta às 9h", { daPessoa: [QUI], ocupados: [{ inicio: em("2027-03-05T09:00"), fim: em("2027-03-05T10:00") }] });
    expect(r?.chamada).toMatchObject({ nome: "ver_horarios", args: { dia: "2027-03-05", hora: "09:00" } });
    expect(r?.naoMarcar).toBeTruthy();
  });
  test.each(["vou passar aí umas 9:30", "acho que quinta não vou conseguir, te aviso", "quero marcar mais uma pra sexta às 9h", "não precisa trocar não"])("not a move: %s", async (t) => {
    expect((await pedir(t, { daPessoa: [QUI] }))?.chamada?.nome).not.toBe("remarcar");
  });
});

// Engine duel of 2026-12-23: the same requests in words the code did not know.
describe("cancel without the word cancel", () => {
  test.each(["tira meu nome da quinta, por gentileza", "pode retirar minha consulta", "desisti da consulta", "quinta não rola, pode tirar", "pode dar meu horário pra outra pessoa"])("asks which one first: %s", async (t) => {
    const r = await pedir(t, { daPessoa: [QUI] });
    expect(r?.chamada).toEqual({ nome: "cancelar", args: { agendamento: "A1" } });
    expect(r?.confirmado).toBeUndefined();
  });
  test.each(["pode me tirar uma dúvida?", "posso tirar foto aí na consulta?", "preciso tirar um exame antes?", "não tira meu nome não", "tirando o preço, tudo certo pra quinta"])("not a cancel: %s", async (t) => {
    expect((await pedir(t, { daPessoa: [QUI] }))?.chamada?.nome).not.toBe("cancelar");
  });
  const OU = "Você quer cancelar a de quinta, 04/03, às 15h, ou prefere trocar para outro dia?";
  const historia = [{ role: "user", content: "quinta não vou poder ir" }, { role: "assistant", content: OU }];
  test("cancel or move, answered with the action: cancels", async () => {
    for (const t of ["essa mesma, pode tirar", "pode cancelar sim", "cancela"]) {
      expect((await pedir(t, { daPessoa: [QUI], historia, marcas: [marca("cancelar", QUI)] }))?.confirmado, t).toEqual({ cancelar: 101 });
    }
  });
  test("cancel or move, answered with a plain yes: neither", async () => {
    for (const t of ["sim", "isso", "pode ser"]) expect((await pedir(t, { daPessoa: [QUI], historia, marcas: [marca("cancelar", QUI)] }))?.confirmado, t).toBeUndefined();
  });
});

describe("second reading of the duel phrases", () => {
  test("the weekday and the date apart, with the hour between them", async () => {
    for (const t of ["dia 5 às 10h, que é quinta né", "quinta às 10h, dia 5"]) {
      const r = await pedir(t);
      expect(r?.chamada, t).toBeUndefined();
      expect(r?.naoMarcar, t).toContain("dia da semana e a data");
    }
    expect((await pedir("dia 4 às 10h, que é quinta né"))?.chamada?.args).toMatchObject({ inicio: iso("2027-03-04T10:00") });
  });
  test("a count is not a weekday", async () => {
    for (const t of ["já é a quarta mensagem que mando", "pela segunda vez pergunto", "é a quinta tentativa"]) expect(await pedir(t), t).toBeNull();
  });
  test("one more, naming the one she keeps", async () => {
    const r = await pedir("marca mais uma sessão na sexta às 11h, sem mexer na de quinta", { daPessoa: [QUI] });
    expect(r?.chamada).toMatchObject({ nome: "marcar", args: { inicio: iso("2027-03-05T11:00") } });
  });
  test("a short yes with an unknown verb cancels only what our question named", async () => {
    const historia = [{ role: "user", content: "quinta complicou, melhor largar esse horário" }, { role: "assistant", content: "Você quer cancelar a consulta de quinta, 04/03, às 15h?" }];
    for (const t of ["isso, essa de quinta, pode soltar", "sim, libera ela"]) expect((await pedir(t, { daPessoa: [QUI], historia }))?.confirmado, t).toEqual({ cancelar: 101 });
    for (const t of ["sim, vou conseguir ir", "isso, a de terça", "sim, mas antes me diz o preço", "isso, deixa como está", "essa eu mantenho"]) expect((await pedir(t, { daPessoa: [QUI], historia }))?.confirmado, t).toBeUndefined();
  });
  test("the hour in words, with a comment after it", async () => {
    const r = await pedir("dez da manhã tá ótimo", { ultima: "Na quinta, 04/03, tenho 9h, 10h ou 11h. Qual fica melhor?", marcas: ["09:00", "10:00", "11:00"].map((h) => opcao(`2027-03-04T${h}`)) });
    expect(r?.chamada?.args).toMatchObject({ inicio: iso("2027-03-04T10:00") });
  });
});

describe("the same hour", () => {
  test.each(["joga minha consulta de quinta pra sexta no mesmo horário?", "passa a de quinta pra sexta na mesma hora", "quinta não consigo, dá sexta no mesmo horário?"])("a move takes the hour she has, and asks first: %s", async (t) => {
    const r = await pedir(t, { daPessoa: [QUI] });
    expect(r?.chamada).toEqual({ nome: "remarcar", args: { agendamento: "A1", opcao: null, inicio: iso("2027-03-05T15:00") } });
    expect(r?.confirmado).toBeUndefined();
  });
  test("a new booking takes the hour said before: in the batch, in the same message, in the conversation", async () => {
    const quinta = { nome: "marcar", args: { opcao: null, servico: "Consulta", inicio: iso("2027-03-04T10:00") } };
    expect((await pedir(["quarta às 10h", "ih, quarta não posso", "quinta no mesmo horário então"]))?.chamada).toEqual(quinta);
    expect((await pedir("quarta às 10h não posso, quinta no mesmo horário"))?.chamada).toEqual(quinta);
    const historia = [{ role: "user", content: "tem quarta às 10h?" }, { role: "assistant", content: "Quarta não tem horário livre." }];
    expect((await pedir("e quinta no mesmo horário?", { historia }))?.chamada).toEqual(quinta);
  });
  test("two hours in play, or somebody else's hour: never guessed", async () => {
    const historia = [{ role: "user", content: "tem quarta às 10h?" }, { role: "assistant", content: "Quarta às 10h não, mas tenho às 11h." }];
    expect((await pedir("e quinta no mesmo horário?", { historia }))?.chamada?.nome).not.toBe("marcar");
    expect((await pedir("quinta no mesmo horário"))?.chamada?.nome).not.toBe("marcar");
    expect((await pedir("quinta no mesmo horário que a minha irmã", { historia: historia.slice(0, 1) }))?.chamada?.nome).not.toBe("marcar");
  });
  test("moving something else is not a move of the appointment", async () => {
    for (const t of ["vou colocar o pagamento na sexta", "bota fé, até quinta"]) expect((await pedir(t, { daPessoa: [QUI] }))?.chamada?.nome, t).not.toBe("remarcar");
  });
});

describe("the person says she will not come", () => {
  test.each(["na quinta não vou poder ir", "acho que não consigo ir na minha consulta", "não vou conseguir ir dia quatro às quinze horas", "n vou poder ir quinta"])("asks cancel or another day, does neither: %s", async (t) => {
    const r = await pedir(t, { daPessoa: [QUI] });
    // The first `cancelar` only marks which one was asked about; with the mark there it is never called by code.
    expect(r?.chamada).toEqual({ nome: "cancelar", args: { agendamento: "A1" } });
    expect(r?.confirmado).toBeUndefined();
    expect(r?.naoMarcar).toBeTruthy();
    expect(r?.sistema).toContain("cancelar ou passar para outro dia");
    expect((await pedir(t, { daPessoa: [QUI], marcas: [marca("cancelar", QUI)] }))?.chamada).toBeUndefined();
  });
  test.each(["talvez quinta eu não consiga ir", "não vou conseguir ir quinta, te aviso", "não posso ir sexta no banco", "não vou conseguir ir de carro, tem estacionamento?"])("not that: %s", async (t) => {
    expect((await pedir(t, { daPessoa: [QUI] }))?.naoMarcar).toBeUndefined();
  });
  test("on the day itself, 'I did not go to town' is the same, and on another day it is not", async () => {
    const hoje = g(3, "2027-03-01T11:00");
    const fala = "Oi! Cancelaram o médico da minha mãe, não fui na cidade";
    expect((await pedir(fala, { daPessoa: [hoje] }))?.sistema).toContain("cancelar ou passar para outro dia");
    expect((await pedir(fala, { daPessoa: [QUI] }))?.naoMarcar).toBeUndefined();
    expect((await pedir("não fui bem atendida no banco hoje, credo", { daPessoa: [QUI] }))?.naoMarcar).toBeUndefined();
  });
  test("said before, the new time named now moves it at once", async () => {
    const historia = [{ role: "user", content: "quinta não vou conseguir ir" }, { role: "assistant", content: "Sem problema! Quer cancelar ou passar para outro dia?" }];
    const r = await pedir("vê se dá pra deixar pra sexta às onze", { daPessoa: [QUI], historia });
    expect(r).toMatchObject({ chamada: { nome: "remarcar", args: { agendamento: "A1", inicio: iso("2027-03-05T11:00") } }, confirmado: { trocar: 101 } });
  });
  test("one more appointment with day and hour is booked, the other stays", async () => {
    const r = await pedir("queria mais uma consulta na sexta às dez", { daPessoa: [QUI] });
    expect(r?.chamada).toMatchObject({ nome: "marcar", args: { inicio: iso("2027-03-05T10:00") } });
    expect((await pedir("quinta não consigo, marca outra pra sexta às dez", { daPessoa: [QUI] }))?.chamada?.nome).not.toBe("marcar");
  });
});

describe("the hour picked from an offer that names only the weekday", () => {
  const OFERTA = ["2027-03-05T08:00", "2027-03-05T09:00", "2027-03-05T11:00"].map(opcao);
  test.each([
    ["Na sexta de manhã temos estes horários para Consulta:\n8h, 9h ou 11h. Se quiser, me diga qual deles fica melhor.", "pode ser 11:00 então"],
    ["Sexta tenho 8h, 9h ou 11h. Qual prefere?", "11h"],
  ])("%s / %s", async (ultima, fala) => {
    expect((await pedir(fala, { ultima, marcas: OFERTA }))?.chamada).toMatchObject({ nome: "marcar", args: { inicio: iso("2027-03-05T11:00") } });
  });
});

describe("an acceptance that does not say which", () => {
  const ultima = "Na quinta, 04/03, tenho 9h, 10h ou 11h. Qual fica melhor?";
  const marcas = [opcao("2027-03-04T09:00"), opcao("2027-03-04T10:00"), opcao("2027-03-04T11:00")];
  test.each(["Boa tarde, obrigada pela atenção. Esse está ótimo, por favor.", "pode marcar esse pra mim", "tipo pode ser esse né", "isso, pode agendar", "sim, fechado", "beleza, pode sim!"])("asks which one: %s", async (t) => {
    const r = await pedir(t, { ultima, marcas });
    expect(r?.chamada).toBeUndefined();
    expect(r?.naoMarcar).toContain("qual");
  });
  test("an hour or a place in the list says which", async () => {
    expect((await pedir("pode ser às dez, por gentileza", { ultima, marcas }))?.chamada?.args).toMatchObject({ inicio: iso("2027-03-04T10:00") });
    expect((await pedir("pode ser o último", { ultima, marcas }))?.naoMarcar).toBeUndefined();
  });
});

describe("what the code answers about the appointment", () => {
  test.each(["esqueci que dia é minha consulta", "Olá, não me recordo do horário da minha consulta, poderiam me informar?", "to com duvida no dia do meu horario"])("own appointment asked: %s", async (t) => {
    expect((await pedir(t, { daPessoa: [QUI] }))?.sistema).toContain("quinta, 04/03, às 15h");
    expect((await pedir(t))?.sistema).toContain("Não existe nenhum horário marcado");
  });
  test.each(["Bom dia! Quinta passo aí 15h", "quinta às 15h eu tô aí", "quinta às 3 da tarde tá de pé?"])("the time she already has is hers, not taken: %s", async (fala) => {
    const r = await pedir(fala, { daPessoa: [QUI, TER] });
    expect(r?.chamada).toBeUndefined();
    expect(r?.sistema).toContain("JÁ TEM marcado");
    expect(r?.sistema).toContain("quinta, 04/03, às 15h");
    expect(r?.naoMarcar).toBeTruthy();
  });
  test("another time, one more or a cancel is not a reminder of the one she has", async () => {
    for (const fala of ["quinta posso ir às 16h?", "quero marcar mais uma quinta às 15h", "cancela a de quinta às 15h", "não vou conseguir quinta às 15h"]) {
      expect((await pedir(fala, { daPessoa: [QUI] }))?.sistema ?? "", fala).not.toContain("JÁ TEM marcado");
    }
  });
  test("presence: only the yes to our reminder", async () => {
    const lembrado = { ...QUI, lembreteEnviadoEm: AGORA - HORA } as AgendamentoDaPessoa;
    const ultima = "Oi! Lembrando da sua consulta na quinta, 04/03, às 15h. Pode confirmar respondendo SIM?";
    for (const t of ["confirmo", "sim", "vou sim, obrigada", "confirmado!"]) expect((await pedir(t, { daPessoa: [lembrado], ultima }))?.chamada?.nome, t).toBe("confirmar_presenca");
    for (const t of ["sim, mas vou atrasar", "não vou conseguir", "confirmado que é na rua das Acácias?"]) expect((await pedir(t, { daPessoa: [lembrado], ultima }))?.chamada?.nome, t).not.toBe("confirmar_presenca");
    expect((await pedir("confirmo", { daPessoa: [lembrado], ultima: "Mais alguma dúvida?" }))?.chamada).toBeUndefined();
  });
  test("after a done cancel the new time is a new booking", async () => {
    const r = await pedir("pode ser sexta às 9h?", { daPessoa: [TER], ultima: "Pronto, cancelei a consulta de quinta. Para que dia quer remarcar?" });
    expect(r?.chamada).toMatchObject({ nome: "marcar", args: { inicio: iso("2027-03-05T09:00") } });
  });
});

describe("a day left open", () => {
  test("the soonest: reads the first day with a slot and names the next ones", async () => {
    const r = await pedir("qual o horário mais próximo que vocês têm?");
    expect(r?.chamada).toMatchObject({ nome: "ver_horarios", args: { dia: "2027-03-01" } });
    expect(r?.sistema).toContain("terça");
  });
  test("next week in the morning", async () => {
    expect((await pedir("pode ser semana que vem, de manhã, qualquer dia"))?.chamada?.args).toMatchObject({ dia: "2027-03-08", periodo: "manha" });
  });
  test("day and period: the slots, not the period again", async () => {
    expect((await pedir("quarta de tarde vocês têm?"))?.chamada).toEqual({ nome: "ver_horarios", args: { servico: "Consulta", dia: "2027-03-03", periodo: "tarde", hora: null } });
  });
  test("half past where the agenda goes by the hour", async () => {
    const r = await pedir("quarta às 10 e meia dá?");
    expect(r?.sistema).toContain("de hora em hora");
    expect(r?.chamada?.nome).toBe("ver_horarios");
  });
  test("closed day or night: the hours, never a promise to look", async () => {
    expect((await pedir("vocês têm horário no sábado?"))?.sistema).toContain("não atende no sábado");
    expect((await pedir("só consigo à noite, tem?"))?.sistema).toContain("à noite");
    expect(await pedir("boa noite, tudo bem?")).toBeNull();
  });
  test("urgent and nothing free today: a person, no other day", async () => {
    const hoje = [{ inicio: em("2027-03-01T08:00"), fim: em("2027-03-01T18:00") }];
    const r = await pedir("é urgente, tem como me atender hoje?", { ocupados: hoje });
    expect(r?.chamada).toMatchObject({ nome: "chamar_pessoa", args: { horario: null } });
    expect((await pedir("tem como me atender hoje?", { ocupados: hoje }))?.chamada).toBeUndefined();
  });
  test("a yes to more than one time asks which", async () => {
    const x = { ultima: "Quarta, 03/03, tenho 9h, 10h ou 11h.", marcas: ["09", "10", "11"].map((h) => opcao(`2027-03-03T${h}:00`)) };
    for (const t of ["pode ser esse", "ok", "fechou"]) {
      const r = await pedir(t, x);
      expect(r?.naoMarcar, t).toBeTruthy();
      expect(r?.chamada).toBeUndefined();
    }
    expect((await pedir("a terceira opção", x))?.chamada?.args).toMatchObject({ inicio: iso("2027-03-03T11:00") });
    expect((await pedir("fechado, 10h", x))?.chamada?.args).toMatchObject({ inicio: iso("2027-03-03T10:00") });
  });
  test("wants to book, no day: asks the day", async () => {
    expect((await pedir("quero agendar"))?.sistema).toContain("pergunte só o dia");
    expect(await pedir("quanto custa?")).toBeNull();
  });
  test("weekday and date that do not match", async () => {
    expect((await pedir("marca pra sexta 04/03 às 9h"))?.sistema).toMatch(/quinta.*|sexta.*/);
  });
});
