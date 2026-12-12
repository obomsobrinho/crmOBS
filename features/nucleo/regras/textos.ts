// Fixed texts the core sends. The media ones are approved by the owner (F15); "Conversa marcada" is the
// text of today's n8n node "Notifica grupo" (Q7).
import type { TipoDeMensagem } from "./tipos";

/** D36, media that could not be obtained: the first time and the second in a row. */
export const PEDE_DE_NOVO = "Não consegui abrir o que você mandou. Pode enviar de novo?";
export const PEDE_PARA_ESCREVER = "Ainda não consegui abrir. Pode me escrever o que precisa?";

export function textoDaConversaMarcada(a: {
  nome: string | null;
  phone: string;
  quando: string;
  assunto: string;
  abrir: string | null;
}): string {
  const linhas = [
    "📅 *Conversa marcada*",
    "",
    `*Cliente:* ${a.nome ?? ""}`,
    `wa.me/${a.phone.split("@")[0]}`,
    "",
    `*Quando:* ${a.quando}`,
    `*Assunto:* ${a.assunto}`,
  ];
  if (a.abrir) linhas.push("", "Abrir no CRM:", a.abrir);
  return linhas.join("\n");
}

const comLegenda = (legenda: string, aviso: string) => (legenda.trim() ? `${legenda.trim()}\n\n${aviso}` : aviso);

/** What the model reads for an audio or image, the same formats as today's n8n. */
export function textoDaMidiaLida(tipo: TipoDeMensagem, legenda: string, lido: string): string {
  return tipo === "image" ? comLegenda(legenda, `[Imagem enviada: ${lido}]`) : lido;
}

export function textoDaMidiaSemLeitura(tipo: TipoDeMensagem, legenda: string, motivo: "ilegivel" | "nao_obtida"): string {
  if (tipo === "image") return comLegenda(legenda, "[Imagem enviada. Não foi possível ver a imagem.]");
  return motivo === "ilegivel" ? "[Áudio enviado. Não foi possível transcrever.]" : "[Áudio enviado. Não foi possível abrir.]";
}

/** How a message that opens no turn shows to the team (spec 6.2: saved with its type). */
export const ROTULO_SEM_TURNO: Partial<Record<TipoDeMensagem, string>> = {
  sticker: "[Figurinha]",
  location: "[Localização]",
  contact: "[Contato]",
  reaction: "[Reação]",
  other: "[Mensagem não suportada]",
};
