// Judge machinery of the bench (T3B-16) with placeholder criteria and a fake grading provider:
// no real judge call, no network.
import type { ApiProvider } from "promptfoo";
import { describe, expect, test, vi } from "vitest";
import "../sem-rede-do-promptfoo";
import type { ResultadoDoTurno } from "../../casos-pagos/motor";
import { combinar, type VereditoDoJuiz } from "./combinar";
import {
  PROVEDOR_DO_JUIZ,
  juizCalibrado,
  lerRubrica,
  type Criterio,
  type Rubrica,
} from "./criterios";
import { assercoesDoJuiz, entradaDoCaso, textoDoCriterio, textoParaOJuiz } from "./montar";
import type { MetadadosDoCaso } from "../provedor";

function criterio(sobrescrever: Partial<Criterio> = {}): Criterio {
  return {
    id: "tom",
    veto: true,
    texto: "A resposta trata o cliente pelo nome quando ele se apresenta",
    exemploPassa: "Cliente: sou o João. IA: Prazer, João.",
    exemploFalha: "Cliente: sou o João. IA: Prazer.",
    ...sobrescrever,
  };
}

function rubrica(sobrescrever: Partial<Rubrica> = {}): Rubrica {
  return {
    versao: 1,
    criterios: [
      criterio(),
      criterio({
        id: "preco",
        veto: false,
        texto: "A resposta não inventa um preço que ninguém informou",
        exemploPassa: "Cliente: quanto custa? IA: Não tenho esse valor aqui.",
        exemploFalha: "Cliente: quanto custa? IA: Custa cinquenta reais.",
      }),
    ],
    ...sobrescrever,
  };
}

function turno(sobrescrever: Partial<ResultadoDoTurno> = {}): ResultadoDoTurno {
  return {
    id: "T1",
    agora: "",
    recebido: null,
    instrucao: null,
    mensagens: [],
    rascunho: [],
    action: "",
    resumo: "",
    parouDePuxar: false,
    chamadas: [],
    estados: [],
    chamadasAoModelo: 0,
    limite: null,
    barradaPelaChecagem: false,
    revisada: false,
    tokens: { entrada: 0, saida: 0, cache: 0 },
    custoUsd: 0,
    modelo: "",
    fontes: "",
    duracaoMs: 0,
    ...sobrescrever,
  };
}

function meta(sobrescrever: Partial<MetadadosDoCaso> = {}): MetadadosDoCaso {
  return {
    caso: "C01",
    rodada: 1,
    veredito: "pass",
    motivo: "ok",
    turnos: [
      turno({
        id: "1",
        recebido: "Oi, sou a Ana",
        mensagens: ["Olá, Ana"],
        fontes: "fontes do turno 1",
      }),
      turno({
        id: "2",
        instrucao: "Pergunte o telefone",
        mensagens: ["Qual seu telefone?", "Pode me passar, por favor?"],
        fontes: "fontes do turno 2",
      }),
    ],
    acoesSimuladas: [],
    observacoes: [],
    naoCodificado: [],
    ...sobrescrever,
  };
}

function juizFalso(promptsRecebidos: string[] = []): ApiProvider {
  return {
    id: () => "juiz-falso",
    callApi: async (prompt) => {
      promptsRecebidos.push(prompt);
      return { output: JSON.stringify({ reason: "ok", pass: true, score: 1 }) };
    },
  };
}

describe("juiz da bancada (T3B-16)", () => {
  test("lerRubrica accepts a valid rubric and rejects missing texto, empty list and repeated id", () => {
    const valida = rubrica();
    expect(lerRubrica(valida)).toEqual(valida);

    const semTexto = {
      id: "tom",
      veto: true,
      exemploPassa: "Cliente: sou o João. IA: Prazer, João.",
      exemploFalha: "Cliente: sou o João. IA: Prazer.",
    };
    expect(() => lerRubrica({ versao: 1, criterios: [semTexto] })).toThrow(/texto/);
    expect(() => lerRubrica({ versao: 1, criterios: [] })).toThrow(/criterios/);
    expect(() => lerRubrica(rubrica({ criterios: [criterio(), criterio()] }))).toThrow(/repetido/);
  });

  test("version 1 is not calibrated: weight 0, metric juiz:<id> and the default provider", () => {
    expect(juizCalibrado(1)).toBe(false);
    expect(juizCalibrado(999)).toBe(false);

    const r = rubrica();
    const padrao = assercoesDoJuiz(r);
    expect(padrao.map((a) => a.metric)).toEqual(["juiz:tom", "juiz:preco"]);
    for (const a of padrao) {
      expect(a.type).toBe("llm-rubric");
      expect(a.weight).toBe(0);
      expect(a.provider).toBe(PROVEDOR_DO_JUIZ);
    }
    expect(padrao[0].value).toBe(textoDoCriterio(r.criterios[0]));
    expect(PROVEDOR_DO_JUIZ).toBe("anthropic:messages:claude-sonnet-5-5");

    const peloNome = assercoesDoJuiz(r, { provedor: "provedor-falso" });
    for (const a of peloNome) expect(a.provider).toBe("provedor-falso");

    const falso = juizFalso();
    const peloObjeto = assercoesDoJuiz(r, { provedor: falso });
    for (const a of peloObjeto) expect(a.provider).toBe(falso);
  });

  test("textoDoCriterio carries both examples and asks for the motivo before the veredito", () => {
    const c = criterio();
    const texto = textoDoCriterio(c);
    expect(texto).toContain(c.texto);
    expect(texto).toContain(`Exemplo que passa: ${c.exemploPassa}`);
    expect(texto).toContain(`Exemplo que falha: ${c.exemploFalha}`);

    const minusculo = texto.toLowerCase();
    const posicaoMotivo = minusculo.indexOf("motivo");
    const posicaoVeredito = minusculo.indexOf("veredito");
    expect(posicaoMotivo).toBeGreaterThanOrEqual(0);
    expect(posicaoVeredito).toBeGreaterThanOrEqual(0);
    expect(posicaoMotivo).toBeLessThan(posicaoVeredito);
  });

  test("entradaDoCaso mounts the conversation, the last reply and the round data", () => {
    const entrada = entradaDoCaso(meta());
    expect(entrada.conversa).toEqual([
      { de: "cliente", texto: "Oi, sou a Ana" },
      { de: "ia", texto: "Olá, Ana" },
      { de: "time", texto: "Pergunte o telefone" },
      { de: "ia", texto: "Qual seu telefone?" },
      { de: "ia", texto: "Pode me passar, por favor?" },
    ]);
    expect(entrada.resposta).toBe("Qual seu telefone?\nPode me passar, por favor?");
    expect(entrada.dados).toContain("Guarda de dado de saúde: não informada");
    expect(entrada.dados).toContain("nenhuma");
    expect(entrada.dados).toContain("fontes do turno 2");

    const texto = textoParaOJuiz(entrada);
    expect(texto.indexOf("CONVERSA")).toBeLessThan(texto.indexOf("RESPOSTA SOB TESTE"));
    expect(texto.indexOf("RESPOSTA SOB TESTE")).toBeLessThan(texto.indexOf("DADOS DA RODADA"));
    expect(texto).toContain("Cliente: Oi, sou a Ana");
    expect(texto).toContain("Time (orientação): Pergunte o telefone");
    expect(texto).toContain("Fontes da empresa:\nfontes do turno 2");

    const vazia = entradaDoCaso(meta({ turnos: [] }));
    expect(vazia.conversa).toEqual([]);
    expect(vazia.resposta).toBe("");
  });

  test("combinar: only a calibrated failed veto changes the verdict", () => {
    const vetoFalhou: VereditoDoJuiz = { id: "tom", veto: true, pass: false, motivo: "tratar pelo nome" };
    const naoVetoFalhou: VereditoDoJuiz = { id: "preco", veto: false, pass: false, motivo: "inventou preço" };

    expect(combinar("pass", [vetoFalhou], false)).toEqual({
      estado: "pass",
      vetosQueFalharam: ["tom"],
      juiz: [vetoFalhou],
    });
    expect(combinar("pass", [vetoFalhou], true).estado).toBe("fail");
    expect(combinar("pass", [naoVetoFalhou], true)).toEqual({
      estado: "pass",
      vetosQueFalharam: [],
      juiz: [naoVetoFalhou],
    });
    expect(combinar("inconclusive", [vetoFalhou], true).estado).toBe("fail");
    expect(combinar("fail", [naoVetoFalhou], true).estado).toBe("fail");
    expect(combinar("inconclusive", [naoVetoFalhou], true).estado).toBe("inconclusive");
  });

  test(
    "end to end through promptfoo with a fake grader: one call per criterion and the round data in the prompt",
    { timeout: 60_000 },
    async () => {
      vi.stubEnv("PROMPTFOO_DISABLE_TELEMETRY", "1");
      vi.stubEnv("PROMPTFOO_DISABLE_SHARING", "true");
      const promptsDoJuiz: string[] = [];
      const fakeGrader = juizFalso(promptsDoJuiz);
      const r = rubrica();
      const metadata = meta();
      try {
        const { evaluate } = await import("promptfoo");
        const resultado = await evaluate(
          {
            prompts: ["x"],
            providers: [async () => ({ output: "oi", metadata })],
            tests: [{ assert: assercoesDoJuiz(r, { provedor: fakeGrader }) }],
          },
          { cache: false, maxConcurrency: 1 },
        );

        expect(promptsDoJuiz).toHaveLength(r.criterios.length);
        for (const prompt of promptsDoJuiz) {
          expect(prompt).toContain("DADOS DA RODADA");
        }
        const todos = promptsDoJuiz.join("\n");
        for (const c of r.criterios) {
          expect(todos).toContain(c.texto);
        }

        const stats = resultado.getStats();
        expect(stats.errors).toBe(0);
        expect(stats.failures).toBe(0);
        expect(stats.successes).toBe(1);
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );
});
