import { describe, expect, it } from "vitest";
import { marcaDaHoraEscrita } from "./hora-escrita";

// Fixed instants in Sao Paulo (UTC-3 all year).
const em = (s: string) => Date.parse(`${s}-03:00`);

describe("written time mark (C06)", () => {
  it("no mark for a message 10 minutes old on the same day", () => {
    expect(marcaDaHoraEscrita(em("2026-12-17T14:00:00"), em("2026-12-17T14:10:00"))).toBe("");
  });

  it("no mark at exactly 30 minutes old on the same day", () => {
    expect(marcaDaHoraEscrita(em("2026-12-17T14:00:00"), em("2026-12-17T14:30:00"))).toBe("");
  });

  it("mark for a message 31 minutes old", () => {
    expect(marcaDaHoraEscrita(em("2026-12-17T14:00:00"), em("2026-12-17T14:31:00"))).toBe(
      "[escrita hoje, quinta, 17/12, às 14h] ",
    );
  });

  it("mark for a message 5 minutes old across midnight in Sao Paulo", () => {
    expect(marcaDaHoraEscrita(em("2026-12-17T23:58:00"), em("2026-12-18T00:03:00"))).toBe(
      "[escrita quinta, 17/12, às 23h58; para quem escreveu, \"hoje\" era quinta, 17/12 e \"amanhã\" era hoje, sexta, 18/12] ",
    );
  });

  it("C06: written Thursday 23:52, processed Friday 00:31", () => {
    expect(marcaDaHoraEscrita(em("2026-12-17T23:52:00"), em("2026-12-18T00:31:00"))).toBe(
      "[escrita quinta, 17/12, às 23h52; para quem escreveu, \"hoje\" era quinta, 17/12 e \"amanhã\" era hoje, sexta, 18/12] ",
    );
  });

  it("no mark without a written time", () => {
    expect(marcaDaHoraEscrita(null, em("2026-12-18T00:31:00"))).toBe("");
    expect(marcaDaHoraEscrita(Number.NaN, em("2026-12-18T00:31:00"))).toBe("");
  });
});
