import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDoEstorno } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, idDaRota, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// Undo a payment (owner): every row of the receipt is marked, never deleted.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/financeiro/cobrancas/[id]/estornar">) {
  const r = await quemEscreve("só o dono pode desfazer um pagamento");
  if ("erro" in r) return r.erro;
  const cobrancaId = idDaRota((await ctx.params).id);
  if (!cobrancaId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDoEstorno, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  return resposta(await r.svc.rpc("financeiro_estornar", {
    ...r.autor,
    p_cobranca_id: cobrancaId,
    p_chave: d.chave,
    p_recebimento_id: d.recebimentoId,
    p_motivo: d.motivo,
  }));
}
