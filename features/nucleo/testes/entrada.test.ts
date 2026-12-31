// R4 (O9): a sticker, a location, a contact and a reaction open no turn, but the model sees that
// they arrived. This is the entry path (receberEntrada) and the history builder the core uses.
import { describe, expect, it, vi } from "vitest";
import { abreTurno } from "../regras/entrada";
import { ROTULO_SEM_TURNO } from "../regras/textos";
import type { Rpc } from "../server/dados";
import { receberEntrada, type CorpoDaEntrada } from "../server/entrada";

vi.mock("server-only", () => ({}));

const TIPOS = ["sticker", "location", "contact", "reaction"] as const;

function falso() {
  const chamadas: { fn: string; args: Record<string, unknown> }[] = [];
  const rpc: Rpc = async (fn, args) => {
    chamadas.push({ fn, args });
    if (fn === "nucleo_empresa")
      return { id: "empresa-1", modo: "real", instancia: "inst", avisos: null, nome: "Empresa", real_desde: null };
    if (fn === "nucleo_receber") return [{ novo: true, evento_id: 1, chat_message_id: 2, pronta_em: null }];
    return null;
  };
  return { rpc, chamadas };
}

const corpo = (type: CorpoDaEntrada["type"]): CorpoDaEntrada => ({
  instance: "inst",
  message_id: "m1",
  from: "5511900000002@s.whatsapp.net",
  from_me: false,
  timestamp: 1,
  type,
  text: null,
});

describe("O9 what arrives without opening a turn", () => {
  for (const tipo of TIPOS) {
    it(`${tipo} is saved with its label and opens no turn`, async () => {
      const { rpc, chamadas } = falso();
      const r = await receberEntrada(rpc, corpo(tipo));
      expect(r).toEqual({ status: "recebida", acordar: null });
      expect(abreTurno(tipo)).toBe(false);
      const receber = chamadas.find((c) => c.fn === "nucleo_receber");
      expect(receber?.args.p_texto).toBe(ROTULO_SEM_TURNO[tipo]);
      expect(receber?.args.p_abre_turno).toBe(false);
    });
  }

  it("a message with buttons is saved with its text and opens no turn", async () => {
    const { rpc, chamadas } = falso();
    const message = { templateMessage: { hydratedTemplate: { hydratedContentText: "Seu pedido saiu." } } };
    const r = await receberEntrada(rpc, { ...corpo("other"), message });
    expect(r.acordar).toBeNull();
    const receber = chamadas.find((c) => c.fn === "nucleo_receber");
    expect(receber?.args.p_texto).toBe("Seu pedido saiu.");
    expect(receber?.args.p_tipo_da_mensagem).toBe("other");
    expect(receber?.args.p_abre_turno).toBe(false);
  });

  it("an unknown message keeps the label", async () => {
    const { rpc, chamadas } = falso();
    await receberEntrada(rpc, { ...corpo("other"), message: { pollCreationMessage: {} } });
    expect(chamadas.find((c) => c.fn === "nucleo_receber")?.args.p_texto).toBe(ROTULO_SEM_TURNO.other);
  });
});
