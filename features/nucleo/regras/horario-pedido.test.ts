import { describe, expect, it } from "vitest";
import { horarioPedido } from "./horario-pedido";

// Sao Paulo is UTC-3 all year.
const em = (s: string) => Date.parse(`${s}-03:00`);
// Thursday 2026-12-17.
const QUINTA = em("2026-12-17T10:00:00");
const m = (texto: string, quando: number | null = QUINTA) => ({ texto, em: quando });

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

  it("day only: offer the periods", () => {
    expect(horarioPedido([m("pode ser segunda?")], QUINTA)).toEqual({ tipo: "so_dia", dia: "2026-12-21" });
    expect(horarioPedido([m("segunda de tarde")], QUINTA)).toEqual({ tipo: "so_dia", dia: "2026-12-21" });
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

  it("two different days: ambiguous", () => {
    expect(horarioPedido([m("não posso amanhã, pode ser segunda às 14h?")], QUINTA)).toEqual({ tipo: "nenhum" });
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
