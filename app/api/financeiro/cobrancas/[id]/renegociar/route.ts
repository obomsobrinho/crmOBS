import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDaRenegociacao } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, idDaRota, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// Renegotiate the whole open balance of a charge (owner).
export async function POST(req: NextRequest, ctx: RouteContext<"/api/financeiro/cobrancas/[id]/renegociar">) {
  const r = await quemEscreve("só o dono pode renegociar");
  if ("erro" in r) return r.erro;
  const cobrancaId = idDaRota((await ctx.params).id);
  if (!cobrancaId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDaRenegociacao, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  return resposta(await r.svc.rpc("financeiro_renegociar", {
    ...r.autor,
    p_cobranca_id: cobrancaId,
    p_chave: d.chave,
    p_parcelas: d.parcelas,
  }));
}
