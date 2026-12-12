import { describe, expect, it } from "vitest";
import { efeitoDaOrdem, liberadoPeloTime } from "./ordem-do-time";

describe("team answer", () => {
  it("pode confirms, nao pode releases, an order the AI cannot execute keeps the request open", () => {
    expect(efeitoDaOrdem({ temHorarioSegurado: true, decisao: "pode", respondeu: true })).toBe("confirmar");
    expect(efeitoDaOrdem({ temHorarioSegurado: true, decisao: "nao_pode", respondeu: true })).toBe("liberar");
    expect(efeitoDaOrdem({ temHorarioSegurado: true, decisao: null, respondeu: true })).toBe("manter_aberto");
    expect(efeitoDaOrdem({ temHorarioSegurado: false, decisao: null, respondeu: true })).toBe("cumprida");
    expect(efeitoDaOrdem({ temHorarioSegurado: false, decisao: null, respondeu: false })).toBe("manter_aberto");
  });
  it("pode never lifts the rule for another slot", () => {
    const s = "2026-12-18T13:00:00Z";
    expect(liberadoPeloTime("2026-12-18T10:00:00-03:00", s, "pode")).toBe(true);
    expect(liberadoPeloTime("2026-12-18T11:00:00-03:00", s, "pode")).toBe(false);
    expect(liberadoPeloTime(s, s, "nao_pode")).toBe(false);
    expect(liberadoPeloTime(s, null, "pode")).toBe(false);
  });
});
