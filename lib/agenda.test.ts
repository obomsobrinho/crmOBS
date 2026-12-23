import { describe, expect, it } from "vitest";
import { AGENDA_PADRAO, consultarPeriodo, emCimaDaHora, hhmm, textoDoAvisoDaAgenda, type AgendaConfig } from "./agenda";
import type { BusinessHours } from "./agent-prompt";
import { inicioDoDiaSP } from "./fuso";

const MIN = 60_000;
const em = (dia: string, hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  return inicioDoDiaSP(dia) + (h * 60 + m) * MIN;
};
const AGORA = em("2026-10-28", "08:00");
const aberto = { open: true, from: "08:00", to: "18:00" };
const HORAS: BusinessHours = {
  seg: aberto,
  ter: aberto,
  qua: aberto,
  qui: aberto,
  sex: aberto,
  sab: { open: true, from: "08:00", to: "12:00" },
  dom: { open: false, from: "08:00", to: "12:00" },
};
const CFG: AgendaConfig = { ...AGENDA_PADRAO, ativa: true, antecedenciaMin: 120, intervaloMin: 0, inicio: "meia" };
const base = { agora: AGORA, hours: HORAS, ocupados: [] as never[], config: CFG, duracaoMin: 30 };
const lista = (r: ReturnType<typeof consultarPeriodo>) => (r.tipo === "ofertas" || r.tipo === "antecedencia" ? r.inicios.map(hhmm) : r.tipo);

describe("aviso de cancelamento", () => {
  const a = { nome: "Ana", servico: "Consulta", agora: AGORA };
  it("só diz que foi em cima da hora com menos de 24 horas, e só quando pedido", () => {
    const [perto, exato] = [em("2026-10-29", "07:59"), em("2026-10-29", "08:00")];
    expect([emCimaDaHora(perto, AGORA), emCimaDaHora(exato, AGORA)]).toEqual([true, false]);
    expect(textoDoAvisoDaAgenda({ ...a, antes: perto, comNota: true })).toContain("menos de 24 horas");
    expect(textoDoAvisoDaAgenda({ ...a, antes: exato, comNota: true })).not.toContain("menos de 24 horas");
    expect(textoDoAvisoDaAgenda({ ...a, antes: perto })).toBe("Agenda: Ana cancelou Consulta de amanhã, quinta, 29/10, às 7h59. O horário ficou livre.");
  });
});

describe("consultarPeriodo perto", () => {
  it("sem perto, as primeiras do período, como antes", () => {
    const r = consultarPeriodo({ ...base, dia: "2026-10-30", periodo: "manha" });
    expect(r.tipo).toBe("ofertas");
    expect(lista(r)).toEqual(["08:00", "08:30", "09:00"]);
  });

  it("perto de sexta 09:30, as três mais perto dele", () => {
    const r = consultarPeriodo({ ...base, dia: "2026-10-30", periodo: "manha", perto: em("2026-10-30", "09:30") });
    expect(r.tipo).toBe("ofertas");
    expect(lista(r)).toEqual(["09:00", "09:30", "10:00"]);
  });

  it("perto antes do primeiro horário livre, os três primeiros", () => {
    const r = consultarPeriodo({ ...base, dia: "2026-10-30", periodo: "manha", perto: em("2026-10-30", "07:00") });
    expect(r.tipo).toBe("ofertas");
    expect(lista(r)).toEqual(["08:00", "08:30", "09:00"]);
  });

  it("em empate de distância, o horário anterior vence", () => {
    const r = consultarPeriodo({ ...base, dia: "2026-10-30", periodo: "manha", perto: em("2026-10-30", "09:15") });
    expect(r.tipo).toBe("ofertas");
    expect(lista(r)).toEqual(["08:30", "09:00", "09:30"]);
  });

  it("no ramo da antecedência, os mais perto do instante nomeado", () => {
    const r = consultarPeriodo({
      ...base,
      agora: em("2026-10-28", "16:00"),
      dia: "2026-10-28",
      periodo: "tarde",
      perto: em("2026-10-28", "17:30"),
    });
    expect(r.tipo).toBe("antecedencia");
    expect(lista(r)).toEqual(["16:30", "17:00", "17:30"]);
  });
});
