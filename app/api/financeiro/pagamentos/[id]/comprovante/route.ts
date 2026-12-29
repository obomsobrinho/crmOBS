import { NextResponse, type NextRequest } from "next/server";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { createServiceClient } from "@/lib/supabase/service";
import { BUCKET_DE_COMPROVANTES, caminhoDeComprovanteValido } from "@/lib/financeiro";
import { corpoDoAnexo } from "@/features/financeiro/schemas";
import { erroDoFinanceiro, falhaDoBanco, idDaRota, quemEscreve } from "@/features/financeiro/server/rota";
import { podeAnexar } from "@/features/financeiro/server/comprovante";

// The receipt file of one payment (docs/plano-financeiro.md, section 7).

/** Seconds a signed link lives. */
const VALIDADE = 60;

// Step 2 of the upload (any member attaches the first file; replacing is the owner's): the path must
// be of this company and the object must exist. The replaced file is removed. The same key and path
// again is the same answer.
export async function POST(req: NextRequest, ctx: RouteContext<"/api/financeiro/pagamentos/[id]/comprovante">) {
  const r = await quemEscreve();
  if ("erro" in r) return r.erro;
  const pagamentoId = idDaRota((await ctx.params).id);
  if (!pagamentoId) return erroDoFinanceiro("nao_encontrado");
  const lido = await lerCorpo(req, corpoDoAnexo, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const { caminho, chave } = lido.dados;
  if (!caminhoDeComprovanteValido(r.mine.id, caminho)) return erroDoFinanceiro("comprovante_invalido");
  const bucket = r.svc.storage.from(BUCKET_DE_COMPROVANTES);
  const existe = await bucket.exists(caminho);
  if (!existe.data) return erroDoFinanceiro("comprovante_invalido");
  const troca = await podeAnexar(r, pagamentoId, caminho);
  if ("erro" in troca) return troca.erro;

  const { data, error } = await r.svc.rpc("financeiro_anexar_comprovante", {
    ...r.autor,
    p_chave: chave,
    p_pagamento_id: pagamentoId,
    p_path: caminho,
    p_pode_trocar: troca.trocando,
  });
  if (error) return falhaDoBanco(error);
  const anterior = (data as { anterior?: string | null } | null)?.anterior;
  if (anterior) {
    const { error: erroRemocao } = await bucket.remove([anterior]);
    // No path nor message in the log, only what is needed to find the leftover.
    if (erroRemocao) console.error("financeiro: comprovante antigo não removido, empresa", r.mine.id, "pagamento", pagamentoId);
  }
  return NextResponse.json({ ok: true });
}

// Open the file (any member, a blocked company included: it is a read): the payment is found in the
// company of the session and the link lives 60 seconds.
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/financeiro/pagamentos/[id]/comprovante">) {
  const r = await sessaoDaRota();
  if ("erro" in r) return r.erro;
  const pagamentoId = idDaRota((await ctx.params).id);
  if (!pagamentoId) return erroDoFinanceiro("nao_encontrado");
  const svc = createServiceClient();
  const { data, error } = await svc
    .from("financeiro_pagamentos")
    .select("comprovante_path")
    .eq("client_id", r.mine.id)
    .eq("id", pagamentoId)
    .maybeSingle();
  if (error) return falhaDoBanco(error);
  const caminho = data?.comprovante_path;
  if (!caminho || !caminhoDeComprovanteValido(r.mine.id, caminho)) return erroDoFinanceiro("nao_encontrado");
  const assinado = await svc.storage.from(BUCKET_DE_COMPROVANTES).createSignedUrl(caminho, VALIDADE);
  if (assinado.error || !assinado.data) return falhaDoBanco({ message: assinado.error?.message ?? "sem url" });
  return NextResponse.json({ url: assinado.data.signedUrl });
}
