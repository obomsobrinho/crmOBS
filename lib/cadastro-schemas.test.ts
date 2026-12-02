import { describe, expect, it } from "vitest";
import { FRASE_ACEITE_OBRIGATORIO } from "@/features/legal/versao";
import { aceiteDoCadastro, corpoDoCadastro } from "./cadastro-schemas";

const motivo = (r: { success: boolean; error?: { issues: { message: string }[] } }) => (r.success ? null : r.error?.issues[0]?.message);

describe("corpo do cadastro (modo sombra)", () => {
  it("o que a tela manda bate; tipo errado é diferença (só para o log)", () => {
    expect(corpoDoCadastro.safeParse({ companyName: "OBS", email: "a@b.co" }).success).toBe(true);
    expect(corpoDoCadastro.safeParse({ companyName: "OBS", email: "a@b.co", extra: 1 }).success).toBe(true);
    expect(corpoDoCadastro.safeParse({ email: 5 }).success).toBe(false);
  });
  it("o aceite a mais não é diferença no modo sombra", () => {
    expect(corpoDoCadastro.safeParse({ companyName: "OBS", email: "a@b.co", aceitouTermos: true }).success).toBe(true);
  });
});

describe("aceite dos Termos e da Política (recusa de verdade)", () => {
  it("só passa com aceitouTermos: true", () => {
    expect(aceiteDoCadastro.safeParse({ companyName: "OBS", email: "a@b.co", aceitouTermos: true }).success).toBe(true);
  });
  it("sem o aceite, falso ou outro tipo, recusa com a frase da tela", () => {
    for (const corpo of [
      { companyName: "OBS", email: "a@b.co" },
      { aceitouTermos: false },
      { aceitouTermos: "true" },
      { aceitouTermos: 1 },
      { aceitouTermos: null },
      null,
      [],
      "sim",
    ]) {
      expect(motivo(aceiteDoCadastro.safeParse(corpo)), JSON.stringify(corpo)).toBe(FRASE_ACEITE_OBRIGATORIO);
    }
  });
});
