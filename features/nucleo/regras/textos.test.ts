import { describe, expect, it } from "vitest";
import * as t from "./textos";

describe("fixed texts", () => {
  it("D19 says weekday, day and hour", () => {
    expect(t.textoDoHorarioAgendado(Date.parse("2026-12-18T10:00:00-03:00"))).toBe("Horário agendado: sexta, dia 18, às 10h");
    expect(t.textoDoHorarioAgendado(Date.parse("2026-12-14T09:30:00-03:00"))).toBe("Horário agendado: segunda, dia 14, às 9h30");
  });
  it("D28 is the owner's line", () => expect(t.AGRADECE_O_RETORNO).toBe("tudo bem, obrigado pelo retorno"));
  it("O4 swaps the media type", () => {
    expect(t.textoDaMidiaQueFalhou(1, "image")).toBe("Não consegui abrir o que você mandou. Pode enviar de novo?");
    expect(t.textoDaMidiaQueFalhou(2, "audio")).toBe("Não estou conseguindo baixar o áudio. Pode me mandar por escrito, por favor?");
    expect(t.textoDaMidiaQueFalhou(3, "image")).toContain("Como te disse, não estou conseguindo baixar a imagem.");
    expect(t.textoDaMidiaQueFalhou(2, "video")).toContain("o vídeo");
    expect(t.textoDaMidiaQueFalhou(2, "document")).toContain("o arquivo");
  });
  it("O6 banner says exactly the owner's sentence", () =>
    expect(t.AVISOS_NAO_CHEGAM).toBe(
      "Os avisos não estão chegando no número de avisos. Confira o número cadastrado.",
    ));
  it("no dash in any fixed text", () => {
    const todos = Object.values(t).filter((v): v is string => typeof v === "string");
    expect(todos.join(" ")).not.toMatch(/[—–]/);
  });
});
