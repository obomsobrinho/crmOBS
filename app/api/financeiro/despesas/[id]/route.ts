import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDaMudancaDaDespesa } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, idDaRota, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// Edit, pay, undo the payment or cancel a payable (owner): `{ acao }`.
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/financeiro/despesas/[id]">) {
  const r = await quemEscreve("só o dono vê as contas a pagar");
  if ("erro" in r) return r.erro;
  const despesaId = idDaRota((await ctx.params).id);
  if (!despesaId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDaMudancaDaDespesa, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  const base = { ...r.autor, p_chave: d.chave, p_id: despesaId };
  if (d.acao === "editar") {
    return resposta(await r.svc.rpc("financeiro_salvar_despesa", {
      ...base,
      p_descricao: d.descricao,
      p_valor: d.valor,
      p_vencimento: d.vencimento,
    }));
  }
  if (d.acao === "cancelar") return resposta(await r.svc.rpc("financeiro_cancelar_despesa", base));
  return resposta(await r.svc.rpc("financeiro_pagar_despesa", {
    ...base,
    p_pago_em: d.acao === "pagar" ? (d.pagoEm ?? null) : null,
    p_desfazer: d.acao === "desfazer",
  }));
}
