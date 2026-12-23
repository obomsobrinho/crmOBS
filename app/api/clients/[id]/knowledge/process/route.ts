import { NextResponse, type NextRequest } from "next/server";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { corpoDoDocumento } from "@/lib/agent-schemas";
import { createServiceClient } from "@/lib/supabase/service";
import { extractText, embedTexts, toVector, RagError } from "@/lib/rag";
import { envDoServidor } from "@/lib/env";
import { dividirPorAssunto, MAX_TRECHOS } from "@/lib/trechos";

// Passo 2 do upload da base de conhecimento. Baixa o arquivo do Storage (já subido
// pelo navegador via URL assinada), extrai o texto, divide por assunto (`lib/trechos.ts`), gera os
// embeddings e troca os trechos numa transação só: se algo falhar, os antigos ficam. É o passo pesado; roda no Node e pede
// um tempo maior de execução. Só o dono.

const BUCKET = "knowledge";

// Vercel: extração + embedding de vários trechos pode passar bem de 10s.
export const maxDuration = 300;
export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/clients/[id]/knowledge/process">
) {
  const { id } = await ctx.params;

  const r = await sessaoDaRota({ id, dono: "só o dono gerencia a base de conhecimento", ativa: true });
  if ("erro" in r) return r.erro;

  const apiKey = envDoServidor("OPENAI_API_KEY");
  if (!apiKey) {
    return NextResponse.json(
      { error: "a base de conhecimento precisa de OPENAI_API_KEY no servidor" },
      { status: 501 }
    );
  }

  // O corpo cruza o esquema (`lib/agent-schemas.ts`); o resto é conferido abaixo, como antes.
  const lido = await lerCorpo(req, corpoDoDocumento, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const body = lido.dados;
  const documentId = typeof body.document_id === "string" ? body.document_id : "";
  if (!documentId) {
    return NextResponse.json({ error: "document_id obrigatório" }, { status: 400 });
  }

  const svc = createServiceClient();
  const { data: doc } = await svc
    .from("knowledge_documents")
    .select("id, title, storage_path, byte_size, chunk_count")
    .eq("id", documentId)
    .eq("client_id", id)
    .maybeSingle();
  if (!doc || !doc.storage_path) {
    return NextResponse.json({ error: "documento não encontrado" }, { status: 404 });
  }

  try {
    const { data: blob, error: dlErr } = await svc.storage
      .from(BUCKET)
      .download(doc.storage_path as string);
    if (dlErr || !blob) throw new RagError("não foi possível baixar o arquivo enviado");

    const buffer = Buffer.from(await blob.arrayBuffer());
    const text = await extractText(buffer, doc.title as string);
    const chunks = dividirPorAssunto(text, doc.title as string);
    if (chunks.length === 0) {
      throw new RagError("não encontrei texto legível no arquivo");
    }
    if (chunks.length > MAX_TRECHOS) {
      throw new RagError("o documento é grande demais: divida em arquivos menores, um por assunto, e envie de novo");
    }

    const embeddings = await embedTexts(apiKey, chunks);
    const { error: trocaErr } = await svc.rpc("trocar_trechos_do_documento", {
      p_client_id: id,
      p_documento_id: documentId,
      p_trechos: chunks.map((texto, k) => ({ texto, vetor: toVector(embeddings[k]) })),
    });
    if (trocaErr) throw new RagError("não foi possível gravar o documento");

    return NextResponse.json({
      ok: true,
      document: {
        id: documentId,
        title: doc.title,
        status: "ready",
        chunk_count: chunks.length,
        byte_size: doc.byte_size,
      },
    });
  } catch (e) {
    const detail = e instanceof RagError ? e.message : "falha ao processar o arquivo";
    await svc
      .from("knowledge_documents")
      // Um documento que já valia continua valendo com os trechos antigos.
      .update({ status: (doc.chunk_count ?? 0) > 0 ? "ready" : "error", error: detail })
      .eq("id", documentId)
      .eq("client_id", id);
    return NextResponse.json({ error: detail }, { status: 422 });
  }
}
