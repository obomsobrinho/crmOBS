// The knowledge search of the core's tool, one for production (`deps.ts`) and the test screen (`bancada.ts`).
import { embedTexts, toVector } from "@/lib/rag";
import type { ocupadosDoDia } from "@/lib/agenda-servidor";
import { buscarConhecimento } from "./conhecimento";
import type { Rpc } from "./dados";

/** The database client the caller hands over (this folder never opens one, `deps.ts` does). */
export type ClienteDeLeitura = Parameters<typeof ocupadosDoDia>[0];

export const BUSCA_TIMEOUT_MS = 5_000;
export const MODELO_TIMEOUT_MS = 25_000;

/** The text as a vector, or null on any failure. */
export const criarEmbutir = (apiKey: string, ms: number) => async (texto: string) => {
  try {
    const [vetor] = await embedTexts(apiKey, [texto], undefined, ms);
    return toVector(vetor);
  } catch {
    return null;
  }
};

export function criarBuscaDoAgente(a: { svc: ClienteDeLeitura; rpc: Rpc; apiKey: string; clientId: string }) {
  const embutir = criarEmbutir(a.apiKey, BUSCA_TIMEOUT_MS);
  return async (pergunta: string, agenteId: string | null, novo?: boolean): Promise<string[]> => {
    if (novo) return (await buscarConhecimento(a.rpc, embutir, { clientId: a.clientId, agenteId, pergunta })).textos;
    const [vetor] = await embedTexts(a.apiKey, [pergunta], undefined, BUSCA_TIMEOUT_MS);
    // Knowledge of the company the agent may use (lib/acesso-do-agente.ts, same rule in SQL).
    const { data, error } = await a.svc.rpc("match_knowledge_chunks_do_agente", {
      p_client_id: a.clientId,
      p_query_embedding: toVector(vetor),
      p_match_count: 5,
      p_agente_id: agenteId ?? undefined,
    });
    if (error) throw error;
    return (data ?? []).map((m) => m.content).filter((t) => t.trim() !== "");
  };
}
