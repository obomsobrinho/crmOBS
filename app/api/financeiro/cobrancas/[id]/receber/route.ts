import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDoRecebimento } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, idDaRota, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// Receive money on a charge (any member). The excess goes to the next installments (SQL).
export async function POST(req: NextRequest, ctx: RouteContext<"/api/financeiro/cobrancas/[id]/receber">) {
  const r = await quemEscreve();
  if ("erro" in r) return r.erro;
  const cobrancaId = idDaRota((await ctx.params).id);
  if (!cobrancaId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDoRecebimento, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  return resposta(await r.svc.rpc("financeiro_receber", {
    ...r.autor,
    p_cobranca_id: cobrancaId,
    p_chave: d.chave,
    p_valor: d.valor,
    p_pago_em: d.pagoEm ?? null,
    p_forma: d.forma,
    p_observacao: d.observacao ?? null,
    p_parcela_id: d.parcelaId ?? null,
    p_vezes: d.vezes ?? null,
    p_forma_id: d.formaId,
  }));
}
