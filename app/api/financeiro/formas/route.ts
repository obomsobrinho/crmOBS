import type { NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { corpoDaForma, corpoDasFormas } from "@/features/financeiro/schemas";
import { quemEscreve, resposta } from "@/features/financeiro/server/rota";

// The payment methods of the company (owner only). PUT saves the ready ones that are on and the card
// installments limit; POST creates a custom one.
const SO_O_DONO = "só o dono muda as formas de pagamento";

export async function PUT(req: NextRequest) {
  const r = await quemEscreve(SO_O_DONO);
  if ("erro" in r) return r.erro;
  const lido = await lerCorpo(req, corpoDasFormas, { motivo: true });
  if ("erro" in lido) return lido.erro;
  return resposta(await r.svc.rpc("financeiro_salvar_formas", {
    ...r.autor,
    p_chave: lido.dados.chave,
    p_formas: lido.dados.formas,
    p_vezes_maximo: lido.dados.vezesMaximo,
  }));
}

export async function POST(req: NextRequest) {
  const r = await quemEscreve(SO_O_DONO);
  if ("erro" in r) return r.erro;
  const lido = await lerCorpo(req, corpoDaForma, { motivo: true });
  if ("erro" in lido) return lido.erro;
  return resposta(await r.svc.rpc("financeiro_salvar_forma", {
    ...r.autor,
    p_chave: lido.dados.chave,
    p_id: null,
    p_nome: lido.dados.nome,
    p_ativa: lido.dados.ativa,
  }));
}
