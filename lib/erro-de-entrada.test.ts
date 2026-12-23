import { describe, expect, it } from "vitest";
import { fraseDoErroDeEntrada, SEM_CONEXAO } from "./erro-de-entrada";

describe("fraseDoErroDeEntrada", () => {
  it("separa conexão, excesso de tentativas e o resto", () => {
    expect(fraseDoErroDeEntrada({ name: "AuthRetryableFetchError", status: 0 })).toBe(SEM_CONEXAO);
    expect(fraseDoErroDeEntrada({ code: "over_request_rate_limit", status: 429 })).toContain("Muitas tentativas");
    expect(fraseDoErroDeEntrada({ code: "over_email_send_rate_limit", status: 429 })).toBeNull();
    expect(fraseDoErroDeEntrada({ code: "invalid_credentials", status: 400 })).toBeNull();
  });
});
