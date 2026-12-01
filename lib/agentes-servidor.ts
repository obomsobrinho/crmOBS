import "server-only";
import type { NextResponse } from "next/server";
import { erroDaRota, sessaoDaRota } from "@/lib/rota";
import type { MyClient } from "@/lib/auth";
import { ehAdminPeloAmbiente } from "@/lib/admin-acesso";
import type { createServiceClient } from "@/lib/supabase/service";
import { ROTULO_DA_CAMPANHA, type SituacaoDaCampanha } from "@/features/campanhas/regras";
import type { AgenteDaLista } from "@/lib/agentes";

/** Quantos agentes por página na lista (`engineering.md`: listas de 10). */
export const AGENTES_POR_PAGINA = 10;

/**
 * Uma página da lista de agentes de uma empresa (27/11/2026): os não arquivados por
 * ordem de criação (o padrão, criado primeiro, abre a lista), keyset `(criado_em, id)`,
 * mais as campanhas que escolheram cada um (uma leitura, só os ids da página). Lê com
 * service_role porque `prospeccao_campanhas` é só dele; quem chama já conferiu dono e admin.
 */
export async function paginaDeAgentes(
  svc: ReturnType<typeof createServiceClient>,
  o: { clientId: string; empresa: { agent_enabled: boolean; agent_published_at: string | null }; depois?: { criadoEm: string; id: string } | null }
): Promise<{ agentes: AgenteDaLista[]; temMais: boolean }> {
  let q = svc
    .from("agentes")
    .select("id, nome, padrao, ativo, pode_agendar, publicado_em, criado_em")
    .eq("client_id", o.clientId)
    .is("arquivado_em", null)
    .order("criado_em", { ascending: true })
    .order("id", { ascending: true })
    .limit(AGENTES_POR_PAGINA + 1);
  if (o.depois) q = q.or(`criado_em.gt.${o.depois.criadoEm},and(criado_em.eq.${o.depois.criadoEm},id.gt.${o.depois.id})`);
  const { data, error } = await q;
  if (error) throw error;
  const linhas = (data ?? []).slice(0, AGENTES_POR_PAGINA);
  const padrao = linhas.find((a) => a.padrao);
  const { data: campanhas } = await svc
    .from("prospeccao_campanhas")
    .select("nome, status, agente_id")
    .eq("client_id", o.clientId)
    .is("apagada_em", null)
    .in("agente_id", linhas.map((a) => a.id))
    .limit(50);
  const daCampanha = (id: string) =>
    (campanhas ?? [])
      .filter((c) => c.agente_id === id)
      .map((c) => `${c.nome} (${(ROTULO_DA_CAMPANHA[c.status as SituacaoDaCampanha] ?? c.status).toLowerCase()})`);
  return {
    temMais: (data ?? []).length > AGENTES_POR_PAGINA,
    agentes: linhas.map((a) => ({
      id: a.id,
      nome: a.nome,
      padrao: a.padrao,
      ativo: a.padrao ? !!o.empresa.agent_published_at && o.empresa.agent_enabled : a.ativo,
      podeAgendar: a.padrao ? null : a.pode_agendar,
      publicadoEm: a.padrao ? o.empresa.agent_published_at : a.publicado_em,
      campanhas: daCampanha(a.id),
      criadoEm: a.criado_em,
    })).sort((x, y) => (x.id === padrao?.id ? -1 : y.id === padrao?.id ? 1 : 0)),
  };
}

/**
 * O `agenteId` opcional das rotas do agente (`agent-config`, `agent-rules`, a bancada),
 * conferido num lugar só (27/11/2026): só empresas do dono do produto (D5, 404 para os
 * outros: a opção não existe), um agente DESTA empresa e não arquivado. Devolve o id do
 * agente EXTRA, ou null quando é o padrão (ou não veio): o contrato de sempre.
 */
export async function agenteExtraDaRota(
  svc: ReturnType<typeof createServiceClient>,
  o: { userId: string; clientId: string; agenteId: string | undefined }
): Promise<{ extraId: string | null } | { erro: NextResponse }> {
  if (!o.agenteId) return { extraId: null };
  if (!ehAdminPeloAmbiente(o.userId)) return { erro: erroDaRota(404, "não encontrado") };
  const { data: ag } = await svc
    .from("agentes")
    .select("id, padrao, arquivado_em")
    .eq("id", o.agenteId)
    .eq("client_id", o.clientId)
    .maybeSingle();
  if (!ag) return { erro: erroDaRota(404, "Esse agente não existe nesta empresa.") };
  if (ag.arquivado_em) return { erro: erroDaRota(409, "Esse agente está arquivado.") };
  return { extraId: ag.padrao ? null : ag.id };
}

/**
 * A sessão das rotas de vários agentes (27/11/2026) e de quem pode usar cada documento e
 * mídia (01/12/2026): dono da conta, conta ativa e sessão revalidada para escrever, e só
 * empresas do dono do produto (`ADMIN_USER_IDS`, D5). Para qualquer outro a rota não existe
 * (404), checado aqui no servidor em cada rota.
 */
export async function sessaoDoDonoDoProduto(
  id: string,
  o: { escreve: boolean; frase: string }
): Promise<{ mine: MyClient } | { erro: NextResponse }> {
  const r = await sessaoDaRota({ id, dono: o.frase, ativa: o.escreve, revalidar: o.escreve });
  if ("erro" in r) return r;
  if (!ehAdminPeloAmbiente(r.mine.userId)) return { erro: erroDaRota(404, "não encontrado") };
  return r;
}
