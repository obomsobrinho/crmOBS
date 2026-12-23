// Reads the knowledge base for one turn (docs/plano-core-agente-v6.md, 13.2). The rule is in
// ../regras/conhecimento.ts; which documents the agent may use is decided in SQL.
import { baseInteira, daBusca, LIMITE_DA_BASE_PEQUENA, TRECHOS_DA_BUSCA, type BaseInteira, type Conhecimento, type TrechoAchado } from "../regras/conhecimento";
import type { Rpc } from "./dados";

type Pedido = { clientId: string; agenteId: string | null; pergunta: string };

/** Meaning and word together. `embutir` answers null when the embedding is down: words only. */
export async function buscarConhecimento(rpc: Rpc, embutir: (texto: string) => Promise<string | null>, p: Pedido): Promise<Conhecimento> {
  const linhas = await rpc("nucleo_conhecimento_buscar", {
    p_client_id: p.clientId,
    p_pergunta: p.pergunta,
    p_embedding: await embutir(p.pergunta),
    p_agente_id: p.agenteId,
    p_quantos: TRECHOS_DA_BUSCA,
  });
  return daBusca((linhas ?? []) as TrechoAchado[]);
}

/** The whole base when it is small, else the search. */
export async function lerConhecimento(rpc: Rpc, embutir: (texto: string) => Promise<string | null>, p: Pedido): Promise<Conhecimento> {
  const base = (await rpc("nucleo_conhecimento_inteiro", {
    p_client_id: p.clientId,
    p_agente_id: p.agenteId,
    p_limite: LIMITE_DA_BASE_PEQUENA,
  })) as BaseInteira;
  return baseInteira(base) ?? buscarConhecimento(rpc, embutir, p);
}
