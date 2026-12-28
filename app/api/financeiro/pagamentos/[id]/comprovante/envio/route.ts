import { NextResponse, type NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { BUCKET_DE_COMPROVANTES, EXTENSAO_DO_COMPROVANTE } from "@/lib/financeiro";
import { corpoDoEnvioDoComprovante } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, falhaDoBanco, idDaRota, quemEscreve } from "@/features/financeiro/server/rota";

// Step 1 of the receipt upload (any member): a signed URL, so the file goes from the browser straight
// to Storage, never through the route body. The bucket enforces size and type. Step 2 is POST
// `../comprovante`.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/financeiro/pagamentos/[id]/comprovante/envio">) {
  const r = await quemEscreve();
  if ("erro" in r) return r.erro;
  const pagamentoId = idDaRota((await ctx.params).id);
  if (!pagamentoId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDoEnvioDoComprovante, { motivo: true });
  if ("erro" in lido) return lido.erro;

  const { data: pagamento, error } = await r.svc
    .from("financeiro_pagamentos")
    .select("id")
    .eq("client_id", r.mine.id)
    .eq("id", pagamentoId)
    .maybeSingle();
  if (error) return falhaDoBanco(error);
  if (!pagamento) return erroDoFinanceiro("nao_encontrado");

  const caminho = `${r.mine.id}/${crypto.randomUUID()}.${EXTENSAO_DO_COMPROVANTE[lido.dados.tipo]}`;
  const assinado = await r.svc.storage.from(BUCKET_DE_COMPROVANTES).createSignedUploadUrl(caminho);
  if (assinado.error || !assinado.data) return falhaDoBanco({ message: assinado.error?.message ?? "sem url" });
  return NextResponse.json({ bucket: BUCKET_DE_COMPROVANTES, caminho, token: assinado.data.token });
}
