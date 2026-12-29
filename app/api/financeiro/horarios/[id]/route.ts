import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDoHorario } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, idDaRota, quemEscreve, resposta } from "@/features/financeiro/server/rota";

// "Faltou" or "Já incluso" on a past appointment (any member); `situacao: null` undoes it.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/financeiro/horarios/[id]">) {
  const r = await quemEscreve();
  if ("erro" in r) return r.erro;
  const agendamentoId = idDaRota((await ctx.params).id);
  if (!agendamentoId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDoHorario, { motivo: true });
  if ("erro" in lido) return lido.erro;
  return resposta(await r.svc.rpc("financeiro_resolver_horario", {
    ...r.autor,
    p_chave: lido.dados.chave,
    p_agendamento_id: agendamentoId,
    p_situacao: lido.dados.situacao,
    p_cobranca_id: lido.dados.cobrancaId,
  }));
}
