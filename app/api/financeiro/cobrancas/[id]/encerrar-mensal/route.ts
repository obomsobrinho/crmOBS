import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDoEncerramento } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, idDaRota, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// Close a monthly charge from a date (owner).
export async function POST(req: NextRequest, ctx: RouteContext<"/api/financeiro/cobrancas/[id]/encerrar-mensal">) {
  const r = await quemEscreve("só o dono pode encerrar a mensalidade");
  if ("erro" in r) return r.erro;
  const cobrancaId = idDaRota((await ctx.params).id);
  if (!cobrancaId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDoEncerramento, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  return resposta(await r.svc.rpc("financeiro_encerrar_mensal", {
    ...r.autor,
    p_cobranca_id: cobrancaId,
    p_chave: d.chave,
    p_a_partir: d.aPartir,
  }));
}
