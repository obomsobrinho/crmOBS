import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDaCorrecao } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, idDaRota, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// "Corrigir" (owner): cancel the charge and create the corrected one in one transaction, keeping the
// contact and the appointment (SQL). Refused while there is a valid payment.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/financeiro/cobrancas/[id]/corrigir">) {
  const r = await quemEscreve("só o dono pode corrigir uma cobrança");
  if ("erro" in r) return r.erro;
  const cobrancaId = idDaRota((await ctx.params).id);
  if (!cobrancaId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDaCorrecao, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  return resposta(await r.svc.rpc("financeiro_corrigir_cobranca", {
    ...r.autor,
    p_cobranca_id: cobrancaId,
    p_chave: d.chave,
    p_itens: d.itens,
    p_parcelas: d.parcelas,
    p_desconto: d.desconto ?? 0,
    p_desconto_motivo: d.descontoMotivo ?? null,
    p_referencia: d.referencia ?? null,
    p_exito_percentual: d.exitoPercentual ?? null,
  }));
}
