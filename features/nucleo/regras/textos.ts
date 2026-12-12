// Fixed texts the core sends. The media ones are approved by the owner (F15); "Conversa marcada" is the
// text of today's n8n node "Notifica grupo" (Q7).
import { diaIsoSP } from "../../../lib/fuso";
import { horaTexto, minutosAgoraSP } from "../../../lib/horarios";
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

// Phase 2 fixed texts. Everything else the contact reads is written by the model (plan T8).

const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** D19: "Horário agendado: sexta, dia 18, às 10h". */
export function textoDoHorarioAgendado(inicioMs: number): string {
  const dia = diaIsoSP(inicioMs);
  const semana = SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()];
  return `Horário agendado: ${semana}, dia ${Number(dia.slice(8))}, às ${horaTexto(minutosAgoraSP(new Date(inicioMs)))}`;
}

/** D28. */
export const AGRADECE_O_RETORNO = "tudo bem, obrigado pelo retorno";

/** W3, the per-message limit. */
export const VOU_CHAMAR_ALGUEM = "Vou chamar alguém da equipe para te ajudar com isso.";

/** D6 after the fixed sentence above: the wording waits on the owner; `null` = not said. `{quando}` = return. */
export const FRASE_DA_VOLTA: string | null = null;

/** O5: empty transcription or a non-speech marker. */
export const NAO_ENTENDI_O_AUDIO = "Não consegui entender o áudio. Pode me escrever o que precisa?";

const O_QUE: Partial<Record<TipoDeMensagem, string>> = { audio: "o áudio", image: "a imagem", video: "o vídeo" };

/** O4: `vez` = consecutive failed rounds, from 1. From the 2nd on the media is named by type. */
export function textoDaMidiaQueFalhou(vez: number, tipo: TipoDeMensagem): string {
  const oQue = O_QUE[tipo] ?? "o arquivo";
  if (vez <= 1) return PEDE_DE_NOVO;
  if (vez === 2) return `Não estou conseguindo baixar ${oQue}. Pode me mandar por escrito, por favor?`;
  return `Como te disse, não estou conseguindo baixar ${oQue}. Pode me mandar por escrito, por favor?`;
}

/** O6, the company's banner. */
export const AVISOS_NAO_CHEGAM = "Os avisos não estão chegando no número de avisos. Confira o número cadastrado.";
