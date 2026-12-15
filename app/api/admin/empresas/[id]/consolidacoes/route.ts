import { NextResponse } from "next/server";
import { consolidacoesDoCliente, rotaDoAdmin } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";
import { erroDaRota, lerConsulta } from "@/lib/rota";
import { consultaDasConsolidacoes } from "@/features/central/schemas";
import { FRASE_SEM_EXECUCOES } from "@/features/central/api/fonte";

// GET /api/admin/empresas/[id]/consolidacoes?conversa=&em=&id=: the phase 3
// consolidation rows of ONE conversation (resolved from an execution id; the
// phone never travels in the URL), 10 at a time. Admin only (`rotaDoAdmin`).
export const GET = rotaDoAdmin(async ({ req, id }) => {
  const lido = lerConsulta(req, consultaDasConsolidacoes, { motivo: true });
  if ("erro" in lido) return lido.erro;
  try {
    const consolidacoes = await consolidacoesDoCliente(createServiceClient(), id, lido.dados);
    if (consolidacoes === "indisponivel") return erroDaRota(503, FRASE_SEM_EXECUCOES, "nao_disponivel");
    if (consolidacoes) return NextResponse.json({ consolidacoes });
  } catch (e) {
    console.error("admin, consolidações do núcleo:", e);
  }
  return erroDaRota(500, "Não deu para ler as consolidações agora.");
});
