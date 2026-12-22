import { describe, expect, it } from "vitest";
import { caminhoDeFotoValido } from "@/lib/fotos";

const TENANT = "3f2a1c9e-0b7d-4e8a-9c1f-5d6e7f8a9b0c";

describe("caminhoDeFotoValido: /api/fotos só serve foto do próprio tenant", () => {
  it.each(["123-0123456789ab.jpg", "9007199254740993-abcdef012345.png", "1-ffffffffffff.webp"])(
    "aceita %s",
    (nome) => {
      expect(caminhoDeFotoValido([TENANT, "fotos", nome], TENANT)).toBe(true);
    }
  );

  it.each([
    "../segredo.jpg",
    "..%2F..%2Fknowledge%2Fdoc.pdf",
    "../../knowledge/doc.pdf",
    "123-0123456789ab.jpg/../x.jpg",
    "123-0123456789AB.jpg",
    "123-0123456789ab.pdf",
    "123-0123456789ab.jpg.exe",
    "abc-0123456789ab.jpg",
    "123-0123456789a.jpg",
    "123-0123456789ab",
    "",
  ])("recusa o nome %j", (nome) => {
    expect(caminhoDeFotoValido([TENANT, "fotos", nome], TENANT)).toBe(false);
  });

  it("recusa outro tenant, outra pasta e caminho com mais pedaços", () => {
    const nome = "123-0123456789ab.jpg";
    expect(caminhoDeFotoValido(["outro-tenant", "fotos", nome], TENANT)).toBe(false);
    expect(caminhoDeFotoValido([TENANT, "midias", nome], TENANT)).toBe(false);
    expect(caminhoDeFotoValido([TENANT, "fotos", "x", nome], TENANT)).toBe(false);
    expect(caminhoDeFotoValido([TENANT, nome], TENANT)).toBe(false);
  });
});
