// T3B-21: the owner's sheet becomes the labels file. Invented rows only.
import { describe, expect, test } from "vitest";
import { linhaDaAbaDeCampanha, linhaDaPlanilha, rodadasDeCampanha, rotulosDaAbaDeCampanha, rotulosDaPlanilha, type RodadaReal } from "./rotulos";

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
        aba: "atendimento",
        motor: "nucleo",
        conversa: [...RODADA.antes, { de: "cliente", texto: "quanto custa?" }, { de: "cliente", texto: "e tem teste?" }],
        resposta: "Tem teste grátis de 7 dias.",
        rotulo: "certo",
      },
      expect.objectContaining({ id: "exec-1:atual", motor: "atual", resposta: "Custa R$ 999.", rotulo: "errado", respostaCerta: "O valor eu confirmo com a equipe." }),
    ]);
  });

  test("the origin of the label is kept; an unknown origin converts nothing", () => {
    const r = rotulosDaPlanilha([{ ...base, rotuloAtual: "errado", origem: "você respondeu" }], [RODADA]);
    expect(r.ok && r.rotulos[0].origem).toBe("dono");
    expect(rotulosDaPlanilha([{ ...base, rotuloAtual: "errado", origem: "alguém" }], [RODADA]).ok).toBe(false);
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

describe("campaign tab", () => {
  const msg = (id: number, user: string | null, bot: string | null, tipo: string | null = null) => ({
    id,
    user_message: user,
    bot_message: bot,
    message_type: tipo,
    created_at: `2026-12-10T12:0${id}:00.000Z`,
  });

  test("one row per AI reply to something the lead wrote, opener as context only", () => {
    const { rodadas, vazias } = rodadasDeCampanha("c:aa:bb", "Oi! Somos a Casa Exemplo.", [
      msg(1, "quem é?", null),
      msg(2, "e quanto custa?", "Somos uma empresa de teste. O preço eu confirmo."),
      msg(3, "não tenho interesse", "Tudo bem, obrigado!"),
    ]);
    expect(vazias).toBe(0);
    expect(rodadas.map((r) => r.id)).toEqual(["c:aa:bb:2", "c:aa:bb:3"]);
    expect(rodadas[0].cliente).toEqual(["quem é?", "e quanto custa?"]);
    expect(rodadas[0].antes).toEqual([{ de: "ia", texto: "Oi! Somos a Casa Exemplo." }]);
    expect(rodadas[1].antes.map((l) => l.de)).toEqual(["ia", "cliente", "cliente", "ia"]);
  });

  test("a stored blank reply is counted, a person's reply and a reminder never become rows", () => {
    const { rodadas, vazias } = rodadasDeCampanha("c:aa:bb", null, [
      msg(1, "oi", "   "),
      msg(2, "alguém aí?", "Olá, sou da equipe.", "manual"),
      msg(3, "ok", "Lembrete do horário.", "lembrete"),
      msg(4, "obrigado", "De nada!"),
    ]);
    expect(vazias).toBe(1);
    expect(rodadas).toHaveLength(1);
    expect(rodadas[0].antes.map((l) => l.de)).toEqual(["cliente", "cliente", "time"]);
    expect(rodadas[0].cliente).toEqual(["ok", "obrigado"]);
  });

  test("labels keep the tab; a bad label stops the conversion", () => {
    const [r] = rodadasDeCampanha("c:aa:bb", "Oi!", [msg(1, "quem é?", "Somos a Casa Exemplo.")]).rodadas;
    const l = linhaDaAbaDeCampanha(r, "10/12 09:00");
    const ok = rotulosDaAbaDeCampanha([{ ...l, rotulo: "Errado", certa: "Somos a Casa Exemplo, de teste." }], [r]);
    expect(ok.ok && ok.rotulos[0]).toMatchObject({ aba: "campanha", motor: "atual", rotulo: "errado", respostaCerta: "Somos a Casa Exemplo, de teste." });
    expect(rotulosDaAbaDeCampanha([{ ...l, rotulo: "talvez" }], [r]).ok).toBe(false);
    const regra = rotulosDaAbaDeCampanha([{ ...l, rotulo: "certo", origem: "regra sua (prompt ou decisão)" }], [r]);
    expect(regra.ok && regra.rotulos[0].origem).toBe("regra");
    expect(rotulosDaAbaDeCampanha([{ ...l, rotulo: "certo", origem: "outra" }], [r]).ok).toBe(false);
    expect(rotulosDaAbaDeCampanha([{ ...l, rotulo: "" }], [r])).toEqual({ ok: true, rotulos: [] });
  });
});
