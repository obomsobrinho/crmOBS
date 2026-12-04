// Mídia que o TIME envia pela conversa (composer -> `whatsapp-media/upload-url` ->
// `/api/send` -> n8n -> Evolution). Módulo puro.
//
// Lista FECHADA de extensões, a mesma tabela "Supported Media Types" do WhatsApp
// (Meta, https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/media#supported-media-types,
// lida em 04/12/2026): o que estiver fora o WhatsApp recusa ou entrega quebrado, e
// antes a rota aceitava qualquer extensão (executável incluído) na pasta do tenant
// (auditoria de segurança de 04/12/2026, item 14). Figurinha (webp animado) fica de
// fora: o composer não envia figurinha.
export const EXTENSOES_DA_MIDIA_ENVIADA: Readonly<Record<string, string>> = {
  // Imagem
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  // Vídeo
  mp4: "video/mp4",
  "3gp": "video/3gpp",
  // Áudio
  aac: "audio/aac",
  amr: "audio/amr",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  // Documento
  pdf: "application/pdf",
  txt: "text/plain",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** A extensão do nome, se estiver na lista; `null` se não tiver ou não for aceita. */
export function extensaoDaMidiaEnviada(nome: string): string | null {
  const ext = nome.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return ext && Object.hasOwn(EXTENSOES_DA_MIDIA_ENVIADA, ext) ? ext : null;
}

/** O `accept` do campo de arquivo do composer (mesma lista). */
export const ACCEPT_DA_MIDIA_ENVIADA = Object.keys(EXTENSOES_DA_MIDIA_ENVIADA)
  .map((e) => `.${e}`)
  .join(",");

/** A frase da recusa, igual na rota e na tela. */
export const RECUSA_DO_TIPO_DE_ARQUIVO =
  "O WhatsApp não aceita esse tipo de arquivo. Envie imagem (JPG, PNG, WEBP), vídeo (MP4, 3GP), áudio (MP3, OGG, M4A, AAC, AMR) ou documento (PDF, TXT, Word, Excel, PowerPoint).";
