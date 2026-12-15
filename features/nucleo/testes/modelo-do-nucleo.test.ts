// C02/C16: when the model answers `pausar` without calling chamar_pessoa, `fechar` opens the
// request itself. The team return sentence must still go out (by code, once) on a new request.
import { describe, expect, test, vi } from "vitest";
import { normalizeOutput, type AgentRun } from "@/lib/agent";
import type { BusinessHours } from "@/lib/agent-prompt";
import type { ContextoDoModelo } from "@/lib/turno-do-nucleo";
import { criarModeloDoNucleo } from "../server/modelo-do-nucleo";
import type { Dados } from "../server/dados";
import type { Modelo } from "../server/pensar";

vi.mock("server-only", () => ({}));

const SEG_SEX_8_18: BusinessHours = Object.fromEntries(
  ["seg", "ter", "qua", "qui", "sex", "sab", "dom"].map((d) => [d, { open: d !== "sab" && d !== "dom", from: "08:00", to: "18:00" }]),
) as BusinessHours;

describe("fechar sem a ferramenta (C02, C16)", () => {
  test("pausar sem chamar_pessoa: o pedido abre no fechar e a frase de volta vai junto", async () => {
    const agora = Date.parse("2026-12-13T18:57:10-03:00"); // domingo à noite, fora do expediente
    const modelo: Modelo = async (): Promise<AgentRun> => ({
      output: normalizeOutput({
        messages: ["Vou verificar isso com a equipe e já te retorno."],
        action: "pausar",
        summary: "esposa do Sérgio quer saber do pagamento que não foi passado",
      }),
      usage: { inputTokens: 1000, outputTokens: 100, cachedInputTokens: 0 },
      model: "gpt-5.4-mini",
    });
    const nucleo = criarModeloDoNucleo({
      d: {} as Dados,
      e: { clientId: "c", phone: "p" },
      modo: "observa",
      rodadaId: "r",
      versao: 1,
      temMensagem: true,
      ordem: null,
      aviso: () => null,
      buscar: async () => [],
      ocupados: async () => [],
      aceitos: [],
      modelo,
      agora: () => agora,
      colher: () => {},
    });
    const contexto: ContextoDoModelo = { agenda: null, pedidos: [], midias: [], agoraMs: agora, agenteId: null };
    const rodada = await nucleo({ persona: "P", history: [], message: "oi", apiKey: "k", hours: SEG_SEX_8_18 }, contexto);
    const fim = await rodada.fechar(rodada.output, false);
    expect(fim.pedidoNaFila).toBe(true);
    const ultima = rodada.output.messages[rodada.output.messages.length - 1];
    expect(ultima).toMatch(/A equipe volta/);
    expect(ultima).toMatch(/segunda/);
    expect(ultima).toMatch(/8h/);
    expect(rodada.output.messages).toHaveLength(2);
  });
});
