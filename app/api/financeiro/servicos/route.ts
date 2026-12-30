import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDoServico } from "@/features/financeiro/schemas";
import { quemEscreve, resposta } from "@/features/financeiro/server/rota";

// "Novo serviço" (owner only): in or out of the agenda (SQL: `financeiro_salvar_servico`).
export async function POST(req: NextRequest) {
  const r = await quemEscreve("só o dono muda a lista de serviços");
  if ("erro" in r) return r.erro;
  const lido = await lerCorpo(req, corpoDoServico, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const d = lido.dados;
  return resposta(await r.svc.rpc("financeiro_salvar_servico", {
    ...r.autor,
    p_chave: d.chave,
    p_id: null,
    p_nome: d.nome,
    p_preco: d.preco,
    p_na_agenda: d.naAgenda,
    p_duracao_min: d.duracaoMin,
    p_descricao: d.descricao,
    p_inclui: d.inclui,
    p_combinar_antes: d.combinarAntes,
  }));
}
