// Pure reading of Evolution answers used by the agent core (docs/plano-core-agente-v6.md, 4.2 and 10.3).
// Shapes: send answers `{ key: { id, remoteJid, fromMe }, ... }`; `findMessages` answers
// `{ messages: { total, pages, currentPage, records: [{ key, pushName, messageType, message,
// messageTimestamp }] } }` (checked read only on the instance, 2026-12-12).

export type ResultadoDaParte = {
  resultado: "aceita" | "recusada" | "desconhecida";
  whatsappId: string | null;
  erro: string | null;
};

// Errors raised before the request could leave: it was certainly not sent.
const NAO_SAIU = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"]);

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj => (x && typeof x === "object" ? (x as Obj) : {});
const str = (x: unknown): string | null => (typeof x === "string" && x !== "" ? x : null);

/** `status` null = no HTTP answer; then `codigoDeRede` says why. 4xx is a refusal; 5xx and timeouts are unknown. */
export function classificarEnvio(status: number | null, corpo: unknown, codigoDeRede?: string | null): ResultadoDaParte {
  if (status === null) {
    const naoSaiu = !!codigoDeRede && NAO_SAIU.has(codigoDeRede);
    return { resultado: naoSaiu ? "recusada" : "desconhecida", whatsappId: null, erro: codigoDeRede ?? "sem resposta" };
  }
  if (status >= 200 && status < 300) {
    return { resultado: "aceita", whatsappId: str(obj(obj(corpo).key).id), erro: null };
  }
  return { resultado: status < 500 ? "recusada" : "desconhecida", whatsappId: null, erro: `HTTP ${status}` };
}

export type TipoNoWhatsApp =
  | "text" | "audio" | "image" | "video" | "document" | "sticker" | "location" | "contact" | "reaction" | "other";

const TIPOS: Record<string, TipoNoWhatsApp> = {
  conversation: "text",
  extendedTextMessage: "text",
  audioMessage: "audio",
  imageMessage: "image",
  videoMessage: "video",
  documentMessage: "document",
  documentWithCaptionMessage: "document",
  stickerMessage: "sticker",
  locationMessage: "location",
  contactMessage: "contact",
  reactionMessage: "reaction",
};

export function tipoNoWhatsApp(messageType: string | null | undefined): TipoNoWhatsApp {
  return TIPOS[messageType ?? ""] ?? "other";
}

/** The customer's words inside a message object: plain text or the caption of a media. */
export function textoDaMensagem(message: unknown): string {
  const m = obj(message);
  const doc = obj(obj(obj(m.documentWithCaptionMessage).message).documentMessage);
  return (
    str(m.conversation) ??
    str(obj(m.extendedTextMessage).text) ??
    str(obj(m.imageMessage).caption) ??
    str(obj(m.videoMessage).caption) ??
    str(obj(m.documentMessage).caption) ??
    str(doc.caption) ??
    ""
  );
}

export type MensagemDaInstancia = {
  id: string;
  fromMe: boolean;
  remoteJid: string;
  nome: string | null;
  tipo: TipoNoWhatsApp;
  texto: string;
  emMs: number;
};

export function lerMensagens(corpo: unknown): { paginas: number; mensagens: MensagemDaInstancia[] } {
  const m = obj(obj(corpo).messages);
  const registros = Array.isArray(m.records) ? m.records : [];
  const mensagens = registros.flatMap((r): MensagemDaInstancia[] => {
    const reg = obj(r);
    const key = obj(reg.key);
    const id = str(key.id);
    const remoteJid = str(key.remoteJid);
    const segundos = Number(reg.messageTimestamp);
    if (!id || !remoteJid || !Number.isFinite(segundos)) return [];
    return [{
      id,
      remoteJid,
      fromMe: key.fromMe === true,
      nome: str(reg.pushName),
      tipo: tipoNoWhatsApp(str(reg.messageType)),
      texto: textoDaMensagem(reg.message),
      emMs: segundos * 1000,
    }];
  });
  return { paginas: Number(m.pages) || 1, mensagens };
}
