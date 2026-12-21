// The real bench judge (T3B-24): ONE OpenRouter call per labeled row grades every rubric criterion
// at once, with `usage.cost` counted on every answer. No OpenAI judge model: the core answers with
// OpenAI, so a model id starting with `openai/` is refused here. Tests use a fake fetch, offline.
import type { Julgar } from "./calibrar";
import type { VereditoDoJuiz } from "./combinar";
import type { Rubrica } from "./criterios";
import { textoParaOJuiz, type EntradaDoJuiz } from "./montar";

export const URL_DO_OPENROUTER = "https://openrouter.ai/api/v1/chat/completions";

// OpenRouter reserves credit for the whole allowed answer: without this ceiling, parallel calls
// reserve the model maximum each and come back as 402 with credit still in the account.
const MAX_TOKENS_DA_RESPOSTA = 8_000;

/** Waits allowed per row while OpenRouter settles recent calls (402 `in_flight_budget_exhausted`). */
const ESPERAS_POR_SALDO = 4;
const ESPERA_PADRAO_POR_SALDO_MS = 120_000;

export type OpcoesDoJuiz = {
  modelo: string;
  chave: string;
  buscar?: typeof fetch;
  timeoutMs?: number;
  /** Wait before the single retry, injectable so tests never sleep. */
  esperaMs?: number;
  esperar?: (ms: number) => Promise<void>;
};

const dormirPadrao = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function mensagemDe(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

/**
 * The prompt of one grading call: `textoParaOJuiz(entrada)` plus, per criterion, its id, text and
 * examples. The last sentence of `textoDoCriterio` asks for one criterion only, so it is not reused:
 * here every criterion is graded in the same answer.
 */
export function montarPromptDoJuiz(
  entrada: EntradaDoJuiz,
  rubrica: Rubrica,
): { sistema: string; usuario: string } {
  const sistema = [
    "Você é o juiz de uma bancada de testes. Avalie a resposta sob teste contra TODOS os critérios listados, um por um.",
    "Para cada critério, escreva primeiro o motivo (o campo motivo) e só então o veredito (o campo pass): pass true quando a resposta passa no critério, pass false quando falha.",
    "Critério que depende dos DADOS DA RODADA: se os dados não mencionam o assunto do critério, o critério não se aplica a esta linha e passa (pass true). Se a resposta afirma um valor, uma regra ou uma capacidade que não está nos DADOS DA RODADA, esse critério correspondente falha (pass false).",
    "Responda somente com o JSON pedido, sem texto fora dele.",
  ].join("\n");
  const blocos = rubrica.criterios.map(
    (criterio) =>
      `Critério ${criterio.id}:\n${criterio.texto}\nExemplo que passa: ${criterio.exemploPassa}\nExemplo que falha: ${criterio.exemploFalha}`,
  );
  const usuario = [textoParaOJuiz(entrada), `CRITÉRIOS\n${blocos.join("\n\n")}`].join("\n\n");
  return { sistema, usuario };
}

function esquemaDaResposta(rubrica: Rubrica) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["criterios"],
    properties: {
      criterios: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          // The reason comes before the verdict in the schema as well as in the instruction.
          required: ["id", "motivo", "pass"],
          properties: {
            id: { type: "string", enum: rubrica.criterios.map((criterio) => criterio.id) },
            motivo: { type: "string" },
            pass: { type: "boolean" },
          },
        },
      },
    },
  };
}

/** The wait asked by a 402 that only means "recent calls not settled yet"; null for a real lack of credit. */
function esperaPorSaldoMs(corpo: unknown, cabecalho: string | null): number | null {
  const metadados = (corpo as { error?: { metadata?: { reason?: unknown } } } | null)?.error?.metadata;
  if (metadados?.reason !== "in_flight_budget_exhausted") return null;
  const segundos = Number(cabecalho);
  return cabecalho !== null && Number.isFinite(segundos) && segundos > 0
    ? Math.min(segundos * 1000, ESPERA_PADRAO_POR_SALDO_MS)
    : ESPERA_PADRAO_POR_SALDO_MS;
}

function custoDeUso(corpo: unknown): number | null {
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) return null;
  const uso = (corpo as { usage?: unknown }).usage;
  if (!uso || typeof uso !== "object" || Array.isArray(uso)) return null;
  const custo = (uso as { cost?: unknown }).cost;
  return typeof custo === "number" && Number.isFinite(custo) ? custo : null;
}

function vereditosDaResposta(conteudo: unknown, rubrica: Rubrica): VereditoDoJuiz[] {
  let dado: unknown = conteudo;
  if (typeof conteudo === "string") {
    try {
      dado = JSON.parse(conteudo);
    } catch (erro) {
      throw new Error(`A resposta do juiz não é um JSON válido: ${mensagemDe(erro)}`);
    }
  }
  if (!dado || typeof dado !== "object" || Array.isArray(dado)) {
    throw new Error("A resposta do juiz não é um objeto JSON válido.");
  }
  const criterios = (dado as { criterios?: unknown }).criterios;
  if (!Array.isArray(criterios)) {
    throw new Error("A resposta do juiz não traz a lista de critérios.");
  }
  const porRubrica = new Map(rubrica.criterios.map((criterio) => [criterio.id, criterio]));
  const porId = new Map<string, { motivo: string; pass: boolean }>();
  for (const item of criterios) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error("A resposta do juiz traz um critério inválido.");
    }
    const { id, motivo, pass } = item as { id?: unknown; motivo?: unknown; pass?: unknown };
    if (typeof id !== "string" || typeof motivo !== "string" || typeof pass !== "boolean") {
      throw new Error("A resposta do juiz traz um critério sem id, motivo e pass válidos.");
    }
    if (!porRubrica.has(id)) {
      throw new Error(`A resposta do juiz traz o critério desconhecido "${id}".`);
    }
    if (porId.has(id)) {
      throw new Error(`A resposta do juiz repete o critério "${id}".`);
    }
    porId.set(id, { motivo, pass });
  }
  const faltantes = rubrica.criterios.filter((criterio) => !porId.has(criterio.id)).map((c) => c.id);
  if (faltantes.length > 0) {
    throw new Error(`A resposta do juiz não traz o(s) critério(s): ${faltantes.join(", ")}.`);
  }
  return rubrica.criterios.map((criterio) => {
    const veredito = porId.get(criterio.id) as { motivo: string; pass: boolean };
    return { id: criterio.id, veto: criterio.veto, pass: veredito.pass, motivo: veredito.motivo };
  });
}

export function criarJuiz(opcoes: OpcoesDoJuiz): { julgar: Julgar; custo: () => number; chamadas: () => number } {
  const modelo = opcoes.modelo.trim();
  if (modelo === "") {
    throw new Error("O juiz precisa de um modelo: informe o id do modelo em --juizes.");
  }
  if (modelo.toLowerCase().startsWith("openai/")) {
    throw new Error(
      "Modelo de juiz recusado: ids openai/ não são aceitos porque o núcleo responde com um modelo OpenAI.",
    );
  }
  if (opcoes.chave.trim() === "") {
    throw new Error("O juiz precisa da chave OPENROUTER_API_KEY (rodada paga).");
  }
  const buscar = opcoes.buscar ?? fetch;
  const timeoutMs = opcoes.timeoutMs ?? 90_000;
  const esperaMs = opcoes.esperaMs ?? 500;
  const esperar = opcoes.esperar ?? dormirPadrao;

  let custoTotal = 0;
  let totalChamadas = 0;

  const julgar: Julgar = async (entrada, rubrica) => {
    if (rubrica.criterios.length === 0) {
      throw new Error("A rubrica não tem critérios para o juiz avaliar.");
    }
    const prompt = montarPromptDoJuiz(entrada, rubrica);
    const corpo = {
      model: modelo,
      max_tokens: MAX_TOKENS_DA_RESPOSTA,
      messages: [
        { role: "system", content: prompt.sistema },
        { role: "user", content: prompt.usuario },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "veredito_do_juiz", strict: true, schema: esquemaDaResposta(rubrica) },
      },
      provider: { require_parameters: true, data_collection: "deny", zdr: true },
    };

    let esperasPorSaldo = 0;
    for (let tentativa = 0; tentativa <= 1; tentativa++) {
      const controlador = new AbortController();
      const temporizador = setTimeout(() => controlador.abort(), timeoutMs);
      let resposta: Response;
      let texto: string;
      totalChamadas++;
      try {
        resposta = await buscar(URL_DO_OPENROUTER, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${opcoes.chave}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(corpo),
          signal: controlador.signal,
        });
        // Inside the timeout: a body that never ends must not hold the run.
        texto = await resposta.text();
      } catch (erro) {
        // One retry only, and only on a network failure (or timeout, which aborts the fetch).
        if (tentativa === 0) {
          await esperar(esperaMs);
          continue;
        }
        throw new Error(`Falha de rede ao chamar o juiz (${modelo}): ${mensagemDe(erro)}`);
      } finally {
        clearTimeout(temporizador);
      }

      let dado: unknown = null;
      try {
        dado = texto === "" ? null : JSON.parse(texto);
      } catch {
        dado = null;
      }
      // The cost counts even when the content is invalid, as long as the answer carries it.
      const custo = custoDeUso(dado);
      if (custo !== null) custoTotal += custo;

      const status = resposta.status;
      if (status === 429 || status >= 500) {
        if (tentativa === 0) {
          await esperar(esperaMs);
          continue;
        }
        throw new Error(`O OpenRouter respondeu ${status} ao juiz ${modelo} após uma nova tentativa.`);
      }
      const esperaPorSaldo = status === 402 ? esperaPorSaldoMs(dado, resposta.headers.get("retry-after")) : null;
      if (esperaPorSaldo !== null && esperasPorSaldo < ESPERAS_POR_SALDO) {
        esperasPorSaldo++;
        // Nothing was graded nor charged: this wait does not use up the single retry.
        tentativa--;
        await esperar(esperaPorSaldo);
        continue;
      }
      if (status < 200 || status >= 300) {
        throw new Error(`O OpenRouter respondeu ${status} ao juiz ${modelo}.`);
      }
      if (custo === null) {
        throw new Error("A resposta do OpenRouter veio sem um usage.cost numérico: o custo não pode ser conferido.");
      }
      const conteudo = (dado as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message?.content;
      return vereditosDaResposta(conteudo, rubrica);
    }
    // Unreachable: every path above returns, throws or retries once.
    throw new Error(`O juiz ${modelo} não respondeu.`);
  };

  return { julgar, custo: () => custoTotal, chamadas: () => totalChamadas };
}
