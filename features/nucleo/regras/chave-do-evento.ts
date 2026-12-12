// Idempotency key of a message event (spec 6.1, 4.4; F10).
import { createHash } from "node:crypto";

export function chaveDoEvento(m: {
  whatsappId: string | null | undefined;
  instancia: string;
  numero: string;
  horaDaMensagem: string;
  conteudo: string;
}): string {
  if (m.whatsappId) return m.whatsappId;
  const hash = createHash("sha256").update(m.conteudo).digest("hex").slice(0, 32);
  return `sem-id:${m.instancia}:${m.numero}:${m.horaDaMensagem}:${hash}`;
}
