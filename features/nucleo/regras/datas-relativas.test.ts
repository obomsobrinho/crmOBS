import { describe, expect, it } from "vitest";
import { dataDaMensagem } from "./datas-relativas";

// Saturday 2026-12-12, São Paulo.
const em = (hora: string) => Date.parse(`2026-12-12T${hora}:00-03:00`);

describe("relative dates from the message time", () => {
  it("a message at 23:58 processed after midnight still means the next day of the message (C06)", () => {
    expect(dataDaMensagem("amanhã às 14h", em("23:58"))).toEqual({ tipo: "dia", dia: "2026-12-13", periodo: "" });
    expect(dataDaMensagem("pode ser sexta de manhã", em("10:00"))).toEqual({ tipo: "dia", dia: "2026-12-18", periodo: "manha" });
  });
  it("semana que vem is a range, and a named weekday falls inside it (C18)", () => {
    expect(dataDaMensagem("semana que vem", em("10:00"))).toEqual({ tipo: "semana", de: "2026-12-14", ate: "2026-12-20" });
    expect(dataDaMensagem("quarta da semana que vem", em("10:00"))).toMatchObject({ tipo: "dia", dia: "2026-12-16" });
  });
  it("two days in one sentence is a question", () => {
    expect(dataDaMensagem("não posso amanhã, pode ser segunda?", em("10:00"))).toEqual({ tipo: "pergunte" });
    expect(dataDaMensagem("qual o preço?", em("10:00"))).toEqual({ tipo: "nada" });
  });
});
