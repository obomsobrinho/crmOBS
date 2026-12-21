// T3B-26: the guided company and its in-memory search. Offline: a fake embedding, no network.
import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { CASOS } from "./casos";
import { CASOS_DA_GUIADA, CONHECIMENTO_DA_GUIADA, cosseno, empresaGuiada, melhoresTrechos } from "./empresa-guiada";
import { chunkText } from "@/lib/rag";

// A tiny "embedding": a vector of how many times each marker word appears.
const PALAVRAS = ["corte", "mechas", "pix", "sabado", "sinal", "crianca"];
const embutir = async (textos: string[]) =>
  textos.map((t) => {
    const s = t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    return PALAVRAS.map((p) => (s.match(new RegExp(p, "g")) ?? []).length);
  });

describe("the guided company", () => {
  test("the prompt is short, guided, and carries no price of the document", () => {
    const e = empresaGuiada(null);
    const p = e.persona(true);
    expect(p).toContain("Studio Aurora");
    expect(p).not.toMatch(/R\$\s?\d/);
    // the base tail of the guided prompt is long by itself; the point is that the facts are not in it
    expect(p.length).toBeLessThan(20000);
  });

  test("the calendar of the turn has the same days as the document: Tuesday to Saturday", () => {
    const h = empresaGuiada(null).horario!;
    expect((["seg", "ter", "qua", "qui", "sex", "sab", "dom"] as const).filter((d) => h[d].open)).toEqual(["ter", "qua", "qui", "sex", "sab"]);
  });

  test("the dry run answers nothing from the knowledge base", async () => {
    expect(await empresaGuiada(null).buscar("quanto custa um corte?")).toEqual([]);
  });

  test("the document is invented and chunked as production chunks it", () => {
    const chunks = chunkText(CONHECIMENTO_DA_GUIADA);
    expect(chunks.length).toBeGreaterThanOrEqual(6);
    expect(CONHECIMENTO_DA_GUIADA).not.toMatch(/OBS|Atenda|Giovanna/);
  });

  test("search returns the 5 closest chunks, best first, with no threshold", async () => {
    const e = empresaGuiada(embutir);
    const achados = await e.buscar("aceita pix? e aos sabado abre?");
    expect(achados.length).toBe(5);
    expect(achados[0].toLowerCase()).toMatch(/pix|sabado|sábado/);
    // no threshold: an unrelated question still gets 5 chunks, like production
    expect((await e.buscar("qual a capital da frança")).length).toBe(5);
  });
});

describe("melhoresTrechos and cosseno", () => {
  test("ranks by cosine and cuts at k", () => {
    const base = [
      { content: "a", embedding: [1, 0] },
      { content: "b", embedding: [0.9, 0.1] },
      { content: "c", embedding: [0, 1] },
    ];
    expect(melhoresTrechos(base, [1, 0], 2)).toEqual(["a", "b"]);
    expect(cosseno([0, 0], [1, 1])).toBe(0);
  });
});

describe("the case list", () => {
  test("every listed case exists", () => {
    const ids = CASOS.map((c) => c.id);
    for (const id of CASOS_DA_GUIADA) expect(ids).toContain(id);
  });
});
