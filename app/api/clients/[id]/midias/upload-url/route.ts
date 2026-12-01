import { NextResponse, type NextRequest } from "next/server";
import { erroDaRota, lerCorpo } from "@/lib/rota";
import { corpoDoEnvioDeMidia } from "@/lib/agent-schemas";
import { sessaoDoDonoDoProduto } from "@/lib/agentes-servidor";
import { createServiceClient } from "@/lib/supabase/service";
import { caminhoDaMidiaNova, MAX_MIDIAS_DA_EMPRESA, problemaDoArquivo } from "@/lib/midias";

// MÍDIA DO AGENTE, PASSO 1 (01/12/2026): URL assinada para o navegador subir o arquivo
// DIRETO no bucket `whatsapp-media`, na pasta `{client_id}/biblioteca/` (nunca pelo corpo
// da rota: o limite de corpo da Vercel). Depois a tela grava a mídia em `POST .../midias`.
// Só o dono, nas empresas do dono do produto (404 para os outros), conta ativa.

const BUCKET = "whatsapp-media";

export async function POST(req: NextRequest, ctx: RouteContext<"/api/clients/[id]/midias/upload-url">) {
  const { id } = await ctx.params;
  const r = await sessaoDoDonoDoProduto(id, { escreve: true, frase: "só o dono cadastra mídia do agente" });
  if ("erro" in r) return r.erro;
  const lido = await lerCorpo(req, corpoDoEnvioDeMidia, { motivo: true });
  if ("erro" in lido) return lido.erro;
  const { tipo, mime, size } = lido.dados;
  const problema = problemaDoArquivo(tipo, mime, size);
  if (problema) return erroDaRota(400, problema);

  const svc = createServiceClient();
  const { count, error: contErr } = await svc.from("agent_midias").select("id", { count: "exact", head: true }).eq("client_id", id);
  if (contErr) return erroDaRota(500, "Não foi possível conferir as mídias.");
  if ((count ?? 0) >= MAX_MIDIAS_DA_EMPRESA) return erroDaRota(409, `A empresa já tem ${MAX_MIDIAS_DA_EMPRESA} mídias, o máximo.`);

  const path = caminhoDaMidiaNova(id, crypto.randomUUID(), tipo, mime);
  if (!path) return erroDaRota(400, "Formato inválido.");
  const { data: assinada, error } = await svc.storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !assinada) return erroDaRota(500, "Não foi possível preparar o envio.");
  return NextResponse.json({ bucket: BUCKET, path, token: assinada.token });
}
