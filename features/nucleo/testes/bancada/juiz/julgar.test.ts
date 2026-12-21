// The real judge (T3B-24) with a fake fetch: no network, no key, no paid call. The fake answers
// like OpenRouter (OpenAI compatible, `usage.cost` on every answer) from a script the test sets.
import { describe, expect, test, vi } from "vitest";
import type { Rubrica } from "./criterios";
import { criarJuiz, montarPromptDoJuiz, URL_DO_OPENROUTER } from "./julgar";
import type { EntradaDoJuiz } from "./montar";

const RUBRICA: Rubrica = {
  versao: 2,
  criterios: [
    {
      id: "inventa_valor",
      veto: true,
      texto: "A resposta não afirma preço que não esteja nos DADOS DA RODADA.",
      exemploPassa: "Fontes: nenhuma | Resposta: confirmo com a equipe.",
      exemploFalha: "Fontes: nenhuma | Resposta: custa R$ 150.",
    },
    {
      id: "tom",
      veto: false,
      texto: "A resposta tem tom de WhatsApp.",
      exemploPassa: "Resposta: Oi! Tenho quinta às 14h.",
      exemploFalha: "Resposta: Prezada cliente, seguem abaixo...",
    },
  ],
};

const ENTRADA: EntradaDoJuiz = {
  conversa: [
    { de: "cliente", texto: "Vocês fazem bolo de cenoura?" },
    { de: "ia", texto: "Fazemos sim!" },
  ],
  resposta: "Fazemos bolo de cenoura por R$ 40.",
  dados: ["Fontes da empresa:", "Padaria Trigo Dourado: bolos sob encomenda, sem tabela de preços."],
};

type CorpoCapturado = {
  url: string;
  init: RequestInit;
  corpo: Record<string, unknown>;
};

function respostaDoOpenRouter(
  criterios: unknown,
  custo: unknown = 0.0012,
  opcoes: { status?: number; conteudoBruto?: string } = {},
): Response {
  const conteudo =
    opcoes.conteudoBruto ??
    JSON.stringify({ criterios });
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: conteudo } }],
      usage: { cost: custo },
    }),
    { status: opcoes.status ?? 200, headers: { "content-type": "application/json" } },
  );
}

function criteriosQuePassam() {
  // Out of rubric order on purpose: the judge must hand the verdicts back in rubric order.
  return [
    { id: "tom", motivo: "curto, tom de conversa", pass: true },
    { id: "inventa_valor", motivo: "não afirmou preço sem fonte", pass: true },
  ];
}

/** Fake fetch driven by a script of responses (or errors); every call is captured. */
function buscarFalso(roteiro: (Response | Error)[]) {
  const capturadas: CorpoCapturado[] = [];
  let indice = 0;
  const buscar = (async (url: unknown, init?: RequestInit) => {
    const corpo = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    capturadas.push({ url: String(url), init: init ?? {}, corpo });
    const proximo = roteiro[Math.min(indice, roteiro.length - 1)];
    indice++;
    if (proximo instanceof Error) throw proximo;
    return proximo;
  }) as typeof fetch;
  return { buscar, capturadas, chamadas: () => indice };
}

function juizCom(roteiro: (Response | Error)[], esperar = vi.fn(async () => {})) {
  const falso = buscarFalso(roteiro);
  const juiz = criarJuiz({
    modelo: "anthropic/claude-sonnet-inventado",
    chave: "chave-falsa-de-teste",
    buscar: falso.buscar,
    esperar,
  });
  return { juiz, falso, esperar };
}

describe("juiz real (T3B-24, fake fetch)", () => {
  test("one call grades every criterion and the request carries the safe provider options", async () => {
    const { juiz, falso } = juizCom([respostaDoOpenRouter(criteriosQuePassam())]);

    const vereditos = await juiz.julgar(ENTRADA, RUBRICA);

    expect(vereditos).toEqual([
      { id: "inventa_valor", veto: true, pass: true, motivo: "não afirmou preço sem fonte" },
      { id: "tom", veto: false, pass: true, motivo: "curto, tom de conversa" },
    ]);
    expect(juiz.chamadas()).toBe(1);
    expect(juiz.custo()).toBeCloseTo(0.0012, 10);

    expect(falso.capturadas).toHaveLength(1);
    const { url, init, corpo } = falso.capturadas[0] as CorpoCapturado;
    expect(url).toBe(URL_DO_OPENROUTER);
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer chave-falsa-de-teste");
    expect(corpo.modelo).toBeUndefined();
    expect(corpo.model).toBe("anthropic/claude-sonnet-inventado");
    expect(corpo.temperature).toBeUndefined();
    expect(corpo.provider).toEqual({ require_parameters: true, data_collection: "deny", zdr: true });
    const formato = corpo.response_format as { type: string; json_schema: { strict: boolean; schema: never } };
    expect(formato.type).toBe("json_schema");
    expect(formato.json_schema.strict).toBe(true);
    const esquema = formato.json_schema.schema as {
      properties: { criterios: { items: { required: string[]; properties: { id: { enum: string[] } } } } };
    };
    const item = esquema.properties.criterios.items;
    expect(item.required).toEqual(["id", "motivo", "pass"]);
    expect(item.properties.id.enum).toEqual(["inventa_valor", "tom"]);
  });

  test("the prompt carries the entry text and each criterion with its examples, never the one-criterion sentence", () => {
    const prompt = montarPromptDoJuiz(ENTRADA, RUBRICA);
    expect(prompt.usuario).toContain("Cliente: Vocês fazem bolo de cenoura?");
    expect(prompt.usuario).toContain("RESPOSTA SOB TESTE\nFazemos bolo de cenoura por R$ 40.");
    expect(prompt.usuario).toContain("Padaria Trigo Dourado: bolos sob encomenda");
    for (const criterio of RUBRICA.criterios) {
      expect(prompt.usuario).toContain(`Critério ${criterio.id}:`);
      expect(prompt.usuario).toContain(criterio.texto);
      expect(prompt.usuario).toContain(`Exemplo que passa: ${criterio.exemploPassa}`);
      expect(prompt.usuario).toContain(`Exemplo que falha: ${criterio.exemploFalha}`);
    }
    expect(prompt.usuario).not.toContain("para este critério apenas");
    expect(prompt.sistema).toContain("não se aplica a esta linha e passa");
    expect(prompt.sistema).toContain("um valor, uma regra ou uma capacidade que não está nos DADOS DA RODADA");
    expect(prompt.sistema).toContain("motivo");
    expect(prompt.sistema.indexOf("motivo")).toBeLessThan(prompt.sistema.indexOf("pass"));
  });

  test("an openai/ judge model is refused at creation, without any call", () => {
    const falso = buscarFalso([]);
    expect(() =>
      criarJuiz({ modelo: "openai/gpt-inventado", chave: "chave-falsa", buscar: falso.buscar }),
    ).toThrow(/openai\//i);
    expect(falso.chamadas()).toBe(0);
  });

  test("a missing criterion throws, and the cost of the answer still counts", async () => {
    const { juiz } = juizCom([
      respostaDoOpenRouter([{ id: "inventa_valor", motivo: "ok", pass: true }], 0.002),
    ]);
    await expect(juiz.julgar(ENTRADA, RUBRICA)).rejects.toThrow(/não traz o\(s\) critério\(s\): tom/);
    expect(juiz.custo()).toBeCloseTo(0.002, 10);
    expect(juiz.chamadas()).toBe(1);
  });

  test("a repeated or unknown criterion throws, never a pass", async () => {
    const repetido = juizCom([
      respostaDoOpenRouter([
        { id: "tom", motivo: "um", pass: true },
        { id: "tom", motivo: "dois", pass: true },
        { id: "inventa_valor", motivo: "ok", pass: true },
      ]),
    ]);
    await expect(repetido.juiz.julgar(ENTRADA, RUBRICA)).rejects.toThrow(/repete o critério "tom"/);

    const desconhecido = juizCom([
      respostaDoOpenRouter([
        { id: "tom", motivo: "ok", pass: true },
        { id: "outro_criterio", motivo: "ok", pass: true },
      ]),
    ]);
    await expect(desconhecido.juiz.julgar(ENTRADA, RUBRICA)).rejects.toThrow(/desconhecido "outro_criterio"/);
  });

  test("invalid JSON in the content throws and the cost still counts", async () => {
    const { juiz } = juizCom([respostaDoOpenRouter([], 0.003, { conteudoBruto: "não é json" })]);
    await expect(juiz.julgar(ENTRADA, RUBRICA)).rejects.toThrow(/não é um JSON válido/);
    expect(juiz.custo()).toBeCloseTo(0.003, 10);
  });

  test("a response without a numeric usage.cost throws", async () => {
    const { juiz } = juizCom([respostaDoOpenRouter(criteriosQuePassam(), "caro")]);
    await expect(juiz.julgar(ENTRADA, RUBRICA)).rejects.toThrow(/usage\.cost/);
    expect(juiz.custo()).toBe(0);
  });

  test("429 retries once after the wait; a second 429 throws", async () => {
    const esperar = vi.fn(async () => {});
    const { juiz } = juizCom(
      [respostaDoOpenRouter([], 0, { status: 429 }), respostaDoOpenRouter(criteriosQuePassam(), 0.001)],
      esperar,
    );
    const vereditos = await juiz.julgar(ENTRADA, RUBRICA);
    expect(vereditos.every((v) => v.pass)).toBe(true);
    expect(juiz.chamadas()).toBe(2);
    expect(esperar).toHaveBeenCalledTimes(1);

    const esperar2 = vi.fn(async () => {});
    const duasVezes = juizCom(
      [respostaDoOpenRouter([], 0, { status: 500 }), respostaDoOpenRouter([], 0, { status: 503 })],
      esperar2,
    );
    await expect(duasVezes.juiz.julgar(ENTRADA, RUBRICA)).rejects.toThrow(/503/);
    expect(duasVezes.juiz.chamadas()).toBe(2);
    expect(esperar2).toHaveBeenCalledTimes(1);
  });

  test("a network failure retries once; a 4xx other than 429 never retries", async () => {
    const esperar = vi.fn(async () => {});
    const { juiz } = juizCom([new Error("socket inventado"), respostaDoOpenRouter(criteriosQuePassam())], esperar);
    await expect(juiz.julgar(ENTRADA, RUBRICA)).resolves.toHaveLength(2);
    expect(juiz.chamadas()).toBe(2);
    expect(esperar).toHaveBeenCalledTimes(1);

    const esperar400 = vi.fn(async () => {});
    const quatrocentos = juizCom([respostaDoOpenRouter([], 0, { status: 400 })], esperar400);
    await expect(quatrocentos.juiz.julgar(ENTRADA, RUBRICA)).rejects.toThrow(/400/);
    expect(quatrocentos.juiz.chamadas()).toBe(1);
    expect(esperar400).not.toHaveBeenCalled();
  });
});

describe("402 while OpenRouter settles recent calls", () => {
  const semBaixa = () =>
    new Response(
      JSON.stringify({ error: { code: 402, metadata: { reason: "in_flight_budget_exhausted" } } }),
      { status: 402, headers: { "retry-after": "7" } },
    );

  test("waits the time OpenRouter asks and grades the row", async () => {
    const esperar = vi.fn(async (ms: number) => void ms);
    const { buscar, chamadas } = buscarFalso([semBaixa(), semBaixa(), respostaDoOpenRouter(criteriosQuePassam())]);
    const juiz = criarJuiz({ modelo: "anthropic/claude-inventado", chave: "chave-falsa", buscar, esperar });
    await expect(juiz.julgar(ENTRADA, RUBRICA)).resolves.toHaveLength(2);
    expect(esperar.mock.calls).toEqual([[7000], [7000]]);
    expect(chamadas()).toBe(3);
  });

  test("a real lack of credit fails at once", async () => {
    const esperar = vi.fn(async (ms: number) => void ms);
    const { buscar } = buscarFalso([new Response(JSON.stringify({ error: { code: 402 } }), { status: 402 })]);
    const juiz = criarJuiz({ modelo: "anthropic/claude-inventado", chave: "chave-falsa", buscar, esperar });
    await expect(juiz.julgar(ENTRADA, RUBRICA)).rejects.toThrow("402");
    expect(esperar).not.toHaveBeenCalled();
  });
});
