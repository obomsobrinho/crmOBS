// Audio to text and image to text, the way the attendance reads them today (spec 7.3): Whisper with no
// `language`, and the Vision question of the n8n node. Never throws. Server only (takes the API key).

export type LeituraDeMidia = { ok: true; texto: string } | { ok: false; status: number | null };

const PERGUNTA_DA_IMAGEM =
  "Resuma em uma frase curta o que aparece nesta imagem (objetivo: contexto de atendimento WhatsApp).";

export async function transcreverAudio(audio: Blob, nome: string, apiKey: string, sinal?: AbortSignal): Promise<LeituraDeMidia> {
  const corpo = new FormData();
  corpo.append("file", audio, nome);
  corpo.append("model", "whisper-1");
  try {
    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: corpo,
      signal: sinal,
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = (await res.json()) as { text?: string };
    return { ok: true, texto: (data.text ?? "").trim() };
  } catch {
    return { ok: false, status: null };
  }
}

export async function descreverImagem(base64: string, mime: string, apiKey: string, sinal?: AbortSignal): Promise<LeituraDeMidia> {
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        max_tokens: 300,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: PERGUNTA_DA_IMAGEM },
              { type: "image_url", image_url: { url: `data:${mime};base64,${base64}` } },
            ],
          },
        ],
      }),
      signal: sinal,
    });
    if (!res.ok) return { ok: false, status: res.status };
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return { ok: true, texto: (data.choices?.[0]?.message?.content ?? "").trim() };
  } catch {
    return { ok: false, status: null };
  }
}
