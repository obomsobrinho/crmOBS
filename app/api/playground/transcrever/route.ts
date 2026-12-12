import { NextResponse, type NextRequest } from "next/server";
import { erroDaRota, sessaoDaRota } from "@/lib/rota";
import { formularioDoAudio } from "@/lib/agent-schemas";
import { envDoServidor } from "@/lib/env";
import { transcreverAudio } from "@/lib/openai-midia";

// Transcreve o áudio gravado na bancada de teste (26/09/2026). Dono-only, como o
// `/api/playground`.
//
// ⚠️ ESPELHA O WHATSAPP DE VERDADE, e é por isso que existe. No n8n o áudio que
// chega passa pelo nó "Whisper" (OpenAI, transcrição) e o agente recebe o TEXTO,
// nunca o som. A bancada faz igual: grava no navegador, transcreve aqui e manda
// o texto ao agente pelo `/api/playground` de sempre. Se a bancada mandasse o
// áudio para um modelo que ouve, o teste mostraria um agente que não existe.
//
// O modelo é `whisper-1`, o mesmo que o nó do n8n usa (ele não expõe outro).
// Sem `language` de propósito: o nó também não passa, e forçar "pt" aqui faria a
// bancada entender melhor do que o WhatsApp entende.
//
// Nada é gravado: o áudio vai para a OpenAI e a transcrição volta para o browser.

export const maxDuration = 60;

/** ~2 min de voz em opus cabem com folga; o limite de corpo da Vercel é 4,5 MB. */
const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const r = await sessaoDaRota({ dono: "acesso negado", ativa: true });
  if ("erro" in r) return r.erro;

  const apiKey = envDoServidor("OPENAI_API_KEY");
  if (!apiKey) {
    return NextResponse.json(
      { error: "transcrição indisponível neste ambiente" },
      { status: 501 }
    );
  }

  // O formulário torto continua dizendo "envio inválido"; o campo `audio` cruza o esquema
  // (`formularioDoAudio`, `lib/agent-schemas.ts`), e o tamanho (413) segue abaixo.
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "envio inválido" }, { status: 400 });
  }
  const lido = formularioDoAudio.safeParse({ audio: form.get("audio") });
  if (!lido.success) return erroDaRota(400, "áudio vazio", "entrada_invalida");
  const audio = lido.data.audio;
  if (audio.size > MAX_BYTES) {
    return NextResponse.json({ error: "áudio longo demais" }, { status: 413 });
  }

  const lida = await transcreverAudio(audio, audio.name || "audio.webm", apiKey);
  if (!lida.ok) {
    const detalhe = lida.status ? ` (${lida.status})` : "";
    return NextResponse.json({ error: `não foi possível transcrever o áudio${detalhe}` }, { status: 502 });
  }
  const texto = lida.texto;
  if (!texto) {
    return NextResponse.json(
      { error: "não deu para entender o áudio" },
      { status: 422 }
    );
  }
  return NextResponse.json({ texto });
}
