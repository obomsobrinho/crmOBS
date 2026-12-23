// What blocks the first activation (`publishBlockers`), the same rule for the route and the screens.
import { describe, expect, it } from "vitest";
import { EMPTY_CONFIG } from "./agent-prompt";
import { horarioCadastrado } from "./horarios";
import { publishBlockers } from "./onboarding";

const PRONTA = {
  hasInstance: true,
  agentConfigured: true,
  tested: false,
  published: false,
  hasNotify: true,
  hasHours: true,
};

describe("publishBlockers", () => {
  it("lets a complete company activate, tested or not", () => {
    expect(publishBlockers(PRONTA)).toEqual([]);
  });

  it("asks for the business hours (D18)", () => {
    expect(publishBlockers({ ...PRONTA, hasHours: false })).toEqual(["conferir o horário de atendimento"]);
  });

  it("does not count the suggestion nobody checked, nor every day closed", () => {
    const fechado = Object.fromEntries(
      Object.entries(EMPTY_CONFIG.hours).map(([dia, h]) => [dia, { ...h, open: false }]),
    );
    expect(horarioCadastrado(EMPTY_CONFIG)).toBeNull();
    expect(horarioCadastrado({ hours: fechado, hoursConfirmed: true })).toBeNull();
    expect(horarioCadastrado({ hours: EMPTY_CONFIG.hours, hoursConfirmed: true })).not.toBeNull();
    // PostgREST answers null for a key that is not there: a config from before the mark counts as checked.
    expect(horarioCadastrado({ hours: EMPTY_CONFIG.hours, hoursConfirmed: null })).not.toBeNull();
    expect(horarioCadastrado({ hours: null, hoursConfirmed: null })).toBeNull();
  });
});
