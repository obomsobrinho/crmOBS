// T3B-21: the owner's sheet becomes the labels file. Invented rows only.
import { describe, expect, test } from "vitest";
import { linhaDaPlanilha, rotulosDaPlanilha, type RodadaReal } from "./rotulos";

const RODADA: RodadaReal = {
  id: "exec-1",
  inicio: "2026-12-14T12:00:00.000Z",
  antes: [
    { de: "cliente", texto: "oi" },
    { de: "ia", texto: "Oi! Como posso ajudar?" },
    { de: "time", texto: "vou ver com o financeiro" },
  ],
  cliente: ["quanto custa?", "e tem teste?"],
  nucleo: ["Tem teste grátis de 7 dias."],
  barrada: false,
  atual: ["Custa R$ 999."],
};
const QUIETO: RodadaReal = { ...RODADA, id: "exec-2", nucleo: [], atual: ["Oi!"] };

describe("linhaDaPlanilha", () => {
  test("writes who said each line and leaves the label columns empty", () => {
    const l = linhaDaPlanilha(RODADA, "14/12 09:00");
    expect(l.antes).toBe("Cliente: oi\nIA: Oi! Como posso ajudar?\nTime: vou ver com o financeiro");
    expect(l.cliente).toBe("quanto custa?\ne tem teste?");
    expect([l.rotuloNucleo, l.certaNucleo, l.rotuloAtual, l.certaAtual]).toEqual(["", "", "", ""]);
  });
  test("a quiet core and a refused reply are said, never left blank", () => {
    expect(linhaDaPlanilha(QUIETO, "x").nucleo).toBe("(ficou quieto)");
    expect(linhaDaPlanilha({ ...RODADA, barrada: true }, "x").nucleo).toMatch(/^\[a conferência barrou\] /);
  });
});

describe("rotulosDaPlanilha", () => {
  const base = linhaDaPlanilha(RODADA, "x");

  test("one label per filled engine column, with the round's conversation", () => {
    const r = rotulosDaPlanilha([{ ...base, rotuloNucleo: " Certo ", rotuloAtual: "errado", certaAtual: "O valor eu confirmo com a equipe." }], [RODADA]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rotulos).toEqual([
      {
        id: "exec-1:nucleo",
        motor: "nucleo",
        conversa: [...RODADA.antes, { de: "cliente", texto: "quanto custa?" }, { de: "cliente", texto: "e tem teste?" }],
        resposta: "Tem teste grátis de 7 dias.",
        rotulo: "certo",
      },
      expect.objectContaining({ id: "exec-1:atual", motor: "atual", resposta: "Custa R$ 999.", rotulo: "errado", respostaCerta: "O valor eu confirmo com a equipe." }),
    ]);
  });

  test("an unlabeled row is skipped", () => {
    expect(rotulosDaPlanilha([base], [RODADA])).toEqual({ ok: true, rotulos: [] });
  });

  test("any other value, an unknown id or a label on a missing reply converts nothing", () => {
    const r = rotulosDaPlanilha(
      [
        { ...base, rotuloNucleo: "talvez" },
        { ...linhaDaPlanilha(QUIETO, "x"), rotuloNucleo: "errado" },
        { ...base, id: "exec-9", rotuloAtual: "certo" },
      ],
      [RODADA, QUIETO],
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros).toHaveLength(3);
    expect(r.erros[0]).toContain("linha 2");
    expect(r.erros[1]).toContain("não existe");
    expect(r.erros[2]).toContain("exec-9");
  });
});
