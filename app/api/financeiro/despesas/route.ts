import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDaDespesa } from "@/features/financeiro/schemas";
import { quemEscreve, resposta } from "@/features/financeiro/server/rota";

// New payable (owner).
export async function POST(req: NextRequest) {
  const r = await quemEscreve("só o dono vê as contas a pagar");
  if ("erro" in r) return r.erro;
  const lido = await lerCorpo(req, corpoDaDespesa, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  return resposta(await r.svc.rpc("financeiro_salvar_despesa", {
    ...r.autor,
    p_chave: d.chave,
    p_descricao: d.descricao,
    p_valor: d.valor,
    p_vencimento: d.vencimento,
  }));
}
