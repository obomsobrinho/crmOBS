import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDaForma } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, idDaRota, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// Rename, turn off or on a custom payment method (owner only). Never deleted.
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/financeiro/formas/[id]">) {
  const r = await quemEscreve("só o dono muda as formas de pagamento");
  if ("erro" in r) return r.erro;
  const formaId = idDaRota((await ctx.params).id);
  if (!formaId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDaForma, { motivo: true });
  if ("erro" in lido) return lido.erro;
  return resposta(await r.svc.rpc("financeiro_salvar_forma", {
    ...r.autor,
    p_chave: lido.dados.chave,
    p_id: formaId,
    p_nome: lido.dados.nome,
    p_ativa: lido.dados.ativa,
  }));
}
