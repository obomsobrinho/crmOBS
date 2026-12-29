import { NextResponse, type NextRequest } from "next/server";
import { lerCorpo } from "@/lib/rota";
import { BUCKET_DE_COMPROVANTES } from "@/lib/financeiro";
import { corpoDoEnvioDoComprovante } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, falhaDoBanco, idDaRota, quemEscreve } from "@/features/financeiro/server/rota";
import { caminhoDoEnvio, podeAnexar } from "@/features/financeiro/server/comprovante";

// Step 1 of the receipt upload (any member; over an existing file, owner only): a signed URL, so the
// file goes from the browser straight to Storage, never through the route body. The bucket enforces
// size and type. Step 2 is POST `../comprovante`. The path comes from the key and the file, so a retry
// after a lost answer finds its own upload (`token: null`, nothing to send).
export async function POST(req: NextRequest, ctx: RouteContext<"/api/financeiro/pagamentos/[id]/comprovante/envio">) {
  const r = await quemEscreve();
  if ("erro" in r) return r.erro;
  const pagamentoId = idDaRota((await ctx.params).id);
  if (!pagamentoId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDoEnvioDoComprovante, { motivo: true });
  if ("erro" in lido) return lido.erro;

  const caminho = caminhoDoEnvio(r.mine.id, pagamentoId, lido.dados);
  const troca = await podeAnexar(r, pagamentoId, caminho);
  if ("erro" in troca) return troca.erro;
  const bucket = r.svc.storage.from(BUCKET_DE_COMPROVANTES);
  if ((await bucket.exists(caminho)).data) {
    return NextResponse.json({ bucket: BUCKET_DE_COMPROVANTES, caminho, token: null });
  }
  // Never upsert: a signed URL can only create its own object.
  const assinado = await bucket.createSignedUploadUrl(caminho);
  if (assinado.error || !assinado.data) return falhaDoBanco({ message: assinado.error?.message ?? "sem url" });
  return NextResponse.json({ bucket: BUCKET_DE_COMPROVANTES, caminho, token: assinado.data.token });
}
