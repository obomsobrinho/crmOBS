import { describe, expect, it } from "vitest";
import { voltaDaIaEm } from "./volta-da-ia";

const min = 60_000;
describe("D5 volta em 10 minutos", () => {
  it("counts from the contact's message", () => {
    expect(voltaDaIaEm({ origem: "respondeu", ultimaDoClienteEm: 5 * min, ultimaDoTimeEm: 1 })).toBe(15 * min);
  });
  it("a team reply after it cancels, the next message starts it again", () => {
    expect(voltaDaIaEm({ origem: "respondeu", ultimaDoClienteEm: 5 * min, ultimaDoTimeEm: 6 * min })).toBeNull();
    expect(voltaDaIaEm({ origem: "respondeu", ultimaDoClienteEm: 7 * min, ultimaDoTimeEm: 6 * min })).toBe(17 * min);
  });
  it("the button pause never returns", () => {
    expect(voltaDaIaEm({ origem: "botao", ultimaDoClienteEm: 5 * min, ultimaDoTimeEm: null })).toBeNull();
    expect(voltaDaIaEm({ origem: null, ultimaDoClienteEm: 5 * min, ultimaDoTimeEm: null })).toBeNull();
  });
});
