import { describe, expect, it } from "vitest";
import { classificarEnvio, lerMensagens, textoDaMensagem, tipoNoWhatsApp } from "./evolution-respostas";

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

describe("messages with buttons", () => {
  it("reads title, body, footer and buttons of a company template", () => {
    expect(
      textoDaMensagem({
        templateMessage: {
          hydratedTemplate: {
            hydratedTitleText: "Consulta",
            hydratedContentText: "Sua consulta é amanhã.",
            hydratedFooterText: "Clínica",
            hydratedButtons: [
              { quickReplyButton: { displayText: "Confirmar", id: "1" }, index: 0 },
              { urlButton: { displayText: "Ver mapa", url: "https://exemplo.com" }, index: 1 },
            ],
          },
        },
      }),
    ).toBe("Consulta\n\nSua consulta é amanhã.\n\nClínica\n\n[Confirmar] [Ver mapa: https://exemplo.com]");
  });
  it("reads the interactive, buttons and list shapes", () => {
    expect(
      textoDaMensagem({
        interactiveMessage: {
          body: { text: "Escolha" },
          nativeFlowMessage: { buttons: [{ name: "quick_reply", buttonParamsJson: '{"display_text":"Sim"}' }, { buttonParamsJson: "quebrado" }] },
        },
      }),
    ).toBe("Escolha\n\n[Sim]");
    expect(textoDaMensagem({ buttonsMessage: { contentText: "Oi", buttons: [{ buttonText: { displayText: "Ok" } }] } })).toBe("Oi\n\n[Ok]");
    expect(textoDaMensagem({ listMessage: { title: "Menu", description: "Opções\u000bdo dia", buttonText: "Abrir" } })).toBe("Menu\n\nOpções\ndo dia\n\n[Abrir]");
  });
  it("answers empty for what it does not know, so the label stays", () => {
    expect(textoDaMensagem({ pollCreationMessage: {} })).toBe("");
    expect(textoDaMensagem(undefined)).toBe("");
  });
});
