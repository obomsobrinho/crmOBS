import { describe, expect, it } from "vitest";
import { confirmaDireto, confirmaOpcao, type Proposta } from "./confirmacao";

const agora = Date.parse("2026-12-14T12:00:00Z");
const p: Proposta = {
  estado: "aberta",
  expiraEm: "2026-12-15T12:00:00Z",
  opcoes: [{ id: 1, servico: "Corte", inicio: "2026-12-18T13:00:00Z", versaoDaConversa: 4 }],
};
const escolhe = (versaoDoCliente: number | null, proposta: Proposta | null = p, opcaoId = 1) =>
  confirmaOpcao({ proposta, opcaoId, agora, versaoDoCliente });

describe("confirmation", () => {
  it("an option offered in this round cannot be booked in the same round", () => {
    expect(escolhe(4)).toEqual({ ok: false, motivo: "sem_resposta_nova" });
    expect(escolhe(5)).toMatchObject({ ok: true });
  });
  it("a stale option is refused", () => {
    expect(escolhe(9, { ...p, expiraEm: "2026-12-14T11:00:00Z" })).toEqual({ ok: false, motivo: "vencida" });
    expect(escolhe(9, { ...p, estado: "substituida" })).toEqual({ ok: false, motivo: "sem_proposta" });
    expect(escolhe(9, p, 7)).toEqual({ ok: false, motivo: "sem_opcao" });
    expect(escolhe(9, null)).toEqual({ ok: false, motivo: "sem_proposta" });
  });
  it("the direct path needs a customer message in the round and a free slot inside the rules", () => {
    expect(confirmaDireto({ temMensagemDoCliente: false, validacao: "ok" })).toMatchObject({ ok: false });
    expect(confirmaDireto({ temMensagemDoCliente: true, validacao: "antecedencia" })).toMatchObject({ ok: false });
    expect(confirmaDireto({ temMensagemDoCliente: true, validacao: "ok" })).toEqual({ ok: true });
  });
});
