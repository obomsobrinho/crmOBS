// T2-02, T2-08 to T2-11: the core's model loop, with a fake model and fake tools.
import { describe, expect, test, vi } from "vitest";
import type { AgentRun } from "@/lib/agent";
import { AgentError, normalizeOutput } from "@/lib/agent";
import { pensar, RESUMO_DA_FALHA, type Executar, type Modelo, type ParametrosDoModelo } from "../server/pensar";
import { criarExecutar } from "../server/ferramentas";
import type { Dados } from "../server/dados";
import { agendaDoNucleo, REGRAS_DO_NUCLEO } from "../regras/regras-do-prompt";
import { AGENDA_PADRAO } from "@/lib/agenda";
import type { BusinessHours } from "@/lib/agent-prompt";
import { falhaPassageira } from "../regras/falhas";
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
const HORARIOS = { servico: "Corte", dia: null, periodo: null, hora: null };
const VOLTA = "A equipe volta amanhã, quarta, às 8h.";
const PEDIDO = { resumo: "quer falar com uma pessoa", cliente_pediu: true, horario: null };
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

async function chamarObserva(
  pedidos: { id: number; summary: string | null; motivo: string | null }[],
  voltaDoTime: string | null
) {
  // Observa writes nothing, so the database is never touched.
  const executar = criarExecutar({
    d: {} as Dados,
    e: { clientId: "c", phone: "p" },
    modo: "observa",
    rodadaId: "r",
    versao: 1,
    temMensagem: true,
    ordem: null,
    contexto: { agenda: null, pedidos, midias: [], agoraMs: 0, agenteId: null },
    voltaDoTime,
    aviso: () => null,
    buscar: async () => [],
    ocupados: async () => [],
    agora: 0,
  });
  return executar("chamar_pessoa", { resumo: "Quero desconto no pacote e tambem uma data", cliente_pediu: true, horario: null });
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

  describe("15.1: the provider fails", () => {
    const comFalhas = async (falhas: unknown[], extra: Partial<Parameters<typeof pensar>[0]> = {}) => {
      let vezes = 0;
      const modelo: Modelo = async () => {
        if (vezes++ < falhas.length) throw falhas[vezes - 1];
        return fala();
      };
      const r = await rodar([], { modelo, ...extra }).then((x) => x.r, (e: unknown) => e);
      return { r, vezes };
    };
    const caiu = new AgentError("o modelo respondeu com erro (503)", true);

    test("one failure is tried again and the reply goes out", async () => {
      const { r, vezes } = await comFalhas([caiu]);
      expect(vezes).toBe(2);
      expect(r).toMatchObject({ output: { messages: ["Temos sim"] } });
    });

    test("the second failure of the same message goes to the queue", async () => {
      expect(await comFalhas([caiu, caiu])).toEqual({ r: caiu, vezes: 2 });
    });

    test("an empty answer is tried again at once, and the queue still sees it as it was", async () => {
      const vazia = new AgentError("o modelo não retornou resposta (stop)", false, true);
      expect((await comFalhas([vazia])).r).toMatchObject({ output: { messages: ["Temos sim"] } });
      expect(await comFalhas([vazia, vazia])).toEqual({ r: vazia, vezes: 2 });
      expect(falhaPassageira(vazia)).toBe(false);
    });

    test("a refusal or a wrong format is not repeated", async () => {
      const formato = new AgentError("o modelo não seguiu o formato esperado");
      expect(await comFalhas([formato])).toEqual({ r: formato, vezes: 1 });
    });

    test("with no time left it is not repeated", async () => {
      let t = 0;
      expect(await comFalhas([caiu], { agora: () => (t += 21_000) })).toEqual({ r: caiu, vezes: 1 });
    });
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

  test("C02: avisaVolta appends the return sentence as the last part", async () => {
    const executar: Executar = async () => ({ estado: "feita", texto: "ok", avisaVolta: true, saida: { action: "pausar" } });
    const { r } = await rodar([pede("chamar_pessoa", PEDIDO), fala()], { executar, voltaDoTime: VOLTA });
    expect(r.output.messages).toEqual(["Temos sim", VOLTA]);
  });

  test("C02: a reply that already contains the return sentence is unchanged", async () => {
    const executar: Executar = async () => ({ estado: "feita", texto: "ok", avisaVolta: true, saida: { action: "pausar" } });
    const comVolta = fala({ messages: [`Vou verificar. ${VOLTA}`] });
    const { r } = await rodar([pede("chamar_pessoa", PEDIDO), comVolta], { executar, voltaDoTime: VOLTA });
    expect(r.output.messages).toEqual([`Vou verificar. ${VOLTA}`]);
  });

  test("C02: without voltaDoTime nothing is added", async () => {
    const executar: Executar = async () => ({ estado: "feita", texto: "ok", avisaVolta: true, saida: { action: "pausar" } });
    const { r } = await rodar([pede("chamar_pessoa", PEDIDO), fala()], { executar, voltaDoTime: null });
    expect(r.output.messages).toEqual(["Temos sim"]);
  });

  test("C16: a tool result without avisaVolta adds nothing", async () => {
    const executar: Executar = async () => ({ estado: "feita", texto: "ok", saida: { action: "pausar" } });
    const { r } = await rodar([pede("chamar_pessoa", PEDIDO), fala()], { executar, voltaDoTime: VOLTA });
    expect(r.output.messages).toEqual(["Temos sim"]);
  });

  test("D28 no interest gets the fixed line", async () => {
    const { r } = await rodar([fala({ parou_de_puxar: true, action: "pausar" })]);
    expect(r.output).toMatchObject({ messages: [AGRADECE_O_RETORNO], action: "none", parou_de_puxar: true });
  });

  // R7 prompt rules (T2-12, T2-39/T2-40, T2-51): the core rules reach the model as `nucleo.regras`.
  test("T2-12 ambiguous request becomes a short question", async () => {
    const { pedidas } = await rodar([fala()], { regras: REGRAS_DO_NUCLEO });
    expect(pedidas[0].nucleo?.regras).toContain("Se o pedido da pessoa puder significar mais de uma coisa, faça uma pergunta curta antes de agir.");
    expect(pedidas[0].nucleo?.regras).toContain("Responda a tudo o que veio nas mensagens agrupadas, não só à última.");
  });

  test("D4 so menciona se perguntado", async () => {
    const { pedidas } = await rodar([fala()], { regras: REGRAS_DO_NUCLEO });
    expect(pedidas[0].nucleo?.regras).toContain("Pedido em aberto: só fale dele se a pessoa perguntar.");
  });

  test("D14 conversa continua com pedido aberto: volta ao assunto quando o time responder", async () => {
    const { pedidas } = await rodar([fala()], { regras: REGRAS_DO_NUCLEO });
    expect(pedidas[0].nucleo?.regras).toContain("Quando o time responder, volte àquele assunto, execute o que foi decidido e avise a pessoa.");
    expect(pedidas[0].nucleo?.regras).toContain("use chamar_pessoa e siga atendendo os outros assuntos");
  });

  test("C16/C25 não repete verificar, não reabre assunto respondido e não repete preço da pessoa", async () => {
    const { pedidas } = await rodar([fala()], { regras: REGRAS_DO_NUCLEO });
    expect(pedidas[0].nucleo?.regras).toContain(
      "Não repita a cada mensagem que vai verificar com o time, nem mencione um pedido aberto se a pessoa não perguntou por ele: diga uma vez, quando ele abre; depois responda só ao que a pessoa trouxe de novo. Responda à pergunta nova com o que você já sabe, sem prometer confirmação do time. Ao atualizar um pedido, não narre o andamento dele (\"o time já está vendo\"); responda só à pergunta nova.",
    );
    expect(pedidas[0].nucleo?.regras).toContain(
      "Assunto que o time já respondeu: não abra pedido novo por ele. Se a pessoa perguntar o que ficou combinado, responda com o que o time escreveu, com as palavras do time quando forem o combinado. Se a pessoa pergunta o que ficou combinado ou o que o time disse, responda na mesma resposta com o conteúdo do histórico; não chame o time para perguntar o que já está na conversa nem diga que vai verificar.",
    );
    expect(pedidas[0].nucleo?.regras).toContain(
      "Preço que a pessoa citou e que não está nas informações da empresa: não repita o número na resposta; trate-o só como \"esse valor\". Se o valor certo está nas informações, diga o certo. Se não está, não diga que é nem que não é esse: diga que vai confirmar o valor com o time e use chamar_pessoa.",
    );
    expect(pedidas[0].nucleo?.regras).toContain(
      "Se a pessoa pediu para falar com uma pessoa do time, use chamar_pessoa com cliente_pediu true; nunca diga que já chamou alguém sem a ferramenta ter respondido.",
    );
    expect(pedidas[0].nucleo?.regras).toContain(
      "Se a pessoa pergunta como testar, começar ou usar, responda com o caminho de teste das informações da empresa (o link de teste, quando houver), sem reabrir o assunto anterior.",
    );
    expect(pedidas[0].nucleo?.regras).toContain(
      "Numa orientação do time sobre um horário segurado: se o time diz que pode, use responder_horario_segurado com decisao pode, que marca o horário já segurado; se diz que não pode, use nao_pode. Não consulte ver_horarios de novo nesse caso.",
    );
    expect(pedidas[0].nucleo?.regras).toContain(
      "Valor ou desconto que a pessoa diz ter recebido de alguém e que não está nas informações: você não pode confirmar nem negar o combinado; use chamar_pessoa com o resumo do que a pessoa disse.",
    );
  });

  test("decisões do dono (2026-12-15): pedir um horário é escolher esse horário", async () => {
    const { pedidas } = await rodar([fala()], { regras: REGRAS_DO_NUCLEO });
    expect(pedidas[0].nucleo?.regras).toContain(
      "Na agenda, pedir é escolher: quando a pessoa nomeia o horário do atendimento, ela já escolheu esse horário; se ele estiver livre, marque com marcar nesta mesma resposta, sem oferecer outros horários nem perguntar se confirma, mesmo que ela tenha perguntado se consegue.",
    );
  });

  test("decisões do dono (2026-12-22): diz o preço cadastrado, pessoa em risco recebe ajuda na hora", async () => {
    const { pedidas } = await rodar([fala()], { regras: REGRAS_DO_NUCLEO });
    const regras = pedidas[0].nucleo?.regras ?? "";
    expect(regras).not.toContain("Não cite preço");
    expect(regras).toContain("se a pessoa perguntar e o valor estiver nas informações da empresa, diga o valor na hora, sem chamar o time, a não ser que a empresa peça para não falar preço");
    expect(regras).toContain("Pessoa em risco agora vem antes de tudo");
    for (const numero of ["192", "188", "190", "180"]) expect(regras).toContain(numero);
  });

  test("C06/C17 agenda: hora exata entre as opções marca na hora; dentro da antecedência segura com chamar_pessoa", () => {
    const horas: BusinessHours = Object.fromEntries(
      ["seg", "ter", "qua", "qui", "sex", "sab", "dom"].map((d) => [d, { open: d !== "sab" && d !== "dom", from: "13:00", to: "18:00" }]),
    ) as BusinessHours;
    const texto = agendaDoNucleo({
      agora: Date.parse("2026-12-14T11:30:00-03:00"),
      daPessoa: [],
      servicos: [{ id: 1, nome: "Reunião com cliente", duracaoMin: 30 }],
      config: { ...AGENDA_PADRAO, antecedenciaMin: 120 },
      hours: horas,
    });
    expect(texto).toContain(
      "Quando a pessoa nomeia um horário para ser atendida (reunião, demonstração, ligação), mesmo perguntando se consegue (\"amanhã às 14h dá?\"), ela está pedindo aquele horário: se ver_horarios oferecer esse horário, marque-o nesta mesma resposta, antes de responder qualquer outra coisa; não pergunte se consegue nem ofereça horários vizinhos.",
    );
    expect(texto).toContain(
      "Se a pessoa pede um horário dentro da antecedência mínima, use chamar_pessoa com o horario pedido {servico, inicio} para segurar o horário até o time responder, em vez de oferecer outro horário no lugar do que ela pediu.",
    );
  });

  test("T3-15 phase 3 prompt lines: memory never outranks base or team; forget asks a person", async () => {
    const { pedidas } = await rodar([fala()], { regras: REGRAS_DO_NUCLEO });
    const regras = pedidas[0].nucleo?.regras ?? "";
    expect(regras).toContain("nunca são fonte de preço, regra ou autorização");
    expect(regras).toContain("nunca anuncie \"minha memória diz\"");
    expect(regras).toContain("retome daquele ponto sem perguntar de novo o que a pessoa já respondeu");
    expect(regras).toContain("se a busca não encontrar nada, pergunte a ela, nunca invente");
    expect(regras).toContain("use chamar_pessoa com cliente_pediu true");
  });

  test("T2-51 discount rule in the core prompt, skipped when the company prompt handles discounts", async () => {
    const { pedidas } = await rodar([fala()], { regras: REGRAS_DO_NUCLEO });
    // The skip is prompt-level (O11): when the company information already says how to treat a
    // discount request, that wins; otherwise the model never invents one and calls a person.
    expect(pedidas[0].nucleo?.regras).toContain(
      "Desconto: nunca invente um desconto nem prometa que vai ter. Se as informações da empresa não dizem como tratar pedido de desconto, use chamar_pessoa.",
    );
  });
});

describe("chamar_pessoa (C02 and C16)", () => {
  test("new request outside business hours carries avisaVolta and the fixed sentence note", async () => {
    const r = await chamarObserva([], "amanhã, quarta, às 8h");
    expect(r.estado).toBe("faria");
    expect(r.avisaVolta).toBe(true);
    expect(r.texto).toContain("A frase de quando a equipe volta já vai junto da sua resposta: não escreva o dia nem a hora da volta.");
    expect(r.texto).not.toContain("diga que a equipe volta");
  });

  test("update of an open request does not carry avisaVolta and says not to repeat", async () => {
    const r = await chamarObserva([{ id: 1, summary: "Quero desconto no pacote", motivo: null }], "amanhã, quarta, às 8h");
    expect(r.estado).toBe("faria");
    expect(r.avisaVolta).toBeFalsy();
    expect(r.texto).toContain(
      "Esse assunto já estava com o time e o pedido foi atualizado. Não repita que vai verificar; responda só ao que a pessoa trouxe de novo.",
    );
    expect(r.texto).not.toContain("A frase de quando a equipe volta já vai junto");
  });
});

describe("ver_horarios (C17)", () => {
  test("hora pedida dentro da antecedência mínima e fora das opções vem com a instrução de segurar", async () => {
    const horas: BusinessHours = Object.fromEntries(
      ["seg", "ter", "qua", "qui", "sex", "sab", "dom"].map((d) => [d, { open: d !== "sab" && d !== "dom", from: "13:00", to: "18:00" }]),
    ) as BusinessHours;
    const agora = Date.parse("2026-12-14T11:30:00-03:00");
    const executar = criarExecutar({
      d: {} as Dados,
      e: { clientId: "c", phone: "p" },
      modo: "observa",
      rodadaId: "r",
      versao: 1,
      temMensagem: true,
      ordem: null,
      contexto: {
        agenda: {
          config: { ...AGENDA_PADRAO, ativa: true, antecedenciaMin: 120, horario: horas },
          servicos: [{ id: 1, nome: "Reunião com cliente", duracaoMin: 30 }],
          daPessoa: [],
          hours: horas,
          atendimento: horas,
        },
        pedidos: [],
        midias: [],
        agoraMs: agora,
        agenteId: null,
      },
      voltaDoTime: null,
      aviso: () => null,
      buscar: async () => [],
      ocupados: async () => [],
      agora,
    });
    const r = await executar("ver_horarios", { servico: "Reunião com cliente", dia: "2026-12-14", periodo: "tarde", hora: "13:00" });
    expect(r.texto).toContain("dentro da antecedência mínima");
    expect(r.texto).toContain("segure agora com chamar_pessoa");
    expect(r.texto).toContain("sem perguntar se ela quer");
    expect(r.texto).toContain('"inicio":"2026-12-14T16:00:00.000Z"');
  });
});
