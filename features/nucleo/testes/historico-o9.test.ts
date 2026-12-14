// R4 (O9): the history the model reads keeps the label of a sticker, location, contact and reaction.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { buildHistory } from "@/lib/agent-turn";
import { ROTULO_SEM_TURNO } from "../regras/textos";

describe("O9 the model sees what arrived", () => {
  it("the labels are the owner's four, verbatim", () => {
    expect(ROTULO_SEM_TURNO.sticker).toBe("[Figurinha]");
    expect(ROTULO_SEM_TURNO.location).toBe("[Localização]");
    expect(ROTULO_SEM_TURNO.contact).toBe("[Contato]");
    expect(ROTULO_SEM_TURNO.reaction).toBe("[Reação]");
  });

  for (const tipo of ["sticker", "location", "contact", "reaction"] as const) {
    it(`${ROTULO_SEM_TURNO[tipo]} arrives as a customer turn`, () => {
      const rotulo = ROTULO_SEM_TURNO[tipo] ?? "";
      expect(rotulo).not.toBe("");
      expect(buildHistory([{ user_message: rotulo, bot_message: null, message_type: tipo }])).toEqual([
        { role: "user", content: rotulo },
      ]);
    });
  }
});
