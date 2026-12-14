import { describe, expect, it } from "vitest";
import type { BusinessHours } from "../../../lib/agent-prompt";
import { podePuxar, type FatosDaPuxada } from "./pode-puxar";

const dia = (open: boolean) => ({ open, from: "09:00", to: "18:00" });
const hours = { seg: dia(true), ter: dia(true), qua: dia(true), qui: dia(true), sex: dia(true), sab: dia(false), dom: dia(false) } as BusinessHours;
const agora = Date.parse("2026-12-14T10:00:00-03:00");
const base: FatosDaPuxada = {
  agora, hours, ultimaDoClienteEm: agora - 3_600_000, ultimaPuxadaEm: null, parouDePuxar: false, canalConectado: true,
  fala: {}, janelaRecenteMs: null, tetoDiario: null, puxadasHoje: 0,
};
const com = (o: Partial<FatosDaPuxada>) => podePuxar({ ...base, ...o });

describe("gate 12.5", () => {
  it("passes when every condition holds", () => expect(com({})).toEqual({ pode: true }));
  it.each([
    ["D9 fora do horario", { agora: Date.parse("2026-12-13T10:00:00-03:00") }, "fora_do_horario"],
    ["no registered hours", { hours: null }, "fora_do_horario"],
    ["D10 recusou", { parouDePuxar: true }, "recusou"],
    ["D10 ignorou", { ultimaPuxadaEm: agora - 60_000 }, "ignorou"],
    ["a person attends", { fala: { pessoaAtendendo: true } }, "ia_nao_fala"],
    ["channel disconnected", { canalConectado: false }, "canal_desconectado"],
    ["old conversation with a window", { janelaRecenteMs: 1000 }, "conversa_antiga"],
  ] as const)("%s", (_, o, motivo) => expect(com(o as Partial<FatosDaPuxada>)).toEqual({ pode: false, motivo }));
  it("a null window and a null cap mean not applied", () => {
    expect(com({ ultimaDoClienteEm: 0, puxadasHoje: 50 })).toEqual({ pode: true });
    expect(com({ tetoDiario: 1, puxadasHoje: 1 })).toEqual({ pode: false, motivo: "teto_diario" });
  });
  it("D15 lembrete nao passa no gate", async () => {
    // The reminder is sent by /api/agenda/lembretes, which never imports this gate.
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(new URL("../../../app/api/agenda/lembretes/route.ts", import.meta.url), "utf8")).not.toMatch(/pode-puxar/);
  });
});
