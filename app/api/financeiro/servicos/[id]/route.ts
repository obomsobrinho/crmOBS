import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDaRemocaoDoServico, corpoDoServico } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, idDaRota, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// Rename, price (PATCH) or remove (DELETE) a saved service: owner only.
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/financeiro/servicos/[id]">) {
  const r = await quemEscreve("só o dono muda a lista de serviços");
  if ("erro" in r) return r.erro;
  const servicoId = idDaRota((await ctx.params).id);
  if (!servicoId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDoServico, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  return resposta(await r.svc.rpc("financeiro_salvar_servico", {
    ...r.autor,
    p_chave: d.chave,
    p_id: servicoId,
    p_nome: d.nome,
    p_preco: d.preco,
    p_na_agenda: d.naAgenda,
    p_duracao_min: d.duracaoMin,
    p_descricao: d.descricao,
    p_inclui: d.inclui,
    p_combinar_antes: d.combinarAntes,
  }));
}

export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/financeiro/servicos/[id]">) {
  const r = await quemEscreve("só o dono muda a lista de serviços");
  if ("erro" in r) return r.erro;
  const servicoId = idDaRota((await ctx.params).id);
  if (!servicoId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDaRemocaoDoServico, { motivo: true });
  if ("erro" in lido) return lido.erro;
  return resposta(await r.svc.rpc("financeiro_remover_servico", {
    ...r.autor,
    p_chave: lido.dados.chave,
    p_id: servicoId,
  }));
}
