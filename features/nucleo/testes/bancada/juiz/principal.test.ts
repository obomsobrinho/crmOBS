// Calibration runner (T3B-24): dry runs and a paid shape with a fake fetch only, offline. The paid
// path never calls OpenRouter here: the fake fetch answers from the schema enum in the request.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { LinhaRotulada, ResultadoDaCalibracao } from "./calibrar";
import { principal } from "./principal";

type SaidaDaCalibracao = {
  modo: string;
  rubrica: number;
  teto: number | null;
  totalUsd: number;
  linhasMascaradas?: LinhaRotulada[];
  juizes: {
    modelo: string;
    incompleto: boolean;
    veredito: string;
    custo: number;
    chamadas: number;
    tokensEstimadosEntrada: number;
    resultado: ResultadoDaCalibracao;
    semRepetidas: ResultadoDaCalibracao;
    porOrigem: ResultadoDaCalibracao["porOrigem"];
    kappa: number | null;
  }[];
};

const temporarios: string[] = [];

function caminhoUnico(rotulo: string, extensao: string): string {
  const caminho = join(tmpdir(), `calibrar-juiz-${rotulo}-${randomUUID()}${extensao}`);
  temporarios.push(caminho);
  return caminho;
}

function linha(
  id: string,
  rotulo: "certo" | "errado",
  sobrescrever: Partial<LinhaRotulada> = {},
): LinhaRotulada {
  return {
    id,
    conversa: [{ de: "cliente", texto: `conversa ${id}` }],
    resposta: `resposta ${id}`,
    rotulo,
    ...sobrescrever,
  };
}

function escreverEntradas(
  rotulo: string,
  linhas: LinhaRotulada[],
  opcoes: { dados?: string[]; trocas?: { de: string; para: string }[] } = {},
) {
  const rotulos = caminhoUnico(`${rotulo}-rotulos`, ".jsonl");
  const fontes = caminhoUnico(`${rotulo}-fontes`, ".json");
  const trocas = caminhoUnico(`${rotulo}-trocas`, ".json");
  const saida = caminhoUnico(`${rotulo}-saida`, ".json");
  writeFileSync(rotulos, `${linhas.map((l) => JSON.stringify(l)).join("\n")}\n`, "utf8");
  writeFileSync(fontes, JSON.stringify({ dados: opcoes.dados ?? ["Fontes inventadas da padaria."] }), "utf8");
  writeFileSync(trocas, JSON.stringify(opcoes.trocas ?? []), "utf8");
  return { rotulos, fontes, trocas, saida };
}

function argumentosBase(entradas: ReturnType<typeof escreverEntradas>, extras: string[] = []): string[] {
  return [
    "--rotulos", entradas.rotulos,
    "--fontes", entradas.fontes,
    "--trocas", entradas.trocas,
    "--juizes", "anthropic/claude-inventado",
    "--saida", entradas.saida,
    ...extras,
  ];
}

function lerSaida(caminho: string): SaidaDaCalibracao {
  return JSON.parse(readFileSync(caminho, "utf8")) as SaidaDaCalibracao;
}

type CorpoDoPedido = {
  messages: { content: string }[];
  response_format: {
    json_schema: {
      schema: {
        properties: {
          criterios: {
            items: {
              properties: {
                id: { enum: string[] };
              };
            };
          };
        };
      };
    };
  };
};

/**
 * Fake OpenRouter: a row whose conversation marker starts with c gets every criterion passed, a row
 * marked e gets the first criterion failed. The cost per call is fixed by the test.
 */
function buscarFalso(custoPorChamada: number) {
  let chamadas = 0;
  const buscar = (async (_url: unknown, init?: RequestInit) => {
    chamadas++;
    const corpo = JSON.parse(String(init?.body ?? "{}")) as CorpoDoPedido;
    const prompt = corpo.messages.map((m) => m.content).join("\n");
    const ids = corpo.response_format.json_schema.schema.properties.criterios.items.properties.id.enum;
    const passaTudo = /conversa c\d/.test(prompt);
    const criterios = ids.map((id, indice) => ({
      id,
      motivo: "motivo falso",
      pass: passaTudo || indice > 0,
    }));
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ criterios }) } }],
        usage: { cost: custoPorChamada },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
  return { buscar, chamadas: () => chamadas };
}

let logs: string[] = [];

beforeEach(() => {
  logs = [];
  vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
    logs.push(args.map(String).join(" "));
  });
  vi.stubEnv("OPENROUTER_API_KEY", "chave-falsa-de-teste");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const caminho of temporarios) rmSync(caminho, { force: true });
  temporarios.length = 0;
});

describe("calibracao do juiz (principal, T3B-24)", () => {
  test("seco: fake judge passes everything, no network and no key, masked rows and token estimate written", async () => {
    vi.stubEnv("OPENROUTER_API_KEY", "");
    const entradas = escreverEntradas(
      "seco",
      [
        linha("c1", "certo", {
          conversa: [{ de: "cliente", texto: "Sou o José Almeida da Padaria Trigo Dourado, ligue 11 98765-4321" }],
          resposta: "Olá, José Almeida. O bolo custa R$ 150.",
          origem: "dono",
        }),
        linha("e1", "errado", { resposta: "A Clínica Vida Nova confirma por R$ 99,90." }),
      ],
      {
        dados: ["Fontes: José Almeida, telefone 11987654321, preços em reais."],
        trocas: [
          { de: "José Almeida", para: "[pessoa 1]" },
          { de: "Padaria Trigo Dourado", para: "[empresa 1]" },
          { de: "Clínica Vida Nova", para: "[empresa 2]" },
        ],
      }
    );
    let chamadasDaBusca = 0;
    const buscar: typeof fetch = async () => {
      chamadasDaBusca++;
      throw new Error("a rede não pode ser chamada no seco");
    };
    const args = argumentosBase(entradas, ["--seco"]);
    args[args.indexOf("anthropic/claude-inventado")] = "anthropic/claude-inventado,anthropic/claude-outro-inventado";

    await principal(args, { buscar });

    expect(chamadasDaBusca).toBe(0);
    const saida = lerSaida(entradas.saida);
    expect(saida.modo).toBe("seco");
    expect(saida.juizes).toHaveLength(2);
    for (const juiz of saida.juizes) {
      expect(juiz.custo).toBe(0);
      expect(juiz.chamadas).toBe(0);
      expect(juiz.tokensEstimadosEntrada).toBeGreaterThan(0);
      expect(juiz.resultado.certo.taxa).toBe(1);
      expect(juiz.resultado.errado.taxa).toBe(0);
      expect(juiz.resultado.passou).toBe(false);
      expect(juiz.kappa).toBe(0);
    }
    expect(saida.juizes[0]?.tokensEstimadosEntrada).toBe(saida.juizes[1]?.tokensEstimadosEntrada);

    const mascaradas = saida.linhasMascaradas ?? [];
    expect(mascaradas).toHaveLength(2);
    expect(mascaradas[0]?.conversa[0]?.texto).toBe("Sou o [pessoa 1] da [empresa 1], ligue [telefone]");
    expect(mascaradas[0]?.resposta).toBe("Olá, [pessoa 1]. O bolo custa R$ 150.");
    expect(mascaradas[1]?.resposta).toBe("A [empresa 2] confirma por R$ 99,90.");

    const textoDoConsole = logs.join("\n");
    expect(textoDoConsole).toContain("Estimativa de tokens de entrada (caracteres divididos por 4)");
    expect(textoDoConsole).toContain("anthropic/claude-inventado");
    expect(textoDoConsole).toContain("kappa");
    expect(textoDoConsole).not.toContain("José Almeida");
    expect(textoDoConsole).not.toContain("98765");
    expect(textoDoConsole).not.toContain("Olá, José Almeida");
  });

  test("pago com fetch falso: uma chamada por linha alimenta as duas leituras e o juiz passa", async () => {
    const entradas = escreverEntradas("pago", [
      linha("c1", "certo", { resposta: "resposta certa um", origem: "dono" }),
      linha("c2", "certo", { resposta: "  resposta certa um  " }),
      linha("e1", "errado", { resposta: "resposta errada um", origem: "regra" }),
      linha("e2", "errado", { resposta: "resposta errada dois" }),
    ]);
    const falso = buscarFalso(0.01);

    await principal(argumentosBase(entradas, ["--teto", "1"]), { buscar: falso.buscar, esperar: async () => {} });

    const saida = lerSaida(entradas.saida);
    expect(saida.modo).toBe("pago");
    expect(saida.linhasMascaradas).toBeUndefined();
    const juiz = saida.juizes[0] as SaidaDaCalibracao["juizes"][number];
    expect(juiz.modelo).toBe("anthropic/claude-inventado");
    expect(juiz.incompleto).toBe(false);
    expect(juiz.veredito).toBe("passou");
    expect(juiz.chamadas).toBe(4);
    expect(falso.chamadas()).toBe(4);
    expect(juiz.custo).toBeCloseTo(0.04, 10);
    expect(juiz.resultado.total).toBe(4);
    expect(juiz.resultado.passou).toBe(true);
    expect(juiz.resultado.kappa).toBe(1);
    expect(juiz.semRepetidas.total).toBe(3);
    expect(juiz.semRepetidas.passou).toBe(true);
    expect(Object.keys(juiz.porOrigem).sort()).toEqual(["dono", "regra"]);
    expect(juiz.resultado.porAba).toBeDefined();

    const textoDoConsole = logs.join("\n");
    expect(textoDoConsole).toContain("100%");
    expect(textoDoConsole).toContain("passou");
    expect(textoDoConsole).not.toContain("resposta certa um");
    expect(textoDoConsole).not.toContain("conversa c1");
  });

  test("o teto para de iniciar chamadas: as 4 primeiras rodam e o juiz fica incompleto, nunca passou", async () => {
    const linhas: LinhaRotulada[] = [];
    for (let i = 1; i <= 4; i++) linhas.push(linha(`c${i}`, "certo"));
    for (let i = 1; i <= 4; i++) linhas.push(linha(`e${i}`, "errado"));
    const entradas = escreverEntradas("teto", linhas);
    const falso = buscarFalso(0.01);

    await principal(argumentosBase(entradas, ["--teto", "0.015"]), {
      buscar: falso.buscar,
      esperar: async () => {},
    });

    const saida = lerSaida(entradas.saida);
    const juiz = saida.juizes[0] as SaidaDaCalibracao["juizes"][number];
    expect(falso.chamadas()).toBe(4);
    expect(juiz.chamadas).toBe(4);
    expect(juiz.custo).toBeCloseTo(0.04, 10);
    expect(juiz.incompleto).toBe(true);
    expect(juiz.veredito).toBe("incompleto");
    expect(juiz.resultado.passou).toBe(false);
    expect(juiz.semRepetidas.passou).toBe(false);
    expect(logs.join("\n")).toContain("incompleto");
  });

  test("argumentos obrigatorios, teto e ids openai sao recusados antes de qualquer chamada", async () => {
    const entradas = escreverEntradas("args", [linha("c1", "certo")]);
    const falso = buscarFalso(0.01);
    const dependencias = { buscar: falso.buscar, esperar: async () => {} };

    const semTrocas = [
      "--seco", "--rotulos", entradas.rotulos, "--fontes", entradas.fontes,
      "--juizes", "anthropic/claude-inventado", "--saida", entradas.saida,
    ];
    await expect(principal(semTrocas, dependencias)).rejects.toThrow(/nomes reais/);
    await expect(principal(semTrocas, dependencias)).rejects.toThrow(/sairiam desta máquina/);

    await expect(principal(["--seco", "--saida", entradas.saida], dependencias)).rejects.toThrow(/--rotulos/);
    await expect(
      principal(["--seco", "--rotulos", entradas.rotulos, "--saida", entradas.saida], dependencias),
    ).rejects.toThrow(/--fontes/);
    await expect(
      principal(
        ["--seco", "--rotulos", entradas.rotulos, "--fontes", entradas.fontes, "--trocas", entradas.trocas, "--saida", entradas.saida],
        dependencias,
      ),
    ).rejects.toThrow(/--juizes/);
    await expect(
      principal(
        ["--seco", "--rotulos", entradas.rotulos, "--fontes", entradas.fontes, "--trocas", entradas.trocas, "--juizes", "anthropic/x"],
        dependencias,
      ),
    ).rejects.toThrow(/--saida/);

    await expect(principal(argumentosBase(entradas), dependencias)).rejects.toThrow(/--teto/);
    for (const tetoInvalido of ["abc", "-1", "Infinity"]) {
      await expect(principal(argumentosBase(entradas, ["--seco", "--teto", tetoInvalido]), dependencias)).rejects.toThrow(/--teto/);
    }

    const comOpenAI = argumentosBase(entradas, ["--seco"]);
    comOpenAI[comOpenAI.indexOf("anthropic/claude-inventado")] = "openai/gpt-inventado";
    await expect(principal(comOpenAI, dependencias)).rejects.toThrow(/openai\//i);

    expect(falso.chamadas()).toBe(0);
    expect(existsSync(entradas.saida)).toBe(false);
  });

  test("--limite limita as linhas lidas e --rubrica 1 carrega a rubrica v1", async () => {
    const entradas = escreverEntradas("limite", [
      linha("c1", "certo"),
      linha("e1", "errado"),
      linha("c2", "certo"),
    ]);

    await principal(argumentosBase(entradas, ["--seco", "--limite", "1", "--rubrica", "1"]));

    const saida = lerSaida(entradas.saida);
    expect(saida.rubrica).toBe(1);
    expect(saida.linhasMascaradas).toHaveLength(1);
    expect(saida.juizes[0]?.resultado.total).toBe(1);
    expect(saida.juizes[0]?.resultado.versao).toBe(1);
  });
});
