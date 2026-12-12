import { describe, expect, it } from "vitest";
import { classificarEnvio, lerMensagens, tipoNoWhatsApp } from "./evolution-respostas";

describe("Evolution answers", () => {
  it("tells accepted, refused and unknown apart", () => {
    expect(classificarEnvio(201, { key: { id: "A1" } })).toEqual({ resultado: "aceita", whatsappId: "A1", erro: null });
    expect(classificarEnvio(400, {}).resultado).toBe("recusada");
    expect(classificarEnvio(503, {}).resultado).toBe("desconhecida");
    expect(classificarEnvio(null, null, "ECONNREFUSED").resultado).toBe("recusada");
    expect(classificarEnvio(null, null, "TimeoutError").resultado).toBe("desconhecida");
  });
  it("reads the records of findMessages and skips incomplete ones", () => {
    const r = lerMensagens({
      messages: {
        pages: 2,
        records: [
          { key: { id: "A", remoteJid: "55@s.whatsapp.net", fromMe: false }, pushName: "Ana", messageType: "conversation", message: { conversation: "oi" }, messageTimestamp: 10 },
          { key: { id: "B" }, messageTimestamp: 11 },
        ],
      },
    });
    expect(r.paginas).toBe(2);
    expect(r.mensagens).toEqual([{ id: "A", remoteJid: "55@s.whatsapp.net", fromMe: false, nome: "Ana", tipo: "text", texto: "oi", emMs: 10_000 }]);
    expect(tipoNoWhatsApp("stickerMessage")).toBe("sticker");
    expect(tipoNoWhatsApp("whatever")).toBe("other");
  });
});
