import { describe, expect, it } from "vitest";
import { emRelogio, falado, horaSolta } from "./falado";
import { horarioPedido, horaSozinha, pedidoAberto } from "./horario-pedido";

// Sao Paulo is UTC-3 all year.
const em = (s: string) => Date.parse(`${s}-03:00`);
// Thursday 2026-12-17.
const QUINTA = em("2026-12-17T10:00:00");
const m = (texto: string, quando: number | null = QUINTA) => ({ texto, em: quando });

describe("\"hoje\" as nowadays is no day (production conversation, 2026-12-23)", () => {
  it.each([
    "queria um sistema pra minha oficina, hoje é tudo no caderno",
    "é pra minha loja de roupa, hoje só vendo no instagram",
    "hoje a gente anota os pedidos numa planilha",
    "hoje em dia eu atendo todo mundo sozinha",
    "hj uso o whatsapp normal e perco cliente",
    "hoje tenho um site mas é antigo",
  ])("%s", (t) => expect(horarioPedido([m(t)], QUINTA)).toEqual({ tipo: "nenhum" }));
  it.each(["hoje", "pode ser hoje?", "tem horário hoje?", "consigo hoje?", "preciso ser atendida hoje", "hoje mesmo, por favor", "vcs atendem hoje?", "tem vaga pra hoje", "queria marcar pra hoje", "hoje dá?"])("still a day: %s", (t) =>
    expect(horarioPedido([m(t)], QUINTA)).toMatchObject({ tipo: "so_dia", dia: "2026-12-17" }));
  it("the other day in the message is the one asked", () => {
    expect(horarioPedido([m("hoje é tudo no caderno, pode ser segunda às 14h?")], QUINTA)).toMatchObject({ tipo: "dia_e_hora", inicio: em("2026-12-21T14:00:00") });
    expect(horarioPedido([m("hoje à tarde")], QUINTA)).toMatchObject({ tipo: "so_dia", periodo: "tarde" });
    expect(horarioPedido([m("hoje às 15h")], QUINTA)).toMatchObject({ tipo: "dia_e_hora", inicio: em("2026-12-17T15:00:00") });
  });
});

describe("horaSolta: an hour with no clock mark", () => {
  const dita = (t: string, h: number) => horaSolta(emRelogio(falado(t)), h);
  it.each([["depois de uma conversa gratuita com o time", 13], ["tenho 3 lojas", 15], ["são duas perguntas", 14], ["quero mais uma", 13], ["planos para 3 pessoas", 15]] as const)("a count: %s", (t, h) => expect(dita(t, h)).toBe(false));
  it.each([["pode ser 15", 15], ["quinze fica bom", 15], ["3 pra mim tá ótimo", 15], ["às 14", 14], ["lá pelas quinze", 15], ["9 ou 10", 9]] as const)("an hour: %s", (t, h) => expect(dita(t, h) || /:00/.test(emRelogio(falado(t)))).toBe(true));
});

describe("horarioPedido (C06)", () => {
  it("day and exact time: book", () => {
    expect(horarioPedido([m("pode ser segunda às 13h?")], QUINTA)).toEqual({
      tipo: "dia_e_hora",
      dia: "2026-12-21",
      inicio: em("2026-12-21T13:00:00"),
    });
  });

  it("approximate time counts as named", () => {
    expect(horarioPedido([m("amanhã umas 14h")], QUINTA)).toEqual({ tipo: "dia_e_hora", dia: "2026-12-18", inicio: em("2026-12-18T14:00:00") });
    expect(horarioPedido([m("sexta às 14")], QUINTA)).toMatchObject({ tipo: "dia_e_hora", inicio: em("2026-12-18T14:00:00") });
    expect(horarioPedido([m("sexta 14:30")], QUINTA)).toMatchObject({ tipo: "dia_e_hora", inicio: em("2026-12-18T14:30:00") });
    expect(horarioPedido([m("sexta 14h30")], QUINTA)).toMatchObject({ tipo: "dia_e_hora", inicio: em("2026-12-18T14:30:00") });
    expect(horarioPedido([m("sexta 14 horas")], QUINTA)).toMatchObject({ tipo: "dia_e_hora", inicio: em("2026-12-18T14:00:00") });
  });

  it("a range is not a named time", () => {
    expect(horarioPedido([m("sexta depois das 14h")], QUINTA)).toEqual({ tipo: "nenhum" });
    expect(horarioPedido([m("sexta antes das 9:30")], QUINTA)).toEqual({ tipo: "nenhum" });
    expect(horarioPedido([m("sexta entre 14 e 16h")], QUINTA)).toEqual({ tipo: "nenhum" });
    expect(horarioPedido([m("sexta a partir das 15h")], QUINTA)).toEqual({ tipo: "nenhum" });
  });

  it("two different times in the message are ambiguous", () => {
    expect(horarioPedido([m("sexta às 13h ou 14h")], QUINTA)).toEqual({ tipo: "nenhum" });
  });

  it("a negation is ambiguous", () => {
    expect(horarioPedido([m("sexta às 14h não dá")], QUINTA)).toEqual({ tipo: "nenhum" });
  });

  it("a newer message that changes the day never books the older one (attendance sheet, 12)", () => {
    expect(horarioPedido([m("marca segunda 9h pfv"), m("opa, segunda não posso, terça 9h")], QUINTA)).toMatchObject({ tipo: "dia_e_hora", inicio: em("2026-12-22T09:00:00") });
    expect(horarioPedido([m("marca segunda 9h pfv"), m("opa, segunda não posso")], QUINTA)).toEqual({ tipo: "nenhum" });
    expect(horarioPedido([m("segunda às 9h"), m("não, melhor terça às 9h")], QUINTA)).toMatchObject({ dia: "2026-12-22" });
    expect(horarioPedido([m("segunda 9h"), m("melhor semana que vem")], QUINTA)).toEqual({ tipo: "nenhum" });
    expect(horarioPedido([m("segunda 9h"), m("obrigada")], QUINTA)).toMatchObject({ tipo: "dia_e_hora", dia: "2026-12-21" });
  });

  it("a weekday that does not match the date is a question, never a booking (attendance sheet, 40)", () => {
    // 2026-12-22 is a Tuesday.
    expect(horarioPedido([m("pode marcar seg 22/12 14h?")], QUINTA)).toEqual({ tipo: "nao_bate", dia: "2026-12-22", outro: "2026-12-21" });
    expect(horarioPedido([m("pode marcar terça 22/12 14h?")], QUINTA)).toMatchObject({ tipo: "dia_e_hora", dia: "2026-12-22" });
    expect(horarioPedido([m("vai ter horário 21/12 às 14h?")], QUINTA)).toMatchObject({ tipo: "dia_e_hora", dia: "2026-12-21" });
  });

  it("day only: offer the periods", () => {
    expect(horarioPedido([m("pode ser segunda?")], QUINTA)).toEqual({ tipo: "so_dia", dia: "2026-12-21" });
    expect(horarioPedido([m("segunda de tarde")], QUINTA)).toEqual({ tipo: "so_dia", dia: "2026-12-21", periodo: "tarde" });
    expect(horarioPedido([m("seg cedo")], QUINTA)).toEqual({ tipo: "so_dia", dia: "2026-12-21", periodo: "manha" });
  });

  it("time only, or neither: nothing", () => {
    expect(horarioPedido([m("pode ser às 14h?")], QUINTA)).toEqual({ tipo: "nenhum" });
    expect(horarioPedido([m("oi, tudo bem?")], QUINTA)).toEqual({ tipo: "nenhum" });
  });

  it("a bare number or a date is not a time", () => {
    expect(horarioPedido([m("dia 10")], QUINTA)).toEqual({ tipo: "so_dia", dia: "2027-01-10" });
    expect(horarioPedido([m("dia 10 às 15h")], QUINTA)).toMatchObject({ tipo: "dia_e_hora", inicio: em("2027-01-10T15:00:00") });
    expect(horarioPedido([m("dia 21/12")], QUINTA)).toEqual({ tipo: "so_dia", dia: "2026-12-21" });
  });

  it("C06: written 23:52 Thursday, processed Friday: tomorrow is Friday 18", () => {
    const escrita = em("2026-12-17T23:52:00");
    const agora = em("2026-12-18T00:31:00");
    expect(
      horarioPedido(
        [m("boa noite", escrita), m("vi o video, gostei", escrita), m("amanha umas 14h vc consegue me mostrar? rapidinho", escrita)],
        agora,
      ),
    ).toEqual({ tipo: "dia_e_hora", dia: "2026-12-18", inicio: em("2026-12-18T14:00:00") });
  });

  it("without a written time the processing clock is used", () => {
    expect(horarioPedido([m("amanhã às 14h", null)], QUINTA)).toMatchObject({ dia: "2026-12-18" });
  });

  it("day and time must be in the same message", () => {
    expect(horarioPedido([m("sexta vou na cidade"), m("pode ser às 12:30")], QUINTA)).toEqual({ tipo: "nenhum" });
    expect(horarioPedido([m("Médico dela é 8:15"), m("sexta")], QUINTA)).toEqual({ tipo: "so_dia", dia: "2026-12-18" });
  });

  it("a day that is out never makes the other one ambiguous (attendance sheet, 12)", () => {
    expect(horarioPedido([m("não posso amanhã, pode ser segunda às 14h?")], QUINTA)).toMatchObject({ dia: "2026-12-21", inicio: em("2026-12-21T14:00:00") });
    expect(horarioPedido([m("amanhã não consigo")], QUINTA)).toEqual({ tipo: "nenhum" });
  });

  it("the ways people write an hour (attendance sheet, 7, 22, 77)", () => {
    for (const [texto, hora] of [
      ["seg 15hrs", "15:00"], ["segunda 3 da tarde", "15:00"], ["segunda às 9 da manhã", "09:00"], ["segunda às 14 e meia", "14:30"], ["segunda duas da tarde", "14:00"],
      ["segunda meio dia", "12:00"], ["segunda às 16hs", "16:00"], ["segunda 2h30 da tarde", "14:30"], ["segunda quinze horas", "15:00"],
    ]) expect(horarioPedido([m(texto)], QUINTA), texto).toMatchObject({ tipo: "dia_e_hora", inicio: em(`2026-12-21T${hora}:00`) });
    expect(horarioPedido([m("quem está marcado segunda às 11h?")], QUINTA)).toEqual({ tipo: "nenhum" });
  });

  it("hours and days in words, as an audio is written (new phrases of 2026-12-22)", () => {
    for (const [texto, hora] of [
      ["segunda às oito", "08:00"], ["então segunda às quinze né", "15:00"], ["segunda lá pelas nove", "09:00"], ["dá segunda às treze e trinta?", "13:30"],
      ["segunda às quatorze horas e quinze minutos", "14:15"], ["segunda dez pras nove", "08:50"], ["segunda às nove e quarenta e cinco", "09:45"], ["dia vinte e um às dezesseis", "16:00"],
      ["dia vinte e um de dezembro às nove", "09:00"], ["dia 21, segunda, às dezessete", "17:00"],
    ]) expect(horarioPedido([m(texto)], QUINTA), texto).toMatchObject({ tipo: "dia_e_hora", inicio: em(`2026-12-21T${hora}:00`) });
    for (const t of ["segunda às nove ou às dez", "segunda das nove às onze", "segunda das 9 às 11", "segunda depois das três", "n posso segunda às nove", "segunda às nove, depois eu confirmo"]) {
      expect(horarioPedido([m(t)], QUINTA), t).toEqual({ tipo: "nenhum" });
    }
    // A count or a length of time is not a clock time.
    for (const t of ["segunda as duas opções", "segunda umas três pessoas", "segunda demora uma hora?"]) expect(horarioPedido([m(t)], QUINTA), t).toMatchObject({ tipo: "so_dia" });
  });

  it("the weekday and the date that do not match, in any order and in words", () => {
    for (const t of ["segunda agora dia vinte e dois às dez", "segunda no dia 22, 14h", "dia 22 que é segunda, às 9h", "dia vinte e dois, segunda, às nove"]) {
      expect(horarioPedido([m(t)], QUINTA), t).toEqual({ tipo: "nao_bate", dia: "2026-12-22", outro: "2026-12-21" });
    }
  });

  it("only the hour, with what is said around it", () => {
    const so = (t: string) => horaSozinha([m(t)]);
    expect(so("ah então às dez né")).toBe(600);
    expect(so("Bom dia! Pode ser às nove, por favor")).toBe(540);
    expect(so("tipo as 15 horas pra mim tá bom")).toBe(900);
    expect(so("às duas")).toBe(120);
    // Without the accent it may be both of the times offered.
    expect(so("pode ser as duas")).toBeNull();
  });

  it("any day will do (attendance sheet, 5, 21, 24)", () => {
    const aberto = (t: string) => pedidoAberto([m(t)], QUINTA);
    expect(aberto("qual o próximo horário livre?")).toEqual({ de: "2026-12-17", ate: null, periodo: "" });
    expect(aberto("tem vaga essa semana?")).toMatchObject({ de: "2026-12-17", ate: "2026-12-20" });
    expect(aberto("semana que vem de tarde, qualquer dia")).toMatchObject({ de: "2026-12-21", periodo: "tarde" });
    expect(aberto("quero o quanto antes, de manhã")).toMatchObject({ ate: null, periodo: "manha" });
    for (const t of ["vou ver na semana que vem e te aviso", "qual dia vocês abrem?", "boa tarde, tudo bem?", "não posso essa semana"]) expect(aberto(t), t).toBeNull();
  });

  it("next week and an unclear date are not read by this rule", () => {
    expect(horarioPedido([m("semana que vem às 14h")], QUINTA)).toEqual({ tipo: "nenhum" });
    expect(horarioPedido([m("dia 31/02 às 14h")], QUINTA)).toEqual({ tipo: "nenhum" });
  });

  it("a third party's reminder is not a request", () => {
    const lembrete =
      "Oi Giovanna, tudo bem?\nEste é um lembrete para o seu atendimento, dia\ndia (Amanhã) 18 de Dezembro às 09:00.\nServiço: (removido)\n*Aguardo a confirmação do horário.*\nCaso não haja retorno, o agendamento será cancelado.";
    expect(horarioPedido([m(lembrete, em("2026-12-17T19:42:00"))], em("2026-12-17T19:42:00"))).toEqual({ tipo: "nenhum" });
  });

  it("a later message with a time after a day-only message: nothing", () => {
    expect(horarioPedido([m("segunda"), m("às 13h")], QUINTA)).toEqual({ tipo: "nenhum" });
  });

  it("the time must be a valid clock time", () => {
    expect(horarioPedido([m("sexta 25h")], QUINTA)).toEqual({ tipo: "so_dia", dia: "2026-12-18" });
  });
});
