import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDoExito } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, idDaRota, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// Define the success value, or close it without success with `base: null` (any member).
export async function POST(req: NextRequest, ctx: RouteContext<"/api/financeiro/cobrancas/[id]/exito">) {
  const r = await quemEscreve();
  if ("erro" in r) return r.erro;
  const cobrancaId = idDaRota((await ctx.params).id);
  if (!cobrancaId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDoExito, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  return resposta(await r.svc.rpc("financeiro_definir_exito", {
    ...r.autor,
    p_cobranca_id: cobrancaId,
    p_chave: d.chave,
    p_base: d.base,
    p_vencimento: d.vencimento ?? null,
  }));
}
