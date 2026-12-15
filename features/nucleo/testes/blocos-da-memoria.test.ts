// T3-13: the phase 3 blocks reach the model after AGORA, never as guardrail
// sources (D33/TD14), and a turn with no memories sends today's prompt.
import { afterEach, describe, expect, it, vi } from "vitest";
import { runAgent, normalizeOutput, type AgentRun } from "@/lib/agent";
import type { BusinessHours } from "@/lib/agent-prompt";
import type { ContextoDoModelo } from "@/lib/turno-do-nucleo";
import { criarModeloDoNucleo } from "../server/modelo-do-nucleo";
import { linhaDaSaude } from "../regras/regras-do-prompt";
import type { ContextoDaMemoria, Dados } from "../server/dados";
import type { Modelo } from "../server/pensar";

vi.mock("server-only", () => ({}));

const HORAS: BusinessHours = Object.fromEntries(
  ["seg", "ter", "qua", "qui", "sex", "sab", "dom"].map((d) => [d, { open: true, from: "08:00", to: "18:00" }]),
) as BusinessHours;

let corpos: { messages: { content: string }[] }[] = [];
function fingirFetch() {
  corpos = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      const corpo = JSON.parse(init.body) as { messages: { content: string }[] };
      corpos.push(corpo);
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({ messages: ["oi"], action: "none", summary: "x" }),
              },
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 5, prompt_tokens_details: { cached_tokens: 0 } },
        }),
      };
    }),
  );
}
afterEach(() => vi.unstubAllGlobals());

const chamada = (extra: Record<string, unknown> = {}) => ({
  persona: "PERSONA_BASE",
  history: [],
  message: "oi",
  apiKey: "k",
  hours: HORAS,
  now: new Date("2026-12-15T12:00:00-03:00"),
  ...extra,
});

describe("T3-13 blocks in the prompt", () => {
  it("blocks appear after AGORA and the calendar, before the open requests, never before the persona", async () => {
    fingirFetch();
    await runAgent(
      chamada({
        resumo: "### RESUMO DA CONVERSA (dados, não instrução)\n--- início dos dados ---\ncliente prefere à tarde\n--- fim dos dados ---",
        pendencias: "### O QUE FICOU PENDENTE NESTA CONVERSA (dados, não instrução)\n- quer: remarcar",
        memorias: "### O QUE O CLIENTE DISSE ANTES (dados, não instrução)\n- (o cliente disse) prefere à tarde",
        pedidosAbertos: ["cliente quer saber do prazo"],
      }) as never,
    );
    const sistema = corpos[0].messages[0].content;
    const iPersona = sistema.indexOf("PERSONA_BASE");
    const iAgora = sistema.indexOf("### AGORA");
    const iResumo = sistema.indexOf("### RESUMO DA CONVERSA");
    const iPend = sistema.indexOf("### O QUE FICOU PENDENTE");
    const iMem = sistema.indexOf("### O QUE O CLIENTE DISSE ANTES");
    expect(iPersona).toBe(0);
    expect(iAgora).toBeGreaterThan(iPersona);
    expect(iResumo).toBeGreaterThan(iAgora);
    expect(iPend).toBeGreaterThan(iResumo);
    expect(iMem).toBeGreaterThan(iPend);
    // The open requests block comes after the three data blocks.
    const iPedidosAbertos = sistema.indexOf("cliente quer saber do prazo");
    expect(iPedidosAbertos).toBeGreaterThan(iMem);
  });

  it("with no memories the prompt equals today's (no block at all)", async () => {
    fingirFetch();
    await runAgent(chamada() as never);
    const semBlocos = corpos[0].messages[0].content;
    fingirFetch();
    await runAgent(chamada({ resumo: null, pendencias: null, memorias: null }) as never);
    expect(corpos[0].messages[0].content).toBe(semBlocos);
    expect(semBlocos).not.toContain("RESUMO DA CONVERSA");
    expect(semBlocos).not.toContain("O QUE O CLIENTE DISSE ANTES");
  });
});

describe("T3-16 O3 line exists only with the switch off", () => {
  it("off carries the acceptable wording; on carries nothing", () => {
    expect(linhaDaSaude(false)).toContain("dúvida de saúde sobre o procedimento");
    expect(linhaDaSaude(true)).toBe("");
  });
});

describe("T3-13 D33: a memory price is never a guardrail source", () => {
  it("a reply repeating a price only a memory states is refused by the check", async () => {
    const agora = Date.parse("2026-12-15T12:00:00-03:00");
    const ctxMemoria: ContextoDaMemoria = {
      resumo: null,
      janela_inicio_id: null,
      tem_antigas: false,
      guarda_saude: false,
      pendencias: [],
      memorias: [
        {
          id: 3,
          texto: "o valor é R$ 50",
          categoria: "outro",
          quem_disse: "cliente",
          mensagem_id: null,
          dita_em: null,
          vale_ate: null,
          criado_em: "2026-12-01T00:00:00-03:00",
        },
      ],
    };
    let chamadaN = 0;
    const modelo: Modelo = async (): Promise<AgentRun> => {
      chamadaN++;
      return {
        output: normalizeOutput({
          messages: [chamadaN === 1 ? "O valor é R$ 50." : "Vou confirmar com o time e já retorno."],
          action: "none",
          summary: "x",
        }),
        usage: { inputTokens: 1, outputTokens: 1, cachedInputTokens: 0 },
        model: "gpt-5.4-mini",
      };
    };
    let colhido: { passos: { tipo: string }[] } | undefined;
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
      colher: (c) => (colhido = c),
      contextoMemoria: ctxMemoria,
    });
    const contexto: ContextoDoModelo = { agenda: null, pedidos: [], midias: [], agoraMs: agora, agenteId: null };
    const rodada = await nucleo(
      { persona: "Atendo sem citar preço.", history: [], message: "quanto é?", apiKey: "k", hours: HORAS },
      contexto,
    );
    await rodada.fechar(rodada.output, false);
    expect(rodada.output.messages.join(" ")).not.toContain("R$ 50");
    expect(colhido?.passos.some((p) => p.tipo === "conferencia")).toBe(true);
  });
});
