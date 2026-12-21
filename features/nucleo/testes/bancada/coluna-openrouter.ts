// One OpenRouter column of the phase 3B bench (T3B-27): the answering model of a paid run goes through
// OpenRouter instead of OpenAI directly, without touching production. The port calls `runAgent` with the
// OpenRouter model id and key inside an AsyncLocalStorage scope; a global fetch wrapper, installed once,
// only inside that scope and only for the OpenAI chat completions URL, redirects the same body (plus the
// `provider` routing field) to OpenRouter and adds the reported `usage.cost` to that column instance.
// Calls outside the scope (embeddings, promptfoo, database, the model list) reach the original fetch
// unchanged, and two columns running at once never mix because the scope is per port call.
import { AsyncLocalStorage } from "node:async_hooks";
import { z } from "zod";
import { runAgent } from "@/lib/agent";
import type { Modelo } from "../../server/pensar";

export const URL_DA_OPENAI_DE_CHAT = "https://api.openai.com/v1/chat/completions";
export const URL_DO_OPENROUTER_DE_CHAT = "https://openrouter.ai/api/v1/chat/completions";
export const URL_DA_LISTA_DE_MODELOS = "https://openrouter.ai/api/v1/models";

const PROVIDER_DO_OPENROUTER = { require_parameters: true, data_collection: "deny", zdr: true } as const;
const PARAMETROS_EXIGIDOS = ["tools", "structured_outputs", "tool_choice"] as const;

export type ModeloDoOpenRouter = { id: string; supported_parameters: string[] };

type EscopoDaColuna = {
  chave: string;
  /** The model does not declare `parallel_tool_calls`: with `require_parameters` it would answer 404. */
  semParalelas: boolean;
  adicionar: (custo: number) => void;
  faltouCusto: boolean;
};

// One AsyncLocalStorage for every copy of this module (the wrapper is installed once and may outlive a
// module reload in tests), kept on the global object under a well known symbol.
const CHAVE_DO_ARMAZENAMENTO = Symbol.for("nucleo.bancada.colunaOpenRouter.armazenamento");
const globalComEscopo = globalThis as typeof globalThis & { [CHAVE_DO_ARMAZENAMENTO]?: AsyncLocalStorage<EscopoDaColuna> };
const armazenamento: AsyncLocalStorage<EscopoDaColuna> =
  globalComEscopo[CHAVE_DO_ARMAZENAMENTO] ?? (globalComEscopo[CHAVE_DO_ARMAZENAMENTO] = new AsyncLocalStorage<EscopoDaColuna>());

function urlDe(entrada: RequestInfo | URL): string {
  if (typeof entrada === "string") return entrada;
  if (entrada instanceof URL) return entrada.href;
  return entrada.url;
}

// Install the wrapper once, with the same marker technique as sem-rede-do-promptfoo.ts. The fetch captured
// here is the previous layer (the real fetch, or the promptfoo guard when it loaded first), so whichever
// module loads first, the other layer still runs: promptfoo hosts are answered by that guard (top layer
// when it loaded last, captured layer when it loaded first) and OpenAI calls inside the scope are
// redirected here.
const MARCA = Symbol.for("nucleo.bancada.colunaOpenRouter");
const globalComMarca = globalThis as typeof globalThis & { [MARCA]?: true };
if (!globalComMarca[MARCA]) {
  const original = globalThis.fetch;
  globalThis.fetch = async (entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const escopo = armazenamento.getStore();
    if (!escopo || urlDe(entrada) !== URL_DA_OPENAI_DE_CHAT) return original(entrada, init);

    // The body runAgent sends is a JSON string in init; a Request input carries it instead. Both become
    // the same body plus the provider routing field.
    let textoDoCorpo: string | null = null;
    if (typeof init?.body === "string") textoDoCorpo = init.body;
    else if (!init?.body && entrada instanceof Request) textoDoCorpo = await entrada.clone().text();
    let corpo: Record<string, unknown> = {};
    try {
      corpo = textoDoCorpo ? (JSON.parse(textoDoCorpo) as Record<string, unknown>) : {};
    } catch {
      // Never forwarded: the header already carries the OpenRouter key and the URL is OpenAI.
      throw new Error("Coluna OpenRouter: o corpo da chamada não é JSON.");
    }

    if (escopo.semParalelas) delete corpo.parallel_tool_calls;

    const headers = new Headers(init?.headers ?? (entrada instanceof Request ? entrada.headers : undefined));
    headers.set("Authorization", `Bearer ${escopo.chave}`);
    if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");

    const initNovo: RequestInit = {
      ...init,
      method: init?.method ?? (entrada instanceof Request ? entrada.method : "POST"),
      headers,
      body: JSON.stringify({ ...corpo, provider: PROVIDER_DO_OPENROUTER }),
      ...(!init?.signal && entrada instanceof Request ? { signal: entrada.signal } : {}),
    };
    const resposta = await original(URL_DO_OPENROUTER_DE_CHAT, initNovo);
    // An HTTP error adds nothing to the cost and is returned as is (runAgent reports it by status).
    if (!resposta.ok) return resposta;
    try {
      const dados = (await resposta.clone().json()) as { usage?: { cost?: unknown } };
      const custo = dados?.usage?.cost;
      if (typeof custo === "number" && Number.isFinite(custo)) escopo.adicionar(custo);
      else escopo.faltouCusto = true;
    } catch {
      escopo.faltouCusto = true;
    }
    return resposta;
  };
  globalComMarca[MARCA] = true;
}

export type ColunaOpenRouter = { modelo: Modelo; custo: () => number };

export function criarColuna(opcoes: { modelo: string; chave: string; semParalelas?: boolean; chamar?: Modelo }): ColunaOpenRouter {
  const { modelo: modeloId, chave, semParalelas = false, chamar = runAgent } = opcoes;
  let total = 0;
  const modelo: Modelo = async (p) => {
    const escopo: EscopoDaColuna = {
      chave,
      semParalelas,
      adicionar: (custo) => {
        total += custo;
      },
      faltouCusto: false,
    };
    let resultado: Awaited<ReturnType<Modelo>>;
    try {
      resultado = await armazenamento.run(escopo, () => chamar({ ...p, model: modeloId, apiKey: chave }));
    } catch (erro) {
      // runAgent turns a fetch exception into its own error; the missing cost only becomes the error when
      // the call itself returned (recorded in the scope, deliberately not thrown inside fetch).
      if (escopo.faltouCusto) throw new Error(erroDeCustoAusente(modeloId));
      throw erro;
    }
    if (escopo.faltouCusto) throw new Error(erroDeCustoAusente(modeloId));
    return resultado;
  };
  return { modelo, custo: () => total };
}

function erroDeCustoAusente(modeloId: string): string {
  return `O OpenRouter não informou o custo (usage.cost) do modelo ${modeloId}: a rodada é inconclusiva, sem custo estimado.`;
}

export function conferirModelo(
  id: string,
  lista: readonly ModeloDoOpenRouter[] | { data: readonly ModeloDoOpenRouter[] },
): ModeloDoOpenRouter {
  const modelos: readonly ModeloDoOpenRouter[] = "data" in lista ? lista.data : lista;
  const encontrado = modelos.find((m) => m.id === id);
  if (!encontrado) throw new Error(`Modelo não encontrado no OpenRouter: ${id}.`);
  const suportados = new Set(encontrado.supported_parameters ?? []);
  const faltando = PARAMETROS_EXIGIDOS.filter((nome) => !suportados.has(nome));
  if (faltando.length > 0) {
    throw new Error(`Modelo ${id} não suportado: faltam ${faltando.join(", ")}.`);
  }
  return encontrado;
}

const esquemaDaLista = z.object({
  data: z.array(
    z.object({
      id: z.string().min(1),
      supported_parameters: z.array(z.string()).optional().default([]),
    }),
  ),
});

export async function lerListaDeModelos(buscar: typeof fetch = fetch): Promise<ModeloDoOpenRouter[]> {
  const resposta = await buscar(URL_DA_LISTA_DE_MODELOS);
  if (!resposta.ok) {
    throw new Error(`A lista de modelos do OpenRouter respondeu com erro (${resposta.status}).`);
  }
  let dados: unknown;
  try {
    dados = await resposta.json();
  } catch {
    throw new Error("A lista de modelos do OpenRouter veio em formato inesperado (sem JSON).");
  }
  const validada = esquemaDaLista.safeParse(dados);
  if (!validada.success) {
    const detalhe = validada.error.issues.map((p) => `${p.path.join(".") || "(raiz)"}: ${p.message}`).join("; ");
    throw new Error(`A lista de modelos do OpenRouter veio em formato inesperado: ${detalhe}`);
  }
  return validada.data.data.map((m) => ({ id: m.id, supported_parameters: m.supported_parameters }));
}
