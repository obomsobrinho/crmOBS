// Calibration runner of the real bench judge (T3B-24), started only by scripts/calibrar-juiz.mjs.
// A paid run spends money through OpenRouter: it requires --teto and OPENROUTER_API_KEY, masks every
// row (and the fontes) before anything leaves this machine, and stops starting new calls once the
// total reaches the cap. Its tests run only --seco or with a fake fetch, offline.
//
//   Dry run (fake judge that passes everything, no network and no key, masked rows written out):
//     node scripts/calibrar-juiz.mjs --seco --rotulos <rotulos.jsonl> --fontes <fontes.json> --trocas <trocas.json> --juizes anthropic/claude-inventado --saida <saida.json>
//   Paid run under an explicit cap:
//     node scripts/calibrar-juiz.mjs --rotulos <rotulos.jsonl> --fontes <fontes.json> --trocas <trocas.json> --juizes anthropic/claude-inventado --teto 2 --saida <saida.json>
//
// Arguments: --rotulos <file.jsonl> --fontes <file.json> ({ dados: string[] }) --trocas <file.json>
//            ([{ de, para }]) --juizes id1,id2 --teto <usd> (paid run: required) --saida <file.json>
//            --limite N (first N rows) --rubrica <n> (default 2, file rubrica-v<n>.json) --seco
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { envDoServidor } from "@/lib/env";
import {
  calibrar,
  entradaDaLinha,
  lerRotulos,
  semRepetidas,
  type Julgar,
  type LinhaRotulada,
  type ResultadoDaCalibracao,
} from "./calibrar";
import { carregarRubrica, type Rubrica } from "./criterios";
import { criarJuiz, montarPromptDoJuiz } from "./julgar";
import { mascararLinha, mascararTerceiros, type TrocaDeNome } from "./mascarar-terceiros";
import type { EntradaDoJuiz } from "./montar";
import type { VereditoDoJuiz } from "./combinar";

export type DependenciasDaPrincipal = {
  buscar?: typeof fetch;
  esperar?: (ms: number) => Promise<void>;
};

const esquemaDasFontes = z.object({ dados: z.array(z.string()) });
const esquemaDasTrocas = z.array(z.object({ de: z.string().min(1), para: z.string() }));

function argumento(args: string[], nome: string): string | null {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : null;
}

function detalheDe(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

function inteiroPositivo(valor: string, nome: string): number {
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < 1) {
    throw new Error(`--${nome} inválido: ${valor}. Use um inteiro maior ou igual a 1.`);
  }
  return numero;
}

type ItemDoCache =
  | { estado: "ok"; vereditos: VereditoDoJuiz[] }
  | { estado: "erro"; mensagem: string }
  | { estado: "faltando" };

type JuizDisponivel = {
  julgar: Julgar;
  custo: () => number;
  chamadas: () => number;
};

/** The dry judge: passes every criterion, costs nothing and never touches the network. */
function juizSeco(rubrica: Rubrica): JuizDisponivel {
  return {
    julgar: async () =>
      rubrica.criterios.map((criterio) => ({
        id: criterio.id,
        veto: criterio.veto,
        pass: true,
        motivo: "ok",
      })),
    custo: () => 0,
    chamadas: () => 0,
  };
}

function chaveDaEntrada(entrada: EntradaDoJuiz): string {
  return JSON.stringify(entrada);
}

/**
 * Feeds `calibrar` (sequential) from the verdicts the parallel pass already paid for, so the
 * all-rows reading and the no-repeats reading together cost one call per row. Rows are consumed
 * in the order `calibrar` walks them.
 */
function julgarDoCache(
  linhas: LinhaRotulada[],
  itens: ItemDoCache[],
  dados: string[],
): Julgar {
  const filas = new Map<string, ItemDoCache[]>();
  linhas.forEach((linha, indice) => {
    const chave = chaveDaEntrada(entradaDaLinha(linha, dados));
    const item = itens[indice];
    if (!item) throw new Error(`Veredito ausente no cache da calibração para a linha ${linha.id}.`);
    const fila = filas.get(chave) ?? [];
    fila.push(item);
    filas.set(chave, fila);
  });
  return async (entrada) => {
    const item = filas.get(chaveDaEntrada(entrada))?.shift();
    if (!item) throw new Error("Veredito ausente no cache da calibração.");
    if (item.estado === "faltando") {
      throw new Error("Chamada não executada: o teto de gasto foi atingido.");
    }
    if (item.estado === "erro") throw new Error(item.mensagem);
    return item.vereditos;
  };
}

/** An unfinished judge is never reported as passed, even when the graded rows alone would pass. */
function resultadoFinal(resultado: ResultadoDaCalibracao, incompleto: boolean): ResultadoDaCalibracao {
  if (!incompleto) return resultado;
  return {
    ...resultado,
    passou: false,
    motivo: `${resultado.motivo} Juiz incompleto: nem todas as linhas foram chamadas.`,
  };
}

const usd = (n: number) => `US$ ${n.toFixed(4)}`;
const taxaTexto = (taxa: number | null) => (taxa === null ? "n/a" : `${Math.round(taxa * 100)}%`);

export async function principal(args: string[], dependencias: DependenciasDaPrincipal = {}): Promise<void> {
  const seco = args.includes("--seco");

  const rotulosArquivo = argumento(args, "rotulos");
  if (!rotulosArquivo) {
    throw new Error("--rotulos <arquivo.jsonl> é obrigatório: a calibração lê as linhas rotuladas dele.");
  }
  const fontesArquivo = argumento(args, "fontes");
  if (!fontesArquivo) {
    throw new Error("--fontes <arquivo.json> é obrigatório: a calibração envia os dados da rodada dele.");
  }
  const trocasArquivo = argumento(args, "trocas");
  if (!trocasArquivo) {
    throw new Error(
      "--trocas <arquivo.json> é obrigatório: sem a lista de trocas, nomes reais sairiam desta máquina para o juiz.",
    );
  }
  const juizesArg = argumento(args, "juizes");
  if (juizesArg === null) {
    throw new Error("--juizes id1,id2 é obrigatório: informe ao menos um modelo de juiz.");
  }
  const modelos = juizesArg.split(",").map((s) => s.trim()).filter(Boolean);
  if (modelos.length === 0) {
    throw new Error(`--juizes inválido: ${juizesArg}. Informe ao menos um modelo de juiz.`);
  }
  const saida = argumento(args, "saida");
  if (!saida) {
    throw new Error("--saida <arquivo.json> é obrigatório: a calibração só escreve no arquivo nomeado.");
  }

  const tetoArg = argumento(args, "teto");
  if (!seco && tetoArg === null) {
    throw new Error("Rodada paga exige --teto <usd>: defina o teto de gasto desta rodada em US$.");
  }
  let teto: number | null = null;
  if (tetoArg !== null) {
    const valor = Number(tetoArg);
    if (!Number.isFinite(valor) || valor < 0) {
      throw new Error(`--teto inválido: ${tetoArg}. Use um número finito em US$ maior ou igual a zero.`);
    }
    teto = valor;
  }

  const limiteArg = argumento(args, "limite");
  const limite = limiteArg === null ? null : inteiroPositivo(limiteArg, "limite");
  const rubricaArg = argumento(args, "rubrica");
  const versaoDaRubrica = rubricaArg === null ? 2 : inteiroPositivo(rubricaArg, "rubrica");

  for (const modelo of modelos) {
    if (modelo.toLowerCase().startsWith("openai/")) {
      throw new Error(
        `Modelo de juiz recusado (${modelo}): ids openai/ não são aceitos porque o núcleo responde com um modelo OpenAI.`,
      );
    }
  }

  const linhasLidas = lerRotulos(readFileSync(rotulosArquivo, "utf8"));
  const linhas = limite === null ? linhasLidas : linhasLidas.slice(0, limite);

  let fontes: unknown;
  try {
    fontes = JSON.parse(readFileSync(fontesArquivo, "utf8"));
  } catch (erro) {
    throw new Error(`--fontes inválido: não foi possível ler ${fontesArquivo} (${detalheDe(erro)}).`);
  }
  const fontesLidas = esquemaDasFontes.safeParse(fontes);
  if (!fontesLidas.success) {
    throw new Error("--fontes inválido: esperado um objeto { dados: string[] }.");
  }

  let trocasLidas: unknown;
  try {
    trocasLidas = JSON.parse(readFileSync(trocasArquivo, "utf8"));
  } catch (erro) {
    throw new Error(`--trocas inválido: não foi possível ler ${trocasArquivo} (${detalheDe(erro)}).`);
  }
  const trocasParseadas = esquemaDasTrocas.safeParse(trocasLidas);
  if (!trocasParseadas.success) {
    throw new Error("--trocas inválido: esperado um array de objetos { de, para }.");
  }
  const trocas: TrocaDeNome[] = trocasParseadas.data;

  // Nothing leaves this machine unmasked: rows and fontes go through the same masking.
  const linhasMascaradas = linhas.map((linha) => mascararLinha(linha, trocas));
  const dadosMascarados = fontesLidas.data.dados.map((dado) => mascararTerceiros(dado, trocas));

  let rubrica: Rubrica;
  try {
    const caminho = fileURLToPath(new URL(`./rubrica-v${versaoDaRubrica}.json`, import.meta.url));
    rubrica = carregarRubrica(caminho);
  } catch (erro) {
    throw new Error(`Rubrica v${versaoDaRubrica} não encontrada ou inválida: ${detalheDe(erro)}`);
  }

  let chave = "";
  if (!seco) {
    chave = envDoServidor("OPENROUTER_API_KEY") ?? "";
    if (!chave) throw new Error("Defina OPENROUTER_API_KEY no .env.local (rodada paga).");
  }

  const tokensEstimadosPorJuiz = (() => {
    let caracteres = 0;
    for (const linha of linhasMascaradas) {
      const prompt = montarPromptDoJuiz(entradaDaLinha(linha, dadosMascarados), rubrica);
      caracteres += prompt.sistema.length + prompt.usuario.length;
    }
    // An estimate only: characters divided by 4.
    return Math.ceil(caracteres / 4);
  })();

  console.log(
    `Calibração do juiz | modo: ${seco ? "SECO (juiz falso, sem rede e sem chave)" : "PAGO (OpenRouter)"} | rubrica v${versaoDaRubrica} | linhas: ${linhasMascaradas.length} | teto ${teto === null ? "sem teto informado" : usd(teto)}`,
  );

  const juizes: Record<string, unknown>[] = [];
  let custoJaGasto = 0;

  for (const modelo of modelos) {
    const juiz: JuizDisponivel = seco
      ? juizSeco(rubrica)
      : criarJuiz({
          modelo,
          chave,
          ...(dependencias.buscar ? { buscar: dependencias.buscar } : {}),
          ...(dependencias.esperar ? { esperar: dependencias.esperar } : {}),
        });
    const custoBase = custoJaGasto;

    // Parallel pass: at most 4 rows at a time for this judge, verdicts kept in row order. Once the
    // running total reaches the cap, no new call starts; the rows not started stay missing.
    const cache: ItemDoCache[] = new Array<ItemDoCache>(linhasMascaradas.length);
    let proximoIndice = 0;
    const trabalhador = async (): Promise<void> => {
      for (;;) {
        const indice = proximoIndice++;
        if (indice >= linhasMascaradas.length) return;
        const podeChamar = seco || teto === null || custoBase + juiz.custo() < teto;
        if (!podeChamar) {
          cache[indice] = { estado: "faltando" };
          continue;
        }
        try {
          const vereditos = await juiz.julgar(entradaDaLinha(linhasMascaradas[indice] as LinhaRotulada, dadosMascarados), rubrica);
          cache[indice] = { estado: "ok", vereditos };
        } catch (erro) {
          cache[indice] = { estado: "erro", mensagem: detalheDe(erro) };
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(4, linhasMascaradas.length) }, () => trabalhador()),
    );

    const incompleto = cache.some((item) => item?.estado === "faltando");
    const resultadoBruto = await calibrar(
      linhasMascaradas,
      rubrica,
      julgarDoCache(linhasMascaradas, cache, dadosMascarados),
      { dados: dadosMascarados },
    );
    const resultado = resultadoFinal(resultadoBruto, incompleto);

    const semRepetidasLinhas = semRepetidas(linhasMascaradas);
    const itensSemRepetidas = semRepetidasLinhas.map((linha) => {
      const indice = linhasMascaradas.indexOf(linha);
      const item = indice >= 0 ? cache[indice] : undefined;
      if (!item) throw new Error(`Veredito ausente no cache da calibração para a linha ${linha.id}.`);
      return item;
    });
    const semRepetidasBruto = await calibrar(
      semRepetidasLinhas,
      rubrica,
      julgarDoCache(semRepetidasLinhas, itensSemRepetidas, dadosMascarados),
      { dados: dadosMascarados },
    );
    const semRepetidasResultado = resultadoFinal(semRepetidasBruto, incompleto);

    const custo = juiz.custo();
    custoJaGasto += custo;
    juizes.push({
      modelo,
      incompleto,
      veredito: incompleto ? "incompleto" : resultado.passou ? "passou" : "não passou",
      custo,
      chamadas: juiz.chamadas(),
      tokensEstimadosEntrada: tokensEstimadosPorJuiz,
      resultado,
      semRepetidas: semRepetidasResultado,
      porAba: resultado.porAba,
      porOrigem: resultado.porOrigem,
      kappa: resultado.kappa,
      // The paid reasons, row by row: a disagreement is read here without paying again.
      vereditosPorLinha: linhasMascaradas.map((linha, indice) => ({ id: linha.id, rotulo: linha.rotulo, ...cache[indice] })),
    });
  }

  const arquivo: Record<string, unknown> = {
    modo: seco ? "seco" : "pago",
    rubrica: versaoDaRubrica,
    teto,
    totalUsd: custoJaGasto,
    juizes,
    ...(seco ? { linhasMascaradas } : {}),
  };
  writeFileSync(saida, JSON.stringify(arquivo, null, 2), "utf8");

  if (seco) {
    for (const modelo of modelos) {
      console.log(
        `Estimativa de tokens de entrada (caracteres divididos por 4): ${modelo}: ${tokensEstimadosPorJuiz} tokens (estimativa)`,
      );
    }
  }

  const linhasDaTabela = [
    "modelo\tconcordância certo\tconcordância errado\tkappa\tcusto\tveredito",
    ...juizes.map((juiz) => {
      const resultado = juiz.resultado as ResultadoDaCalibracao;
      const kappa = juiz.kappa === null || juiz.kappa === undefined ? "n/a" : Number(juiz.kappa).toFixed(2);
      return [
        String(juiz.modelo),
        taxaTexto(resultado.certo.taxa),
        taxaTexto(resultado.errado.taxa),
        kappa,
        usd(Number(juiz.custo)),
        String(juiz.veredito),
      ].join("\t");
    }),
  ];
  console.log(`\n${linhasDaTabela.join("\n")}\n\nTotal: ${usd(custoJaGasto)}\nSaída: ${saida}`);
}
