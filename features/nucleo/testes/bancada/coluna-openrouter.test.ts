// OpenRouter column (T3B-27): offline, with a fake underlying fetch and a fake `chamar` that mimics the
// fetch `runAgent` makes. The module is loaded fresh for each test, after the fake fetch is in place, so
// the wrapper installed on load captures the fake as its original fetch.
import { afterEach, describe, expect, test, vi } from "vitest";
import { normalizeOutput, type AgentOutput } from "@/lib/agent";
import type { Modelo, ParametrosDoModelo } from "../../server/pensar";

vi.mock("server-only", () => ({}));

const fetchReal = globalThis.fetch;
const MARCA_COLUNA = Symbol.for("nucleo.bancada.colunaOpenRouter");
const MARCA_PROMPTFOO = Symbol.for("nucleo.bancada.semRedeDoPromptfoo");
const CHAVE_DO_ARMAZENAMENTO = Symbol.for("nucleo.bancada.colunaOpenRouter.armazenamento");
const URL_OPENAI = "https://api.openai.com/v1/chat/completions";
const URL_OPENROUTER = "https://openrouter.ai/api/v1/chat/completions";

function limparMarcas(): void {
  const registro = globalThis as typeof globalThis & Record<symbol, unknown>;
  delete registro[MARCA_COLUNA];
  delete registro[MARCA_PROMPTFOO];
  delete registro[CHAVE_DO_ARMAZENAMENTO];
}

async function carregar(fake: typeof fetch, ordem: "coluna primeiro" | "promptfoo primeiro") {
  vi.resetModules();
  limparMarcas();
  globalThis.fetch = fake;
  if (ordem === "promptfoo primeiro") {
    await import("./sem-rede-do-promptfoo");
    return import("./coluna-openrouter");
  }
  const mod = await import("./coluna-openrouter");
  await import("./sem-rede-do-promptfoo");
  return mod;
}

afterEach(() => {
  globalThis.fetch = fetchReal;
  limparMarcas();
  vi.resetModules();
});

type ChamadaDoServidor = {
  url: string;
  autorizacao: string | null;
  corpo: Record<string, unknown> | null;
};

function urlDe(entrada: RequestInfo | URL): string {
  if (typeof entrada === "string") return entrada;
  if (entrada instanceof URL) return entrada.href;
  return entrada.url;
}

function respostaJson(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

function respostaDoModelo(custo: number | undefined): Response {
  const conteudo = { messages: ["ok"] };
  return respostaJson({
    choices: [{ message: { content: JSON.stringify(conteudo) } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, ...(custo === undefined ? {} : { cost: custo }) },
  });
}

function criarServidor(responder: (chamada: ChamadaDoServidor, indice: number) => Response | Promise<Response>) {
  const chamadas: ChamadaDoServidor[] = [];
  const buscar = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers ?? (entrada instanceof Request ? entrada.headers : undefined));
    let corpo: Record<string, unknown> | null = null;
    if (typeof init?.body === "string") {
      try {
        corpo = JSON.parse(init.body) as Record<string, unknown>;
      } catch {
        corpo = null;
      }
    }
    const chamada: ChamadaDoServidor = { url: urlDe(entrada), autorizacao: headers.get("Authorization"), corpo };
    chamadas.push(chamada);
    return responder(chamada, chamadas.length - 1);
  }) as typeof fetch;
  return { buscar, chamadas };
}

function parametros(): ParametrosDoModelo {
  return { persona: "persona de teste", history: [], message: "oi", apiKey: "chave-original" };
}

function criarChamarFake(pedidos: { model?: string; apiKey: string }[], vezesNoTurno = 1): Modelo {
  return async (p) => {
    pedidos.push({ model: p.model, apiKey: p.apiKey });
    let saida = normalizeOutput({ messages: ["ok"] });
    for (let i = 0; i < vezesNoTurno; i++) {
      const res = await globalThis.fetch(URL_OPENAI, {
        method: "POST",
        headers: { Authorization: `Bearer ${p.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: p.model, messages: [{ role: "user", content: p.message ?? "" }] }),
      });
      if (!res.ok) throw new Error(`o modelo respondeu com erro (${res.status})`);
      const dados = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const conteudo = dados.choices?.[0]?.message?.content ?? "{}";
      saida = normalizeOutput(JSON.parse(conteudo) as Partial<AgentOutput>);
    }
    return {
      output: saida,
      usage: { inputTokens: 10, outputTokens: 5, cachedInputTokens: null },
      model: p.model ?? "",
    };
  };
}

describe("coluna OpenRouter (T3B-27)", () => {
  test("redirect changes URL, key and model, adds provider, only inside the scope", async () => {
    const servidor = criarServidor(() => respostaDoModelo(0.01));
    const mod = await carregar(servidor.buscar, "coluna primeiro");
    const pedidos: { model?: string; apiKey: string }[] = [];
    const coluna = mod.criarColuna({ modelo: "vendor/modelo-a", chave: "chave-openrouter", chamar: criarChamarFake(pedidos) });

    await coluna.modelo(parametros());

    expect(pedidos).toEqual([{ model: "vendor/modelo-a", apiKey: "chave-openrouter" }]);
    expect(servidor.chamadas).toHaveLength(1);
    expect(servidor.chamadas[0]?.url).toBe(URL_OPENROUTER);
    expect(servidor.chamadas[0]?.autorizacao).toBe("Bearer chave-openrouter");
    expect(servidor.chamadas[0]?.corpo?.model).toBe("vendor/modelo-a");
    expect(servidor.chamadas[0]?.corpo?.provider).toEqual({ require_parameters: true, data_collection: "deny", zdr: true });
    expect(coluna.custo()).toBeCloseTo(0.01);

    // Outside the scope the original fetch receives the OpenAI call unchanged and nothing is charged.
    await globalThis.fetch(URL_OPENAI, {
      method: "POST",
      headers: { Authorization: "Bearer chave-original", "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-x", messages: [] }),
    });
    expect(servidor.chamadas[1]?.url).toBe(URL_OPENAI);
    expect(servidor.chamadas[1]?.autorizacao).toBe("Bearer chave-original");
    expect(servidor.chamadas[1]?.corpo).toEqual({ model: "gpt-x", messages: [] });
    expect(coluna.custo()).toBeCloseTo(0.01);
  });

  test("a model that does not declare parallel_tool_calls gets the body without it", async () => {
    const servidor = criarServidor(() => respostaDoModelo(0.001));
    const { criarColuna } = await carregar(servidor.buscar, "coluna primeiro");
    const chamar: Modelo = async (p) => {
      await globalThis.fetch(URL_OPENAI, { method: "POST", body: JSON.stringify({ model: p.model, parallel_tool_calls: false }) });
      return { output: normalizeOutput({ messages: ["ok"] }), usage: null, model: "" };
    };
    await criarColuna({ modelo: "a/b", chave: "k", semParalelas: true, chamar }).modelo(parametros());
    await criarColuna({ modelo: "a/b", chave: "k", chamar }).modelo(parametros());
    expect(servidor.chamadas.map((c) => "parallel_tool_calls" in (c.corpo ?? {}))).toEqual([false, true]);
  });

  test("two columns running at the same time keep separate costs", async () => {
    const servidor = criarServidor(async (chamada) => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      const modelo = String(chamada.corpo?.model ?? "");
      return respostaDoModelo(modelo.endsWith("/a") ? 0.011 : 0.022);
    });
    const mod = await carregar(servidor.buscar, "promptfoo primeiro");
    const pedidos: { model?: string; apiKey: string }[] = [];
    const chamar = criarChamarFake(pedidos);
    const colunaA = mod.criarColuna({ modelo: "vendor/a", chave: "chave-a", chamar });
    const colunaB = mod.criarColuna({ modelo: "vendor/b", chave: "chave-b", chamar });

    await Promise.all([colunaA.modelo(parametros()), colunaB.modelo(parametros())]);

    expect(colunaA.custo()).toBeCloseTo(0.011);
    expect(colunaB.custo()).toBeCloseTo(0.022);
    expect(servidor.chamadas.map((c) => c.url)).toEqual([URL_OPENROUTER, URL_OPENROUTER]);
    expect(servidor.chamadas.map((c) => c.autorizacao).sort()).toEqual(["Bearer chave-a", "Bearer chave-b"]);
  });

  test("two model calls in one turn sum in the column cost", async () => {
    const custos = [0.003, 0.004];
    const servidor = criarServidor((_chamada, indice) => respostaDoModelo(custos[indice] ?? 0));
    const mod = await carregar(servidor.buscar, "coluna primeiro");
    const pedidos: { model?: string; apiKey: string }[] = [];
    const coluna = mod.criarColuna({ modelo: "vendor/modelo-a", chave: "chave-openrouter", chamar: criarChamarFake(pedidos, 2) });

    await coluna.modelo(parametros());

    expect(servidor.chamadas).toHaveLength(2);
    expect(coluna.custo()).toBeCloseTo(0.007);
  });

  test("a response without usage.cost throws from the port and charges nothing", async () => {
    const servidor = criarServidor(() => respostaDoModelo(undefined));
    const mod = await carregar(servidor.buscar, "coluna primeiro");
    const pedidos: { model?: string; apiKey: string }[] = [];
    const coluna = mod.criarColuna({ modelo: "vendor/modelo-a", chave: "chave-openrouter", chamar: criarChamarFake(pedidos) });

    await expect(coluna.modelo(parametros())).rejects.toThrow(/custo/);
    await expect(coluna.modelo(parametros())).rejects.toThrow(/OpenRouter/);
    expect(coluna.custo()).toBe(0);
  });

  test("an HTTP error response costs nothing and is returned as is", async () => {
    const servidor = criarServidor(() => respostaJson({ error: "boom" }, 500));
    const mod = await carregar(servidor.buscar, "coluna primeiro");
    const pedidos: { model?: string; apiKey: string }[] = [];
    const coluna = mod.criarColuna({ modelo: "vendor/modelo-a", chave: "chave-openrouter", chamar: criarChamarFake(pedidos) });

    await expect(coluna.modelo(parametros())).rejects.toThrow(/500/);
    expect(coluna.custo()).toBe(0);
    expect(servidor.chamadas[0]?.url).toBe(URL_OPENROUTER);
  });

  for (const ordem of ["coluna primeiro", "promptfoo primeiro"] as const) {
    test(`the promptfoo guard still answers locally when ${ordem} loads first`, async () => {
      const servidor = criarServidor(() => respostaDoModelo(0.005));
      const mod = await carregar(servidor.buscar, ordem);

      const r = await globalThis.fetch("https://r.promptfoo.app/evento", { method: "POST", body: "{}" });
      expect(r.status).toBe(204);
      expect(servidor.chamadas.filter((c) => c.url.includes("promptfoo"))).toEqual([]);

      const pedidos: { model?: string; apiKey: string }[] = [];
      const coluna = mod.criarColuna({ modelo: "vendor/modelo-a", chave: "chave-openrouter", chamar: criarChamarFake(pedidos) });
      await coluna.modelo(parametros());
      expect(servidor.chamadas.map((c) => c.url)).toEqual([URL_OPENROUTER]);
      expect(coluna.custo()).toBeCloseTo(0.005);
    });
  }

  test("conferirModelo: unknown id, missing parameters named, and the supported case", async () => {
    const servidor = criarServidor(() => respostaDoModelo(0));
    const mod = await carregar(servidor.buscar, "coluna primeiro");
    const lista = [
      { id: "vendor/boa", supported_parameters: ["tools", "structured_outputs", "tool_choice"] },
      { id: "vendor/fraca", supported_parameters: ["tools"] },
    ];

    expect(mod.conferirModelo("vendor/boa", lista).id).toBe("vendor/boa");
    expect(mod.conferirModelo("vendor/boa", { data: lista }).id).toBe("vendor/boa");
    expect(() => mod.conferirModelo("vendor/inexistente", lista)).toThrow(/vendor\/inexistente/);
    expect(() => mod.conferirModelo("vendor/fraca", lista)).toThrow(/não suportado/);
    expect(() => mod.conferirModelo("vendor/fraca", lista)).toThrow(/structured_outputs/);
    expect(() => mod.conferirModelo("vendor/fraca", lista)).toThrow(/tool_choice/);
  });

  test("lerListaDeModelos: validated GET of the model list, HTTP error and bad shape", async () => {
    const servidor = criarServidor(() => respostaDoModelo(0));
    const mod = await carregar(servidor.buscar, "coluna primeiro");
    const urls: string[] = [];
    const buscar = (async (entrada: RequestInfo | URL) => {
      urls.push(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url);
      return respostaJson({
        data: [
          { id: "vendor/boa", supported_parameters: ["tools", "structured_outputs", "tool_choice"], extra: 1 },
          { id: "vendor/sem-lista" },
        ],
      });
    }) as typeof fetch;

    await expect(mod.lerListaDeModelos(buscar)).resolves.toEqual([
      { id: "vendor/boa", supported_parameters: ["tools", "structured_outputs", "tool_choice"] },
      { id: "vendor/sem-lista", supported_parameters: [] },
    ]);
    expect(urls).toEqual(["https://openrouter.ai/api/v1/models"]);

    const buscarErro = (async () => respostaJson({ erro: "x" }, 503)) as typeof fetch;
    await expect(mod.lerListaDeModelos(buscarErro)).rejects.toThrow(/503/);

    const buscarRuim = (async () => respostaJson({ foo: 1 })) as typeof fetch;
    await expect(mod.lerListaDeModelos(buscarRuim)).rejects.toThrow(/formato inesperado/);
  });
});
