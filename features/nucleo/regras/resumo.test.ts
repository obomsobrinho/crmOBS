import { describe, expect, it } from "vitest";
import {
  corteDoResumo,
  janelaDoHistorico,
  lotePulavel,
  montarEntradaDoJob,
  precisaResumir,
} from "./resumo";

const ids = (n: number, de = 1) => Array.from({ length: n }, (_, i) => de + i);

describe("T3-02 summary rules", () => {
  it("30 messages do not trigger and 31 do", () => {
    expect(precisaResumir(30)).toBe(false);
    expect(precisaResumir(31)).toBe(true);
  });

  it("the cut leaves the newest 10 in the window", () => {
    const { ateMensagemId, janela } = corteDoResumo(ids(31));
    expect(ateMensagemId).toBe(21);
    expect(janela).toEqual(ids(10, 22));
    expect(corteDoResumo(ids(10)).ateMensagemId).toBeNull();
  });

  it("a skipped filler batch", () => {
    expect(lotePulavel(["ok", "obrigado"])).toBe(true);
    expect(lotePulavel(["quero marcar para amanhã de manhã"])).toBe(false);
  });

  it("the window never leaves a gap or an overlap against the summary", () => {
    for (const total of [0, 1, 10, 11, 30, 31, 60, 61, 90, 120]) {
      const todas = ids(total).map((id) => ({ id }));
      const { ateMensagemId } = corteDoResumo(ids(total));
      const janela = janelaDoHistorico(todas, ateMensagemId);
      const cobertas = ateMensagemId === null ? [] : todas.filter((m) => m.id <= ateMensagemId);
      const uniao = [...cobertas.map((m) => m.id), ...janela.map((m) => m.id)];
      // Every message exactly once, except the cap of 60 keeps only the newest window.
      expect(new Set(uniao).size).toBe(uniao.length);
      if (ateMensagemId !== null && total - ateMensagemId <= 60) {
        expect(uniao).toEqual(ids(total));
      }
      if (ateMensagemId === null) {
        expect(janela.map((m) => m.id)).toEqual(ids(total).slice(-24));
      }
    }
  });

  it("masking applied in the job input, previous summary first", () => {
    const entrada = montarEntradaDoJob({
      resumoAnterior: "Cliente pediu preço",
      mensagens: [{ id: 1, texto: "minha senha é abc123 e 4111 1111 1111 1111" }],
    });
    expect(entrada.startsWith("RESUMO ANTERIOR:")).toBe(true);
    expect(entrada).not.toContain("abc123");
    expect(entrada).not.toContain("4111 1111 1111 1111");
  });
});
