import { describe, expect, it } from "vitest";
import type { BusinessHours } from "../../../lib/agent-prompt";
import { fraseDaVolta, quandoOTimeVolta } from "./volta-do-time";

const dia = (open: boolean) => ({ open, from: "09:00", to: "18:00" });
const hours = { seg: dia(true), ter: dia(true), qua: dia(true), qui: dia(true), sex: dia(true), sab: dia(false), dom: dia(false) } as BusinessHours;
const em = (iso: string) => Date.parse(`${iso}:00-03:00`);

describe("D6 quando o time volta", () => {
  it("today closed, next opening day and week end", () => {
    expect(quandoOTimeVolta(hours, em("2026-12-12T10:00"))).toMatch(/segunda.*9h/);
    expect(quandoOTimeVolta(hours, em("2026-12-14T20:00"))).toMatch(/amanhã.*9h/);
    expect(quandoOTimeVolta(hours, em("2026-12-14T10:00"))).toBeNull();
  });
  it("D6 the approved sentence after the limit sentence", () => {
    expect(fraseDaVolta(hours, em("2026-12-14T20:00"))).toBe("A equipe volta amanhã, terça, 15/12, às 9h.");
    expect(fraseDaVolta(hours, em("2026-12-14T10:00"))).toBeNull();
  });
  it("a company with no hours gets no sentence", () => {
    expect(quandoOTimeVolta(null, em("2026-12-12T10:00"))).toBeNull();
    expect(fraseDaVolta(hours, em("2026-12-12T10:00"), null)).toBeNull();
    expect(fraseDaVolta(hours, em("2026-12-12T10:00"), "Voltamos {quando}.")).toMatch(/^Voltamos .*segunda/);
  });
});
