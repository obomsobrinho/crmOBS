import { NextResponse, type NextRequest } from "next/server";
import { lerCorpo, sessaoDaRota } from "@/lib/rota";
import { corpoDoEnvioDeArquivo } from "@/lib/agent-schemas";
import { createServiceClient } from "@/lib/supabase/service";
import { extensaoDaMidiaEnviada, RECUSA_DO_TIPO_DE_ARQUIVO } from "@/lib/midia-enviada";

// URL assinada para o navegador subir mídia DIRETO pro bucket whatsapp-media
// (sem passar pela função; evita o limite de corpo da Vercel). Depois o composer
// dispara o envio pelo /api/send. Qualquer membro do tenant pode enviar mídia
// numa conversa (não é dono-only). O bucket é privado; a leitura/render usa URL
// assinada e o envio pela Evolution é resolvido no n8n com service_role.

const BUCKET = "whatsapp-media";
const MAX_BYTES = 16 * 1024 * 1024; // teto de mídia do WhatsApp (~16 MB)

export async function POST(
  req: NextRequest,
  ctx: RouteContext<"/api/clients/[id]/whatsapp-media/upload-url">
) {
  const { id } = await ctx.params;

  const r = await sessaoDaRota({ id, ativa: true });
  if ("erro" in r) return r.erro;

  // O corpo cruza o esquema (`lib/agent-schemas.ts`); o resto é conferido abaixo, como antes.
  const lido = await lerCorpo(req, corpoDoEnvioDeArquivo, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const body = lido.dados;
  const filename = typeof body.filename === "string" ? body.filename : "";
  const size = typeof body.size === "number" ? body.size : 0;
  if (!filename) {
    return NextResponse.json({ error: "nome de arquivo inválido" }, { status: 400 });
  }
  if (size > MAX_BYTES) {
    return NextResponse.json(
      { error: "arquivo muito grande (máximo 16 MB)" },
      { status: 413 }
    );
  }

  // Só os tipos que o WhatsApp aceita (`lib/midia-enviada.ts`); antes, qualquer extensão.
  const ext = extensaoDaMidiaEnviada(filename);
  if (!ext) {
    return NextResponse.json({ error: RECUSA_DO_TIPO_DE_ARQUIVO }, { status: 400 });
  }

  // Caminho isolado por tenant (1ª pasta = client_id, casa com a RLS do bucket).
  const path = `${id}/out/${crypto.randomUUID()}.${ext}`;

  const svc = createServiceClient();
  const { data: signed, error } = await svc.storage
    .from(BUCKET)
    .createSignedUploadUrl(path);
  if (error || !signed) {
    return NextResponse.json(
      { error: "falha ao preparar o upload", detail: error?.message },
      { status: 500 }
    );
  }

  return NextResponse.json({ bucket: BUCKET, path, token: signed.token });
}

export const runtime = "nodejs";
