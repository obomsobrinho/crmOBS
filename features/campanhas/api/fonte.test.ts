import { afterEach, describe, expect, it, vi } from "vitest";
import { fonteDasRotas } from "./fonte";
import { consultaDaPrevia } from "../schemas";

// "Incluir quem já participou" (bug de 02/12/2026): a prévia montava `/previa` sem a
// marcação, então "Quem entra" ficava em "Ninguém ainda" com a caixa marcada. Aqui a
// URL que o navegador pede volta pelo esquema da rota, ida e volta.
const filtro = { buscaId: "todas", soMarcadosComoBons: false, soSemSiteProprio: false, quemNaoRespondeuDe: null, incluirJaContatados: false } as const;

async function consultaPedida(incluir: boolean) {
  const fetchFalso = vi.fn(async () => new Response(JSON.stringify({ total: 0, primeiros: [], origem: null, jaContatados: 0 })));
  vi.stubGlobal("fetch", fetchFalso);
  await fonteDasRotas().previaDoFiltro({ ...filtro, incluirJaContatados: incluir });
  const url = new URL(String((fetchFalso.mock.calls[0] as unknown[])[0]), "http://x");
  return consultaDaPrevia.parse(Object.fromEntries(url.searchParams));
}

afterEach(() => vi.unstubAllGlobals());

describe("prévia do filtro", () => {
  it("leva a marcação de quem já participou até o filtro da rota", async () => {
    expect((await consultaPedida(true)).filtro.incluirJaContatados).toBe(true);
    expect((await consultaPedida(false)).filtro.incluirJaContatados).toBe(false);
  });
});
