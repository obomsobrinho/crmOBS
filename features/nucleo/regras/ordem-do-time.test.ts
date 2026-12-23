import { describe, expect, it } from "vitest";
import { efeitoDaOrdem, liberadoPeloTime, mudouDeIdeia, timeLiberouOHorario } from "./ordem-do-time";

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

  // Monday 14/12/2026, 11h41; the held slot is today at 13h.
  const agora = Date.parse("2026-12-14T11:41:00-03:00");
  const segurado = Date.parse("2026-12-14T13:00:00-03:00");
  it("a plain yes to the held slot is read by code", () => {
    for (const ordem of ["Pode encaixar hoje às 13h", "pode", "pode sim, encaixa ela", "Ok, pode marcar às 13:00", "confirmado", "dá pra encaixar sim", "pode confirmar esse horário", "Consigo atender ela às 13h, pode marcar"]) {
      expect(timeLiberouOHorario(ordem, segurado, agora), ordem).toBe(true);
    }
  });
  it("a no, another time, a condition, a question or a doubtful verb stays with the model", () => {
    for (const ordem of ["não pode", "não dá, está cheio", "pode às 14h", "pode encaixar amanhã às 13h", "pode encaixar às 13h30", "pode, se ela chegar antes", "pode liberar", "confirma com ela", "pode ser amanhã?", "pode mandar o endereço", "oferece outro horário", "pode encaixar, mas cobra a taxa", "pode cancelar", "pode remarcar"]) {
      expect(timeLiberouOHorario(ordem, segurado, agora), ordem).toBe(false);
    }
  });
  it("what the person wrote since may have changed the slot", () => {
    expect(mudouDeIdeia(["consigo uma reunião hoje 13h? só consigo nesse horário, depois tenho paciente", "e o valor é por mês?"], segurado)).toBe(false);
    for (const fala of ["deixa pra lá", "não preciso mais", "pode ser às 15h então", "melhor outro dia", "pode cancelar"]) expect(mudouDeIdeia(["quero hoje às 13h", fala], segurado), fala).toBe(true);
  });
});
