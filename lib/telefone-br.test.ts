import { describe, expect, it } from "vitest";
import { celularBR, dddValido, variantesDoCelular } from "@/lib/telefone-br";
import { resolverDestino } from "@/lib/aviso-destino";
import { ehNumeroDeAvisos } from "@/lib/avisos";

describe("celularBR", () => {
  it("aceita com máscara, sem máscara e com 55", () => {
    for (const t of ["(11) 91234-5678", "11912345678", "+55 11 91234-5678", "5511912345678"]) {
      expect(celularBR(t)).toEqual({ ok: true, digitos: "5511912345678" });
    }
  });
  it("recusa incompleto, longo, DDD inexistente e sem 9", () => {
    expect(celularBR("(11) 9123")).toMatchObject({ ok: false });
    expect(celularBR("(11) 3333-4444")).toMatchObject({ ok: false });
    expect(celularBR("(10) 91234-5678")).toEqual({ ok: false, motivo: "Esse DDD não existe." });
    expect(celularBR("(20) 91234-5678")).toMatchObject({ ok: false });
    expect(celularBR("(11) 81234-5678")).toMatchObject({ ok: false });
    expect(celularBR("119123456789")).toMatchObject({ ok: false });
  });
  it("vazio não tem motivo", () => {
    expect(celularBR("")).toEqual({ ok: false, motivo: "" });
  });
  it("lista de DDDs", () => {
    expect(dddValido("11")).toBe(true);
    expect(dddValido("00")).toBe(false);
    expect(dddValido("23")).toBe(false);
  });
});

describe("variantesDoCelular", () => {
  it("com e sem o nono dígito", () => {
    expect(variantesDoCelular("5511912345678")).toEqual(["5511912345678", "551112345678"]);
  });
});

describe("resolverDestino", () => {
  const com = (existentes: Record<string, string | null>) => async (d: string) =>
    d in existentes ? { existe: true, jid: existentes[d] } : { existe: false, jid: null };

  it("grava o JID que a Evolution devolve (conta sem o 9)", async () => {
    const r = await resolverDestino(
      "5511912345678",
      com({ "551112345678": "551112345678@s.whatsapp.net" })
    );
    expect(r).toEqual({ tipo: "achou", jid: "551112345678@s.whatsapp.net" });
  });
  it("com o 9 existente, fica com o 9", async () => {
    expect(await resolverDestino("5511912345678", com({ "5511912345678": null }))).toEqual({
      tipo: "achou",
      jid: "5511912345678@s.whatsapp.net",
    });
  });
  it("nenhuma grafia existe", async () => {
    expect(await resolverDestino("5511912345678", com({}))).toEqual({ tipo: "nao_tem" });
  });
  it("Evolution sem resposta nunca grava", async () => {
    expect(await resolverDestino("5511912345678", async () => null)).toEqual({ tipo: "indisponivel" });
    const metade = async (d: string) => (d.length === 13 ? null : { existe: false, jid: null });
    expect(await resolverDestino("5511912345678", metade)).toEqual({ tipo: "indisponivel" });
  });
});

describe("número de avisos com 12 ou 13 dígitos", () => {
  it("a conversa é reconhecida nas duas grafias", () => {
    for (const destino of ["551112345678@s.whatsapp.net", "5511912345678@s.whatsapp.net"]) {
      expect(ehNumeroDeAvisos("5511912345678", destino)).toBe(true);
      expect(ehNumeroDeAvisos("551112345678", destino)).toBe(true);
      expect(ehNumeroDeAvisos("5511999999999", destino)).toBe(false);
    }
  });
});
