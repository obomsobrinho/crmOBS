// The bench motor hands the model the media catalog exactly as production does (lib/agent-turn.ts), and both ways of
// attaching a media end in the turn. Invented catalog and texts, no model call.
import { describe, expect, test, vi } from "vitest";
import { normalizeOutput } from "@/lib/agent";
import type { MidiaDoCatalogo } from "@/lib/midias";
import { escritorioDeTeste } from "./casos-pagos/empresas";
import { criarMotor } from "./casos-pagos/motor";
import type { Modelo } from "../server/pensar";

vi.mock("server-only", () => ({}));

const VIDEO: MidiaDoCatalogo = {
  chave: "demonstracao",
  tipo: "video",
  path: "x/biblioteca/demonstracao.mp4",
  mime: "video/mp4",
  nomeArquivo: "demonstracao.mp4",
  descricao: "Vídeo curto de apresentação.",
  quandoEnviar: "Quando pedirem para ver como funciona.",
  legenda: "",
};

type Passo = { messages: string[]; midia?: string } | { chave: string };

function abrir(passos: Passo[], enviadas: string[] = []) {
  const pedidos: Parameters<Modelo>[0][] = [];
  let i = 0;
  const modelo: Modelo = async (p) => {
    pedidos.push(p);
    const passo = passos[Math.min(i++, passos.length - 1)];
    const base = { usage: { inputTokens: 10, outputTokens: 1, cachedInputTokens: 0 }, model: "gpt-5.4-mini" };
    if ("chave" in passo) {
      return { ...base, output: normalizeOutput({ messages: [] }), chamadas: [{ id: `c${i}`, nome: "enviar_midia", argumentos: JSON.stringify(passo) }] };
    }
    return { ...base, output: normalizeOutput({ action: "none", ...passo }) };
  };
  const m = criarMotor({ empresa: escritorioDeTeste(), modelo, apiKey: "", seco: true, caso: "T", catalogoDeMidias: [VIDEO], midiasEnviadas: enviadas });
  return { m, pedidos };
}
const ferramentas = (p: Parameters<Modelo>[0]) => (p.ferramentas?.definicoes as { function: { name: string } }[]).map((d) => d.function.name);

describe("media in the bench turn", () => {
  test("the catalog reaches the call: block, keys and tool; the output field attaches", async () => {
    const { m, pedidos } = abrir([{ messages: ["Te mando o vídeo."], midia: "demonstracao" }]);
    m.cliente("como funciona?");
    const t = await m.turno("t1", "2026-12-14 10:00");
    expect(pedidos[0].midias?.chaves).toEqual(["demonstracao", ""]);
    expect(pedidos[0].midias?.bloco).toContain("demonstracao (vídeo)");
    expect(ferramentas(pedidos[0])).toContain("enviar_midia");
    expect(t.midia).toBe("demonstracao");
    expect(pedidos).toHaveLength(1);
  });

  test("the tool attaches too", async () => {
    const { m } = abrir([{ chave: "demonstracao" }, { messages: ["Te mando o vídeo."] }]);
    m.cliente("como funciona?");
    expect((await m.turno("t1", "2026-12-14 10:00")).midia).toBe("demonstracao");
  });

  test("an announce with nothing attached gets the retry, also for a media asked again", async () => {
    const { m, pedidos } = abrir([{ messages: ["Segue o vídeo."] }, { messages: ["Segue o vídeo."], midia: "demonstracao" }], ["demonstracao"]);
    m.cliente("cadê o vídeo?");
    const t = await m.turno("t1", "2026-12-14 10:00");
    expect(pedidos).toHaveLength(2);
    expect(String(pedidos[1].extras?.at(-1)?.content)).toContain("campo midia");
    expect(t.midia).toBe("demonstracao");
  });

  test("a media already sent and not asked again is not offered", async () => {
    const { m, pedidos } = abrir([{ messages: ["Certo."] }], ["demonstracao"]);
    m.cliente("obrigado");
    await m.turno("t1", "2026-12-14 10:00");
    expect(pedidos[0].midias).toBeNull();
    expect(ferramentas(pedidos[0])).not.toContain("enviar_midia");
  });
});
