import { describe, expect, it } from "vitest";
import type { Bubble, EnvioDeCampanha } from "@/lib/types";
import { comCampanhas, montarItens } from "./bolhas";

const bolha = (key: string, created_at: string, author: Bubble["author"] = "cliente"): Bubble => ({
  key,
  side: author === "cliente" ? "in" : "out",
  author,
  content: key,
  created_at,
});
const envio = (campanha_id: string, enviado_em: string): EnvioDeCampanha => ({ campanha_id, enviado_em, texto: "Bom dia!" });
const chaves = (b: Bubble[]) => b.map((x) => x.key);

const CONVERSA = [bolha("a", "2026-12-15T12:00:00+00:00"), bolha("b", "2026-12-15T12:10:00+00:00", "ia")];

describe("campaign message inside the conversation", () => {
  it("goes where it was sent: before, between and after the messages", () => {
    const envios = [envio("1", "2026-12-15T11:00:00+00:00"), envio("2", "2026-12-15T12:05:00+00:00"), envio("3", "2026-12-16T12:00:00+00:00")];
    expect(chaves(comCampanhas(CONVERSA, envios, false))).toEqual(["c1", "a", "c2", "b", "c3"]);
  });
  it("waits for the older messages when they are not loaded yet", () => {
    const envios = [envio("1", "2026-12-15T11:00:00+00:00"), envio("2", "2026-12-15T12:05:00+00:00")];
    expect(chaves(comCampanhas(CONVERSA, envios, true))).toEqual(["a", "c2", "b"]);
  });
  it("is never read as the team taking over from the AI", () => {
    const itens = montarItens(comCampanhas(CONVERSA, [envio("3", "2026-12-15T13:00:00+00:00")], false), []);
    expect(itens.some((i) => i.kind === "marco")).toBe(false);
  });
});
