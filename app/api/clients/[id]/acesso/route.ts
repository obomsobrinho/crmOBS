import { NextResponse, type NextRequest } from "next/server";
import { erroDaRota, lerCorpo } from "@/lib/rota";
import { corpoDoAcesso } from "@/lib/agent-schemas";
import { sessaoDoDonoDoProduto } from "@/lib/agentes-servidor";
import { createServiceClient } from "@/lib/supabase/service";
import { RESPOSTA_DO_ACESSO } from "@/lib/acesso-do-agente";

// QUEM PODE USAR um documento da base ou uma mídia do agente (01/12/2026, plano
// docs/plano-agentes-por-campanha.md, seção 4.2; regra em lib/acesso-do-agente.ts):
// "Todos os agentes" ou "Só estes". Uma escrita só, numa transação (`definir_acesso_por_agente`:
// coluna e ligação juntas, agentes da mesma empresa e não arquivados, pelo menos um).
// Só o dono, nas empresas do dono do produto (404 para os outros), conta ativa, sessão revalidada.

export async function PUT(req: NextRequest, ctx: RouteContext<"/api/clients/[id]/acesso">) {
  const { id } = await ctx.params;
  const r = await sessaoDoDonoDoProduto(id, { escreve: true, frase: "só o dono escolhe quem pode usar" });
  if ("erro" in r) return r.erro;
  const lido = await lerCorpo(req, corpoDoAcesso, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const { tipo, id: item, acesso } = lido.dados;
  const { data: resp, error } = await createServiceClient().rpc("definir_acesso_por_agente", {
    p_client: id,
    p_tipo: tipo,
    p_item: item,
    p_todos: acesso.todos,
    p_agentes: acesso.todos ? [] : acesso.agentes,
  });
  if (error) return erroDaRota(500, "Não foi possível gravar quem pode usar.");
  if (resp !== "ok") {
    const frase = resp && resp in RESPOSTA_DO_ACESSO ? RESPOSTA_DO_ACESSO[resp as keyof typeof RESPOSTA_DO_ACESSO] : "Não foi possível gravar quem pode usar.";
    return erroDaRota(resp === "nao_encontrado" ? 404 : 400, frase, resp ?? undefined);
  }
  return NextResponse.json({ ok: true, acesso: acesso.todos ? { todos: true, agentes: [] } : { todos: false, agentes: [...new Set(acesso.agentes)] } });
}
