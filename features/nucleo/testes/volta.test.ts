// D6: a person called outside business hours, the model is told when the team is back.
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
  test("outside business hours the tool says when the team is back; inside, nothing", async () => {
    expect(await chamar("amanhã, terça, às 9h")).toContain("diga que a equipe volta amanhã, terça, às 9h.");
    expect(await chamar(null)).not.toContain("expediente");
  });
});
