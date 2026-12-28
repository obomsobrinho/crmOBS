import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDoDesconto } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, idDaRota, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// Discount on one installment (owner).
export async function POST(req: NextRequest, ctx: RouteContext<"/api/financeiro/cobrancas/[id]/descontar">) {
  const r = await quemEscreve("só o dono pode dar desconto");
  if ("erro" in r) return r.erro;
  const cobrancaId = idDaRota((await ctx.params).id);
  if (!cobrancaId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDoDesconto, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  return resposta(await r.svc.rpc("financeiro_descontar", {
    ...r.autor,
    p_cobranca_id: cobrancaId,
    p_chave: d.chave,
    p_parcela_id: d.parcelaId,
    p_valor: d.valor,
    p_motivo: d.motivo,
  }));
}
