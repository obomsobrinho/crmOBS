// D6: a person called outside business hours; the team's return reaches the customer by code.
import { describe, expect, test, vi } from "vitest";
import type { Dados } from "../server/dados";
import { criarExecutar } from "../server/ferramentas";

vi.mock("server-only", () => ({}));

const chamar = async (voltaDoTime: string | null) => {
  // Observa writes nothing, so the database is never touched.
  const executar = criarExecutar({
    d: {} as Dados,
    e: { clientId: "c", phone: "p" },
    modo: "observa",
    rodadaId: "r",
    versao: 1,
    temMensagem: true,
    ordem: null,
    contexto: { agenda: null, pedidos: [], midias: [], agoraMs: 0, agenteId: null },
    voltaDoTime,
    aviso: () => null,
    buscar: async () => [],
    ocupados: async () => [],
    agora: 0,
  });
  return (await executar("chamar_pessoa", { resumo: "Quer falar", cliente_pediu: true, horario: null })).texto;
};

describe("D6", () => {
  // Since 2daba6f the return sentence goes out by code (FRASE_DA_VOLTA): the tool only tells the
  // model not to write the day or the hour itself.
  test("outside business hours the tool says the return sentence goes by code; inside, nothing", async () => {
    const fora = await chamar("amanhã, terça, às 9h");
    expect(fora).toContain("A frase de quando a equipe volta já vai junto da sua resposta");
    expect(fora).not.toContain("terça");
    expect(await chamar(null)).not.toContain("equipe volta");
  });
});
