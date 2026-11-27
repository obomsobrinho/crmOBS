import "server-only";
import type { NextResponse } from "next/server";
import { erroDaRota } from "@/lib/rota";
import { ehAdminPeloAmbiente } from "@/lib/admin-acesso";
import type { createServiceClient } from "@/lib/supabase/service";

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
