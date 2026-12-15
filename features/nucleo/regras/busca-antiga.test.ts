import { describe, expect, it } from "vitest";
import {
  limparConsulta,
  montarTrechos,
  textoDoResultadoDaBusca,
  TEXTO_SEM_RESULTADO_DA_BUSCA,
  type LinhaDaBusca,
} from "./busca-antiga";

const linha = (extra: Partial<LinhaDaBusca> = {}): LinhaDaBusca => ({
  id: 1,
  phone: "5511999990000",
  user_message: "prefiro à tarde",
  bot_message: null,
  message_type: null,
  created_at: "2026-11-03T15:30:00.000Z",
  ...extra,
});

describe("T3-05 old search rules", () => {
  it("date and label through fuso and mensagem", () => {
    const trechos = montarTrechos([linha()], null);
    expect(trechos[0]).toContain("03/11");
    expect(trechos[0]).toContain("o cliente");
    expect(trechos[0]).toContain("prefiro à tarde");
    const daIa = montarTrechos(
      [linha({ user_message: null, bot_message: "combinado", message_type: null })],
      null,
    );
    expect(daIa[0]).toContain("a IA");
    const doTime = montarTrechos(
      [linha({ user_message: null, bot_message: "ligo de manhã", message_type: "manual" })],
      null,
    );
    expect(doTime[0]).toContain("o time");
  });

  it("masking applied", () => {
    const trechos = montarTrechos([linha({ user_message: "minha senha é abc123" })], null);
    expect(trechos[0]).not.toContain("abc123");
  });

  it("empty result text asks, never invents", () => {
    expect(textoDoResultadoDaBusca([])).toBe(TEXTO_SEM_RESULTADO_DA_BUSCA);
    expect(TEXTO_SEM_RESULTADO_DA_BUSCA).toContain("nunca invente");
  });

  it("a row of the notices number is never turned into an excerpt", () => {
    const trechos = montarTrechos([linha({ phone: "5511988887777" })], "5511988887777@s.whatsapp.net");
    expect(trechos).toEqual([]);
  });

  it("query cleaning: trim, minimum 3, operators stripped", () => {
    expect(limparConsulta("  ab ")).toBeNull();
    expect(limparConsulta("tarde & manhã")).toBe("tarde manhã");
    expect(limparConsulta("  prefiro à tarde  ")).toBe("prefiro à tarde");
  });
});
