import { describe, expect, it } from "vitest";
import { caminhoInterno } from "@/lib/caminho-interno";

describe("caminhoInterno: next só da mesma origem", () => {
  it.each([
    ["/definir-senha", "/definir-senha"],
    ["/perfil?aba=plano", "/perfil?aba=plano"],
    ["/inbox/123#fim", "/inbox/123#fim"],
    ["/", "/"],
  ])("aceita %s", (next, esperado) => {
    expect(caminhoInterno(next)).toBe(esperado);
  });

  it.each([
    null,
    undefined,
    "",
    "//evil.com",
    "//evil.com/definir-senha",
    "/\\evil.com",
    "/\\/evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "https://evil.com",
    "evil.com",
    "javascript:alert(1)",
    " /definir-senha",
  ])("recusa %j", (next) => {
    expect(caminhoInterno(next)).toBe("/");
  });
});
