import { describe, expect, it, vi } from "vitest";

// lib/asaas.ts é server-only; aqui só a data, sem rede.
vi.mock("server-only", () => ({}));
const { hojeISO } = await import("./asaas");

describe("hojeISO: o vencimento sai no dia de São Paulo (B7)", () => {
  it("depois das 21h de São Paulo ainda é hoje (em UTC já seria amanhã)", () => {
    expect(hojeISO(new Date("2026-12-03T01:30:00.000Z"))).toBe("2026-12-02");
  });
  it("meia-noite de São Paulo vira o dia", () => {
    expect(hojeISO(new Date("2026-12-03T02:59:59.000Z"))).toBe("2026-12-02");
    expect(hojeISO(new Date("2026-12-03T03:00:00.000Z"))).toBe("2026-12-03");
  });
});
