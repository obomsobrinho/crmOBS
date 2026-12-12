// T2-02, T2-08 to T2-11: the core's model loop, with a fake model and fake tools.
import { describe, expect, test, vi } from "vitest";
import type { AgentRun } from "@/lib/agent";
import { normalizeOutput } from "@/lib/agent";
import { pensar, RESUMO_DA_FALHA, type Executar, type Modelo, type ParametrosDoModelo } from "../server/pensar";
import { AGRADECE_O_RETORNO, VOU_CHAMAR_ALGUEM } from "../regras/textos";

vi.mock("server-only", () => ({}));

const uso = { inputTokens: 1000, outputTokens: 100, cachedInputTokens: 0 };
const fala = (extra: Parameters<typeof normalizeOutput>[0] = {}): AgentRun => ({
  output: normalizeOutput({ messages: ["Temos sim"], ...extra }),
  usage: uso,
  model: "gpt-5.4-mini",
});
const pede = (nome: string, args: object, id = "c1"): AgentRun => ({
  ...fala(),
  chamadas: [{ id, nome, argumentos: JSON.stringify(args) }],
});
const HORARIOS = { servico: "Corte", dia: null, periodo: null };
const chamada: ParametrosDoModelo = { persona: "P", history: [], message: "oi", apiKey: "k" };

async function rodar(
  respostas: AgentRun[],
  extra: Partial<Parameters<typeof pensar>[0]> = {}
) {
  const pedidas: ParametrosDoModelo[] = [];
  const modelo: Modelo = async (p) => {
    pedidas.push(p);
    return respostas[Math.min(pedidas.length, respostas.length) - 1];
  };
  const executadas: string[] = [];
  const executar: Executar = async (nome, _args, porFalha) => {
    executadas.push(porFalha ? `${nome}:falha` : nome);
    return { estado: nome === "ver_horarios" ? "lido" : "feita", texto: "ok", fontes: ["R$ 50"] };
  };
  const r = await pensar({
    chamada,
    regras: "R",
    nomes: ["ver_horarios", "chamar_pessoa"],
    executar,
    conferir: () => null,
    modelo,
    ...extra,
  });
  return { r, pedidas, executadas };
}

describe("pensar", () => {
  test("no tool: one call, the reply as it came", async () => {
    const { r, executadas } = await rodar([fala()]);
    expect(r.output.messages).toEqual(["Temos sim"]);
    expect(r.chamadasAoModelo).toBe(1);
    expect(executadas).toEqual([]);
  });

  test("one tool: its result goes back to the model and the tokens add up", async () => {
    const { r, pedidas, executadas } = await rodar([pede("ver_horarios", HORARIOS), fala()]);
    expect(executadas).toEqual(["ver_horarios"]);
    expect(pedidas[1].extras?.map((m) => m.role)).toEqual(["assistant", "tool"]);
    expect(r.usage?.inputTokens).toBe(2000);
    expect(r.fontes).toEqual(["R$ 50"]);
  });

  test("T2-11: the same call twice runs once", async () => {
    const { executadas } = await rodar([pede("ver_horarios", HORARIOS), pede("ver_horarios", HORARIOS, "c2"), fala()]);
    expect(executadas).toEqual(["ver_horarios"]);
  });

  test("a tool error and a refused argument are told to the model", async () => {
    const executar: Executar = async () => {
      throw new Error("x");
    };
    const { r, pedidas } = await rodar([pede("ver_horarios", HORARIOS), pede("ver_horarios", { dia: 3 }, "c2"), fala()], {
      executar,
    });
    expect(JSON.stringify(pedidas[1].extras)).toContain("falha");
    expect(r.passos.map((x) => x.dados.estado)).toEqual(["erro", "recusada"]);
  });

  test("T2-10: a write that never answers is desconhecida and is not repeated", async () => {
    vi.useFakeTimers();
    const executar = vi.fn<Executar>(() => new Promise(() => {}));
    const pessoa = { resumo: "quer falar", cliente_pediu: true, horario: null };
    const feito = rodar([pede("chamar_pessoa", pessoa), pede("chamar_pessoa", pessoa, "c2"), fala()], { executar });
    await vi.advanceTimersByTimeAsync(10_001);
    const { r } = await feito;
    vi.useRealTimers();
    expect(executar).toHaveBeenCalledTimes(1);
    expect(r.passos[0].dados.estado).toBe("desconhecida");
    expect(r.feitas).toEqual([]);
  });

  test("T2-08: six calls, then a person and the fixed sentence", async () => {
    const respostas = Array.from({ length: 8 }, (_, i) => pede("ver_horarios", { ...HORARIOS, servico: `S${i}` }, `c${i}`));
    const { r, executadas } = await rodar(respostas);
    expect(r.limite).toBe("chamadas");
    expect(r.chamadasAoModelo).toBe(6);
    expect(executadas.at(-1)).toBe("chamar_pessoa:falha");
    expect(r.output).toMatchObject({ messages: [VOU_CHAMAR_ALGUEM], action: "pausar", summary: RESUMO_DA_FALHA });
  });

  test("T2-08: the time and the cost limits", async () => {
    let t = 0;
    const tempo = await rodar([pede("ver_horarios", HORARIOS)], { agora: () => (t += 20_000) });
    expect(tempo.r.limite).toBe("tempo");
    const caro = { ...pede("ver_horarios", HORARIOS), usage: { ...uso, inputTokens: 1_000_000 } };
    const custo = await rodar([caro], { voltaDoTime: "Volta" });
    expect(custo.r.limite).toBe("custo");
    expect(custo.r.output.messages).toEqual([VOU_CHAMAR_ALGUEM, "Volta"]);
  });

  test("a refused reply goes back once", async () => {
    const { r, pedidas } = await rodar([fala(), fala()], { conferir: () => "preço fora das fontes" });
    expect(pedidas).toHaveLength(2);
    expect(JSON.stringify(pedidas[1].extras)).toContain("preço fora das fontes");
    expect(r.passos.map((x) => x.tipo)).toEqual(["conferencia"]);
  });

  test("D19 a fixed reply from a tool ends the turn", async () => {
    const executar: Executar = async () => ({
      estado: "feita",
      texto: "marcado",
      resposta: "Horário agendado: sexta, dia 18, às 10h",
      saida: { action: "agendar" },
    });
    const { r, pedidas } = await rodar([pede("ver_horarios", HORARIOS)], { executar });
    expect(pedidas).toHaveLength(1);
    expect(r.output).toMatchObject({ messages: ["Horário agendado: sexta, dia 18, às 10h"], action: "agendar" });
  });

  test("D28 no interest gets the fixed line", async () => {
    const { r } = await rodar([fala({ parou_de_puxar: true, action: "pausar" })]);
    expect(r.output).toMatchObject({ messages: [AGRADECE_O_RETORNO], action: "none", parou_de_puxar: true });
  });
});
