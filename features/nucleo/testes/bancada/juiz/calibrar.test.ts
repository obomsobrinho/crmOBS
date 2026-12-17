// Calibration math of the bench judge (T3B-17) with an invented fixture and a fake judge driven
// by an id map: no real judge call, no network, no real labels file.
import { describe, expect, test } from "vitest";
import {
  calibrar,
  entradaDaLinha,
  lerRotulos,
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
