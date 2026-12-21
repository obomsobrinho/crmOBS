// T3B-22: approved `perguntas` rows become knowledge questions. Invented bakery rows only.
import { describe, expect, test } from "vitest";
import { perguntasDaPlanilha, type LinhaDePergunta } from "./perguntas";

const linha = (numero: number, campos: Partial<LinhaDePergunta> = {}): LinhaDePergunta => ({
  linha: numero,
  pergunta: "vocês entregam pao de forma?",
  respostaEsperada: "Entregamos pão de forma no bairro.",
  documento: "entregas da padaria.md",
  estilo: "zap",
  aprovada: "sim",
  ...campos,
});

describe("perguntasDaPlanilha", () => {
  test("sim converts, with trim and case ignored only on aprovada, id from the Excel row", () => {
    const r = perguntasDaPlanilha([
      linha(2, { aprovada: " SIM ", pergunta: " vocês entregam pao de forma? " }),
      linha(12, { pergunta: "tem bolo de cenourra?" }),
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.recusadas).toBe(0);
    expect(r.perguntas[0]).toEqual({
      id: "obs-l02",
      empresa: "obs",
      pergunta: "vocês entregam pao de forma?",
      respostaEsperada: "Entregamos pão de forma no bairro.",
      documento: "entregas da padaria.md",
      estilo: "zap",
    });
    expect(r.perguntas[1].id).toBe("obs-l12");
  });

  test("the question is kept as written, typos and missing accents included", () => {
    const r = perguntasDaPlanilha([linha(3, { pergunta: "vcs tem bolo de cenourra sem açucar?" })]);
    expect(r.ok && r.perguntas[0].pergunta).toBe("vcs tem bolo de cenourra sem açucar?");
  });

  test("não and nao are skipped and counted as refused", () => {
    const r = perguntasDaPlanilha([
      linha(2, { pergunta: "aceita vale refeição?", aprovada: " NÃO " }),
      linha(3, { pergunta: "abre no domingo?", aprovada: "Nao" }),
      linha(4, { pergunta: "tem bolo de fuba?" }),
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.recusadas).toBe(2);
    expect(r.perguntas.map((p) => p.pergunta)).toEqual(["tem bolo de fuba?"]);
  });

  test("an empty or other aprovada value is an error naming the row", () => {
    const r = perguntasDaPlanilha([
      linha(5, { pergunta: "aceita vale refeição?", aprovada: "" }),
      linha(6, { pergunta: "abre no domingo?", aprovada: "talvez" }),
    ]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros).toHaveLength(2);
    expect(r.erros[0]).toContain("linha 5");
    expect(r.erros[1]).toContain("linha 6");
  });

  test("a fully empty row is ignored, neither converted nor refused", () => {
    const r = perguntasDaPlanilha([
      linha(9, { pergunta: "", respostaEsperada: "", documento: "", estilo: "", aprovada: "" }),
    ]);
    expect(r).toEqual({ ok: true, perguntas: [], recusadas: 0 });
  });

  test("formal and zap are kept as they are, nao is stored as fora", () => {
    const r = perguntasDaPlanilha([
      linha(2, { pergunta: "qual o horario de funcionamento?", estilo: "formal", documento: "horarios.md" }),
      linha(3, { pergunta: "abre sabado?", estilo: "zap", documento: "horarios.md" }),
      linha(4, {
        pergunta: "aceita pix?",
        estilo: "nao",
        documento: "(nenhum documento)",
        respostaEsperada: "Aceitamos pix na entrega.",
      }),
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.perguntas.map((p) => p.estilo)).toEqual(["formal", "zap", "fora"]);
  });

  test("any other style is an error naming the row", () => {
    const r = perguntasDaPlanilha([linha(4, { estilo: "informal" })]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros).toHaveLength(1);
    expect(r.erros[0]).toContain("linha 4");
    expect(r.erros[0]).toContain("informal");
  });

  test("a document cell starting with (nenhum becomes null", () => {
    const r = perguntasDaPlanilha([
      linha(5, {
        pergunta: "aceita pix?",
        estilo: "nao",
        documento: "(nenhum documento, resposta fora)",
        respostaEsperada: "Aceitamos pix na entrega.",
      }),
    ]);
    expect(r.ok && r.perguntas[0].documento).toBeNull();
  });

  test("style nao needs (nenhum and formal/zap need a real document", () => {
    const r = perguntasDaPlanilha([
      linha(3, { pergunta: "aceita pix?", estilo: "nao", documento: "pagamentos.md" }),
      linha(4, { pergunta: "qual o horario?", estilo: "formal", documento: "(nenhum documento)" }),
      linha(5, { pergunta: "abre sabado?", estilo: "zap", documento: "(nenhum documento)" }),
    ]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros).toHaveLength(3);
    expect(r.erros[0]).toContain("linha 3");
    expect(r.erros[1]).toContain("linha 4");
    expect(r.erros[2]).toContain("linha 5");
  });

  test("the trailing marker is removed from the expected answer", () => {
    const r = perguntasDaPlanilha([
      linha(6, {
        pergunta: "aceita pix?",
        estilo: "nao",
        documento: "(nenhum documento)",
        respostaEsperada: "Aceitamos pix na entrega (não está nos documentos)",
      }),
      linha(7, {
        pergunta: "qual o aviso do bolo de cenourra?",
        estilo: "formal",
        documento: "bolos.md",
        respostaEsperada: "O aviso (não está nos documentos) vale só para encomendas grandes.",
      }),
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.perguntas[0].respostaEsperada).toBe("Aceitamos pix na entrega");
    expect(r.perguntas[1].respostaEsperada).toBe("O aviso (não está nos documentos) vale só para encomendas grandes.");
  });

  test("an empty question, answer or document is an error", () => {
    const r = perguntasDaPlanilha([
      linha(3, { pergunta: "" }),
      linha(4, { pergunta: "tem bolo de fuba?", respostaEsperada: "" }),
      linha(5, { pergunta: "abre no domingo?", documento: "" }),
    ]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros).toHaveLength(3);
    expect(r.erros[0]).toContain("linha 3");
    expect(r.erros[1]).toContain("linha 4");
    expect(r.erros[2]).toContain("linha 5");
  });

  test("two approved questions with the same text are an error naming both rows", () => {
    const r = perguntasDaPlanilha([linha(3), linha(8, { respostaEsperada: "Entregamos sim, no bairro." })]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros).toHaveLength(1);
    expect(r.erros[0]).toContain("linha 8");
    expect(r.erros[0]).toContain("linha 3");
  });

  test("a refused row is not validated beyond the aprovada column", () => {
    const r = perguntasDaPlanilha([
      linha(2),
      linha(3, { aprovada: "não", respostaEsperada: "", documento: "", estilo: "inventado" }),
    ]);
    expect(r).toEqual({
      ok: true,
      perguntas: [
        {
          id: "obs-l02",
          empresa: "obs",
          pergunta: "vocês entregam pao de forma?",
          respostaEsperada: "Entregamos pão de forma no bairro.",
          documento: "entregas da padaria.md",
          estilo: "zap",
        },
      ],
      recusadas: 1,
    });
  });

  test("a single bad row converts nothing", () => {
    const r = perguntasDaPlanilha([linha(2), linha(3, { pergunta: "tem bolo de fuba?", estilo: "informal" })]);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros).toHaveLength(1);
    expect(r.erros[0]).toContain("linha 3");
    expect(r).not.toHaveProperty("perguntas");
  });
});
