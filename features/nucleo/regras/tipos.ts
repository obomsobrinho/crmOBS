// Shared names of the agent core (docs/plano-core-agente-v6.md, sections 5 and 6).
export type NucleoModo = "desligado" | "observa" | "real";

export type TipoDeEvento =
  | "mensagem"
  | "orientacao"
  | "mensagem_do_time"
  | "lembrete"
  // No producer in phase 2: the AI starts no other message yet (owner W1/W2). Kept for Follow-up.
  | "retomada"
  | "volta_da_ia"
  | "pedido_venceu";

export type TipoDeMensagem =
  | "text"
  | "audio"
  | "image"
  | "video"
  | "document"
  | "sticker"
  | "location"
  | "contact"
  | "reaction"
  | "other";

export type EstadoDaParte = "pendente" | "enviando" | "aceita" | "recusada" | "desconhecida" | "descartada";

export type Parte = {
  id: number;
  parte: number;
  estado: EstadoDaParte;
  whatsappId: string | null;
  conteudo: string;
  /** When it entered `enviando` (ms). */
  enviandoEm: number | null;
};
