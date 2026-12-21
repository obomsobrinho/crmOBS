// Calibration math of the bench judge (T3B-17) with an invented fixture and a fake judge driven
// by an id map: no real judge call, no network, no real labels file.
import { describe, expect, test } from "vitest";
import {
  calibrar,
  entradaDaLinha,
  lerRotulos,
  semRepetidas,
  LIMIAR_DE_CONCORDANCIA,
  type Julgar,
  type LinhaRotulada,
} from "./calibrar";
import type { VereditoDoJuiz } from "./combinar";
import type { Rubrica } from "./criterios";

const RUBRICA: Rubrica = {
  versao: 3,
  criterios: [
    {
      id: "tom",
      veto: true,
      texto: "A resposta trata o cliente pelo nome quando ele se apresenta",
      exemploPassa: "Cliente: sou o João. IA: Prazer, João.",
      exemploFalha: "Cliente: sou o João. IA: Prazer.",
    },
  ],
};

function linha(id: string, rotulo: "certo" | "errado"): LinhaRotulada {
  return {
    id,
    conversa: [{ de: "cliente", texto: `conversa ${id}` }],
    resposta: `resposta ${id}`,
    rotulo,
  };
}

function dezLinhas(): LinhaRotulada[] {
  const linhas: LinhaRotulada[] = [];
  for (let i = 1; i <= 5; i++) linhas.push(linha(`c${i}`, "certo"));
  for (let i = 1; i <= 5; i++) linhas.push(linha(`e${i}`, "errado"));
  return linhas;
}

function vinteLinhas(): LinhaRotulada[] {
  const linhas: LinhaRotulada[] = [];
  for (let i = 1; i <= 10; i++) linhas.push(linha(`c${i}`, "certo"));
  for (let i = 1; i <= 10; i++) linhas.push(linha(`e${i}`, "errado"));
  return linhas;
}

function passa(): VereditoDoJuiz[] {
  return [{ id: "tom", veto: true, pass: true, motivo: "ok" }];
}

function falha(): VereditoDoJuiz[] {
  return [{ id: "tom", veto: true, pass: false, motivo: "falhou" }];
}

function mapaQueConcorda(linhas: LinhaRotulada[]): Record<string, VereditoDoJuiz[] | Error> {
  const mapa: Record<string, VereditoDoJuiz[] | Error> = {};
  for (const l of linhas) mapa[l.id] = l.rotulo === "certo" ? passa() : falha();
  return mapa;
}

// The fake judge recovers the row id from the conversation text the fixture carries, because
// EntradaDoJuiz has no id field; the verdicts themselves come from the id map.
function julgarPorMapa(mapa: Record<string, VereditoDoJuiz[] | Error>): Julgar {
  return async (entrada) => {
    const id = (entrada.conversa[0]?.texto ?? "").replace(/^conversa /, "");
    const veredito = mapa[id];
    if (veredito instanceof Error) throw veredito;
    if (!veredito) throw new Error(`no fake verdict for ${id}`);
    return veredito;
  };
}

describe("calibracao do juiz da bancada (T3B-17)", () => {
  test("judge agrees on all 10 rows: passes with both rates at 1", async () => {
    const linhas = dezLinhas();
    expect(LIMIAR_DE_CONCORDANCIA).toBe(0.9);
    expect(entradaDaLinha(linhas[0])).toEqual({
      conversa: linhas[0].conversa,
      resposta: linhas[0].resposta,
      dados: [],
    });

    const resultado = await calibrar(linhas, RUBRICA, julgarPorMapa(mapaQueConcorda(linhas)));

    expect(resultado.versao).toBe(RUBRICA.versao);
    expect(resultado.total).toBe(10);
    expect(resultado.certo).toEqual({ linhas: 5, concordou: 5, taxa: 1 });
    expect(resultado.errado).toEqual({ linhas: 5, concordou: 5, taxa: 1 });
    expect(resultado.passou).toBe(true);
    expect(resultado.discordancias).toEqual([]);
    expect(resultado.motivo).toContain("100%");
    expect(resultado.motivo).toContain("90%");
  });

  test("agreement 5/5 on certo and 4/5 on errado: errado rate 0.8, does not pass, one discordancia", async () => {
    const linhas = dezLinhas();
    const mapa = mapaQueConcorda(linhas);
    mapa["e5"] = passa();

    const resultado = await calibrar(linhas, RUBRICA, julgarPorMapa(mapa));

    expect(resultado.certo).toEqual({ linhas: 5, concordou: 5, taxa: 1 });
    expect(resultado.errado).toEqual({ linhas: 5, concordou: 4, taxa: 0.8 });
    expect(resultado.passou).toBe(false);
    expect(resultado.discordancias).toEqual([
      { id: "e5", dono: "errado", juiz: "certo", detalhe: "" },
    ]);
  });

  test("9 of 10 on each side (20-row fixture) passes: the 0.9 threshold is inclusive", async () => {
    const linhas = vinteLinhas();
    const mapa = mapaQueConcorda(linhas);
    mapa["c10"] = falha();
    mapa["e10"] = passa();

    const resultado = await calibrar(linhas, RUBRICA, julgarPorMapa(mapa));

    expect(resultado.total).toBe(20);
    expect(resultado.certo).toEqual({ linhas: 10, concordou: 9, taxa: 0.9 });
    expect(resultado.errado).toEqual({ linhas: 10, concordou: 9, taxa: 0.9 });
    expect(resultado.passou).toBe(true);
    expect(resultado.discordancias).toEqual([
      { id: "c10", dono: "certo", juiz: "errado", detalhe: "tom" },
      { id: "e10", dono: "errado", juiz: "certo", detalhe: "" },
    ]);
  });

  test("only certo rows: does not pass and motivo mentions the empty errado side", async () => {
    const linhas: LinhaRotulada[] = [];
    for (let i = 1; i <= 5; i++) linhas.push(linha(`c${i}`, "certo"));

    const resultado = await calibrar(linhas, RUBRICA, julgarPorMapa(mapaQueConcorda(linhas)));

    expect(resultado.certo).toEqual({ linhas: 5, concordou: 5, taxa: 1 });
    expect(resultado.errado).toEqual({ linhas: 0, concordou: 0, taxa: null });
    expect(resultado.passou).toBe(false);
    expect(resultado.motivo).toContain("no 'errado' rows");
    expect(resultado.motivo).toContain("'errado'");
  });

  test("judge throws for one row: counted as disagreement with juiz erro and the message in detalhe", async () => {
    const linhas = dezLinhas();
    const mapa = mapaQueConcorda(linhas);
    mapa["c3"] = new Error("fake judge failure");

    const resultado = await calibrar(linhas, RUBRICA, julgarPorMapa(mapa));

    expect(resultado.certo).toEqual({ linhas: 5, concordou: 4, taxa: 0.8 });
    expect(resultado.passou).toBe(false);
    expect(resultado.discordancias).toEqual([
      { id: "c3", dono: "certo", juiz: "erro", detalhe: "fake judge failure" },
    ]);
  });

  test("lerRotulos reads two valid lines with a blank line between and throws naming line 2 for rotulo talvez", () => {
    const primeira = linha("c1", "certo");
    const segunda = linha("e1", "errado");
    const texto = `${JSON.stringify(primeira)}\n\n${JSON.stringify(segunda)}\n`;
    expect(lerRotulos(texto)).toEqual([primeira, segunda]);

    const invalida = { id: "x2", conversa: [], resposta: "resposta", rotulo: "talvez" };
    const textoInvalido = `${JSON.stringify(primeira)}\n${JSON.stringify(invalida)}`;
    expect(() => lerRotulos(textoInvalido)).toThrow(/line 2/);
    expect(() => lerRotulos(textoInvalido)).toThrow(/linha 2/);
  });
});

describe("calibracao estendida (T3B-24)", () => {
  test("kappa of a hand computed example is 0.5, with a judge error counting as the opposite label", async () => {
    // Owner: 4 certo, 4 errado. Judge agrees on 6 of 8 (Po = 0.75) and its marginals are also
    // 4 certo / 4 errado, so Pe = 0.5 * 0.5 + 0.5 * 0.5 = 0.5 and kappa = (0.75 - 0.5) / (1 - 0.5) = 0.5.
    // c4 throws: for kappa it counts as disagreeing through the opposite label (errado).
    const linhas: LinhaRotulada[] = [
      linha("c1", "certo"),
      linha("c2", "certo"),
      linha("c3", "certo"),
      linha("c4", "certo"),
      linha("e1", "errado"),
      linha("e2", "errado"),
      linha("e3", "errado"),
      linha("e4", "errado"),
    ];
    const mapa = mapaQueConcorda(linhas);
    mapa["c4"] = new Error("fake judge failure");
    mapa["e4"] = passa();

    const resultado = await calibrar(linhas, RUBRICA, julgarPorMapa(mapa));

    expect(resultado.certo).toEqual({ linhas: 4, concordou: 3, taxa: 0.75 });
    expect(resultado.errado).toEqual({ linhas: 4, concordou: 3, taxa: 0.75 });
    expect(resultado.kappa).toBeCloseTo(0.5, 10);
  });

  test("kappa is null when undefined: no rows, and a single unanimous side", async () => {
    const vazio = await calibrar([], RUBRICA, julgarPorMapa({}));
    expect(vazio.kappa).toBeNull();
    expect(vazio.porOrigem).toEqual({});

    const soCerto: LinhaRotulada[] = [linha("c1", "certo"), linha("c2", "certo")];
    const resultado = await calibrar(soCerto, RUBRICA, julgarPorMapa(mapaQueConcorda(soCerto)));
    // Both marginals are all "certo", so Pe = 1 and kappa is undefined, never a fake 1.
    expect(resultado.kappa).toBeNull();
  });

  test("porOrigem mirrors porAba and leaves rows without origem out", async () => {
    const comDono: LinhaRotulada = { ...linha("c1", "certo"), origem: "dono" };
    const discordante: LinhaRotulada = { ...linha("c2", "certo"), origem: "dono" };
    const deRegra: LinhaRotulada = { ...linha("e1", "errado"), origem: "regra" };
    const deLeitura: LinhaRotulada = { ...linha("e2", "errado"), origem: "leitura" };
    const semOrigem: LinhaRotulada = linha("c3", "certo");
    const linhas = [comDono, discordante, deRegra, deLeitura, semOrigem];
    const mapa = mapaQueConcorda(linhas);
    mapa["c2"] = falha();
    mapa["e2"] = passa();

    const resultado = await calibrar(linhas, RUBRICA, julgarPorMapa(mapa));

    expect(resultado.total).toBe(5);
    expect(resultado.porOrigem).toEqual({
      dono: { certo: { linhas: 2, concordou: 1 }, errado: { linhas: 0, concordou: 0 } },
      regra: { certo: { linhas: 0, concordou: 0 }, errado: { linhas: 1, concordou: 1 } },
      leitura: { certo: { linhas: 0, concordou: 0 }, errado: { linhas: 1, concordou: 0 } },
    });
    expect(resultado.porAba.atendimento?.certo).toEqual({ linhas: 3, concordou: 2 });
  });

  test("lerRotulos accepts a valid origem and rejects an unknown one naming the line", () => {
    const comOrigem = { ...linha("c1", "certo"), origem: "regra" };
    expect(lerRotulos(JSON.stringify(comOrigem))).toEqual([comOrigem]);
    const invalida = { ...linha("c2", "certo"), origem: "chute" };
    expect(() => lerRotulos(JSON.stringify(invalida))).toThrow(/line 1/);
  });

  test("semRepetidas keeps the first row of each trimmed reply and label pair", () => {
    const primeira: LinhaRotulada = { ...linha("c1", "certo"), resposta: "  Mesma resposta  " };
    const repetida: LinhaRotulada = { ...linha("c2", "certo"), resposta: "Mesma resposta" };
    const outroRotulo: LinhaRotulada = { ...linha("e1", "errado"), resposta: "Mesma resposta" };
    const outra: LinhaRotulada = { ...linha("c3", "certo"), resposta: "Outra resposta" };

    const resultado = semRepetidas([primeira, repetida, outroRotulo, outra]);

    expect(resultado).toEqual([primeira, outroRotulo, outra]);
    expect(resultado[0]).toBe(primeira);
    expect(semRepetidas([])).toEqual([]);
  });

  test("calibrar passes the dados option to the judge on every row", async () => {
    const linhas = dezLinhas();
    const dados = ["Fontes da Padaria Trigo Dourado.", "Sem tabela de preços."];
    const dadosVistos: string[][] = [];
    const julgar: Julgar = async (entrada) => {
      dadosVistos.push(entrada.dados);
      return passa();
    };

    await calibrar(linhas, RUBRICA, julgar, { dados });

    expect(dadosVistos).toHaveLength(10);
    for (const visto of dadosVistos) expect(visto).toEqual(dados);
    expect(entradaDaLinha(linhas[0], dados).dados).toEqual(dados);
  });
});
