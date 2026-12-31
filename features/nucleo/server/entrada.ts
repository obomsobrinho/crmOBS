// What n8n hands over (spec 4.4): the body contract and what each mode does with it (spec 18).
import { z } from "zod";
import { ehNumeroDeAvisos } from "@/lib/avisos";
import { textoDaMensagem } from "@/lib/evolution-respostas";
import { MANUAL } from "@/lib/mensagem";
import { chaveDoEvento } from "../regras/chave-do-evento";
import { abreTurno, ehGrupo } from "../regras/entrada";
import { ROTULO_SEM_TURNO } from "../regras/textos";
import { criarDados, type Rpc } from "./dados";

export const corpoDaEntrada = z.object({
  instance: z.string().min(1),
  message_id: z.string().nullish(),
  from: z.string().min(1),
  from_me: z.boolean(),
  /** `messageTimestamp` of the payload, in seconds. */
  timestamp: z.union([z.number(), z.string()]),
  type: z.enum(["text", "audio", "image", "video", "document", "sticker", "location", "contact", "reaction", "other"]),
  text: z.string().nullish(),
  /** The raw WhatsApp message, sent by n8n only for type `other`: the app reads the text of its buttons. */
  message: z.unknown().optional(),
  push_name: z.string().nullish(),
  quoted: z.object({ text: z.string().nullish(), id: z.string().nullish() }).nullish(),
  media_ref: z.string().nullish(),
  media_path: z.string().nullish(),
  mime: z.string().nullish(),
  filename: z.string().nullish(),
  /** `observa` only: the row n8n has just saved. */
  chat_message_id: z.coerce.number().int().positive().nullish(),
});
export type CorpoDaEntrada = z.infer<typeof corpoDaEntrada>;

export type ResultadoDaEntrada = {
  status: "recebida" | "repetida" | "ignorada" | "time";
  /** The conversation to wake the worker for. */
  acordar: { clientId: string; phone: string } | null;
};

const IGNORADA: ResultadoDaEntrada = { status: "ignorada", acordar: null };

export async function receberEntrada(rpc: Rpc, c: CorpoDaEntrada): Promise<ResultadoDaEntrada> {
  const d = criarDados(rpc);
  const empresa = await d.empresa({ instancia: c.instance });
  if (!empresa || empresa.modo === "desligado") return IGNORADA;
  if (ehGrupo(c.from) || ehNumeroDeAvisos(c.from, empresa.avisos)) return IGNORADA;
  // A media path is only accepted inside the company's own folder (data.md).
  const mediaPath = c.media_path && c.media_path.startsWith(`${empresa.id}/`) ? c.media_path : null;
  const e = { clientId: empresa.id, phone: c.from };
  const texto = c.text || (c.type === "other" ? textoDaMensagem(c.message) : "");
  const chave = chaveDoEvento({
    whatsappId: c.message_id,
    instancia: c.instance,
    numero: c.from,
    horaDaMensagem: String(c.timestamp),
    conteudo: `${c.type}:${texto}`,
  });

  if (c.from_me) {
    if (empresa.modo === "observa") await d.observado(e, chave);
    else {
      await d.mensagemDoTime(e, {
        chave,
        texto: texto || (ROTULO_SEM_TURNO[c.type] ?? ""),
        tipo: MANUAL,
        whatsappId: c.message_id ?? null,
        mediaPath,
      });
    }
    return { status: "time", acordar: null };
  }

  const abre = abreTurno(c.type);
  // The time the message was written (spec 8.1): WhatsApp `messageTimestamp` in seconds, as a number
  // or numeric string. An invalid timestamp stores nothing.
  const escritaSegundos = Number(c.timestamp);
  const escritaData =
    Number.isFinite(escritaSegundos) && escritaSegundos > 0 ? new Date(escritaSegundos * 1000) : null;
  const escritaEm = escritaData && Number.isFinite(escritaData.getTime()) ? escritaData.toISOString() : null;
  const r = await d.receber(e, {
    modo: empresa.modo,
    chave,
    dados: {
      legenda: texto,
      ...(escritaEm ? { escrita_em: escritaEm } : {}),
      ...(c.quoted?.text ? { citacao: c.quoted.text } : {}),
      ...(c.filename ? { arquivo: c.filename } : {}),
      ...(c.mime ? { mime: c.mime } : {}),
    },
    abreTurno: abre,
    texto: texto || (ROTULO_SEM_TURNO[c.type] ?? ""),
    nome: c.push_name ?? null,
    tipo: c.type,
    whatsappId: c.message_id ?? null,
    // `observa` writes no message: the event points to n8n's row, with what was read from a media.
    chatMessageId: empresa.modo === "observa" ? (c.chat_message_id ?? null) : null,
    mediaPath,
  });
  return { status: r.novo ? "recebida" : "repetida", acordar: abre ? e : null };
}
