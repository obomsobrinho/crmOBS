// Bench runner of phase 3B (T3B-15): promptfoo `evaluate` over the paid cases, through the Node API only (B1/B2).
// Started only by the launcher below, and a real run spends money; its tests (principal.test.ts) run only
// `--seco --sem-banco`, with the fake model and fixture companies, no network and no database.
//
//   Dry run, two cases twice (fake model, no OpenAI call, nothing paid, no database):
//     node scripts/bancada-do-nucleo.mjs --seco --sem-banco --casos C01,C14 --vezes 2 --saida <scratchpad>/bancada.json
//   Paid run of the regression set under an explicit cap:
//     node scripts/bancada-do-nucleo.mjs --conjunto regressao --teto 5 --saida <scratchpad>/bancada.json
//   Paid, compared with the previous output and recorded in the history:
//     node scripts/bancada-do-nucleo.mjs --teto 5 --base <scratchpad>/bancada.json --historico <scratchpad>/historico.json --saida <scratchpad>/bancada2.json
//   Paid with another answering model through OpenRouter (cost as OpenRouter reports it):
//     node scripts/bancada-do-nucleo.mjs --modelo vendor/modelo --teto 5 --saida <scratchpad>/bancada-openrouter.json
//   Compare saved columns (runs nothing, needs no --saida):
//     node scripts/bancada-do-nucleo.mjs --colunas <scratchpad>/a.json,<scratchpad>/b.json
//
// Arguments: --conjunto regressao|capacidade|todos (default todos) --casos C01,C06 (overrides --conjunto; the only way to run a proposed case)
//            --empresa obs|guiada (default obs; guiada = the fixed guided company of T3B-26, the cases of CASOS_DA_GUIADA)
//            --vezes N (runs per case, default 1) --teto <usd> (paid run: required; dry: default none)
//            --modelo <openrouter id> (one answering model per run; paid requires OPENROUTER_API_KEY and
//            refuses --historico; dry only records the id) --colunas a.json,b.json (prints and runs nothing)
//            --seco --sem-banco --saida <file.json> (required) --base <resumo.json> --historico <file.json>
//
// What it does: one promptfoo test is one run of one case (`vars: { caso, rodada }`) through `criarProvedor`
// (the shared `rodarUm`: the motor drives the case and the `Avaliador` grades it), graded by code through
// `assercoesDeCodigo()`. No case run STARTS once the running total reached the cap (B10). The state of each
// run is `estadoDoCaso` (a measured ceiling over the limit is a fail). Results go only to the `--saida` file.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import "./sem-rede-do-promptfoo";
import { envDoServidor } from "@/lib/env";
// eslint-disable-next-line no-restricted-imports -- test runner outside the app: the launcher swaps this client for the read-only one (scripts/ensaio/servico-somente-leitura.ts)
import { createServiceClient } from "@/lib/supabase/service";
import type { ProviderFunction } from "promptfoo";
import { CASOS } from "../casos-pagos/casos";
import { CASOS_PROPOSTOS } from "../casos-pagos/casos-propostos";
import { carregarObs, escritorioDeTeste, obsDeFixture } from "../casos-pagos/empresas";
import { CASOS_DA_GUIADA, embutirDaOpenAI, empresaGuiada } from "../casos-pagos/empresa-guiada";
import { assercoesDeCodigo, estadoDoCaso, type EstadoDoCaso } from "./asserts";
import { conferirModelo, criarColuna, lerListaDeModelos } from "./coluna-openrouter";
import { CAPACIDADE, casosDoConjunto, promover, registrar, type Conjunto, type Historico } from "./conjuntos";
import { criarProvedor, type MetadadosDoCaso } from "./provedor";
import { comparar, resumir, tabelaDeColunas, tabelaDoResumo, type Resumo } from "./resumo";

type RodadaDaBancada = MetadadosDoCaso & { custoUsd: number; estado: EstadoDoCaso };

function argumento(args: string[], nome: string): string | null {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : null;
}

const usd = (n: number) => `US$ ${n.toFixed(4)}`;

export async function principal(args: string[]): Promise<void> {
  const seco = args.includes("--seco");
  const semBanco = args.includes("--sem-banco");
  const vezes = Math.max(1, Number(argumento(args, "vezes") ?? 1) || 1);

  // Comparing saved columns runs nothing and needs no --saida (T3B-27).
  const colunasArg = argumento(args, "colunas");
  if (colunasArg !== null) {
    const arquivos = colunasArg.split(",").map((s) => s.trim()).filter(Boolean);
    if (arquivos.length === 0) throw new Error("--colunas: informe ao menos um arquivo de saída salvo.");
    const colunas = arquivos.map((arquivoColuna) => {
      let bruto: unknown;
      try {
        bruto = JSON.parse(readFileSync(arquivoColuna, "utf8")) as unknown;
      } catch {
        throw new Error(`--colunas: não consegui ler o arquivo ${arquivoColuna}.`);
      }
      const registro = bruto && typeof bruto === "object" ? (bruto as Record<string, unknown>) : {};
      const resumo = (registro.resumo as Resumo | undefined) ?? (bruto as Resumo);
      if (!resumo || !Array.isArray(resumo.casos) || !Array.isArray(resumo.conjuntos)) {
        throw new Error(`--colunas: o arquivo ${arquivoColuna} não é uma saída da bancada.`);
      }
      return {
        modelo: typeof registro.modelo === "string" ? registro.modelo : "atual",
        empresa: typeof registro.empresa === "string" ? registro.empresa : "",
        k: typeof registro.k === "number" ? registro.k : resumo.k,
        totalUsd: typeof registro.totalUsd === "number" ? registro.totalUsd : undefined,
        resumo,
      };
    });
    console.log(tabelaDeColunas(colunas));
    return;
  }

  const modeloArg = argumento(args, "modelo");
  if (modeloArg && argumento(args, "historico")) {
    throw new Error("--modelo não vale com --historico: as promoções pertencem ao modelo atual.");
  }

  const saida = argumento(args, "saida");
  if (!saida) {
    throw new Error("--saida <arquivo.json> é obrigatório: a bancada só escreve no arquivo nomeado.");
  }
  if (!seco && semBanco) {
    throw new Error("--sem-banco só vale com --seco: a rodada paga lê a OBS de verdade.");
  }
  const tetoArg = argumento(args, "teto");
  if (!seco && tetoArg === null) {
    throw new Error("Rodada paga exige --teto <usd>: defina o teto de gasto desta rodada.");
  }
  const teto = tetoArg === null ? Infinity : Number(tetoArg);
  if (Number.isNaN(teto) || teto < 0) throw new Error(`--teto inválido: ${tetoArg}. Use um valor em US$ maior ou igual a zero.`);

  const empresaArg = argumento(args, "empresa") ?? "obs";
  if (empresaArg !== "obs" && empresaArg !== "guiada") throw new Error(`--empresa inválida: ${empresaArg}. Use obs ou guiada.`);
  const guiada = empresaArg === "guiada";
  if (guiada && argumento(args, "historico")) {
    throw new Error("--historico não vale com --empresa guiada: as promoções de conjunto são da OBS.");
  }
  // Paid OpenRouter column: the key and the capability check come before the first case. A dry run with
  // --modelo records the id only and calls no network.
  let chaveOpenRouter = "";
  let semParalelas = false;
  if (modeloArg && !seco) {
    chaveOpenRouter = envDoServidor("OPENROUTER_API_KEY") ?? "";
    if (!chaveOpenRouter) throw new Error("Defina OPENROUTER_API_KEY no .env.local (rodada paga com --modelo).");
    semParalelas = !conferirModelo(modeloArg, await lerListaDeModelos()).supported_parameters.includes("parallel_tool_calls");
  }
  const todosIds = CASOS.map((c) => c.id);
  const pedidos = argumento(args, "casos")?.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
  // Proposed cases: only by name, never in a set or in the promotion history.
  const propostos = CASOS_PROPOSTOS.map((c) => c.id);
  let ids: string[];
  if (pedidos) {
    const desconhecidos = pedidos.filter((id) => !todosIds.includes(id) && !propostos.includes(id));
    if (desconhecidos.length > 0) {
      throw new Error(`Caso desconhecido em --casos: ${desconhecidos.join(", ")}. Disponíveis: ${[...todosIds, ...propostos].join(", ")}.`);
    }
    if (argumento(args, "historico") && pedidos.some((id) => propostos.includes(id))) {
      throw new Error("--historico não vale com caso proposto: ele só entra num conjunto depois que o dono lê.");
    }
    ids = pedidos;
  } else {
    const conjuntoArg = argumento(args, "conjunto") ?? "todos";
    let conjunto: Conjunto | "todos";
    if (conjuntoArg === "regressao" || conjuntoArg === "capacidade" || conjuntoArg === "todos") conjunto = conjuntoArg;
    else throw new Error(`--conjunto inválido: ${conjuntoArg}. Use regressao, capacidade ou todos.`);
    // The guided company runs only the cases that need no fact of OBS (CASOS_DA_GUIADA), unless --casos names others.
    ids = guiada ? todosIds.filter((id) => (CASOS_DA_GUIADA as readonly string[]).includes(id)) : casosDoConjunto(todosIds, conjunto);
  }

  const baseArquivo = argumento(args, "base");
  let baseResumo: Resumo | undefined;
  if (baseArquivo) {
    const bruto = JSON.parse(readFileSync(baseArquivo, "utf8")) as unknown;
    baseResumo =
      bruto && typeof bruto === "object" && "resumo" in bruto
        ? (bruto as { resumo: Resumo }).resumo
        : (bruto as Resumo);
  }
  const historicoArquivo = argumento(args, "historico");

  const apiKey = envDoServidor("OPENAI_API_KEY") ?? "";
  if (!seco && !apiKey) throw new Error("Defina OPENAI_API_KEY no .env.local (rodada paga).");
  const obs = guiada
    ? empresaGuiada(seco ? null : embutirDaOpenAI(apiKey))
    : semBanco
      ? obsDeFixture()
      : await carregarObs(createServiceClient(), apiKey, !seco);
  const escritorio = escritorioDeTeste();
  console.log(
    `Empresa: ${obs.nome} [${obs.origem}] | modo: ${seco ? "SECO (modelo falso, sem custo)" : "PAGO (modelo real)"} | teto ${Number.isFinite(teto) ? `US$ ${teto}` : "sem teto"}`,
  );

  const provedorBase = criarProvedor({
    obs,
    escritorio,
    seco,
    apiKey,
    ...(modeloArg && !seco ? { coluna: () => criarColuna({ modelo: modeloArg, chave: chaveOpenRouter, semParalelas }) } : {}),
  });
  const rodadas: RodadaDaBancada[] = [];
  let total = 0;
  let puladas = 0;
  const pulos: { caso: string; rodada: number }[] = [];
  const provedor: ProviderFunction = async (prompt, context) => {
    if (total >= teto) {
      puladas += 1;
      const caso = typeof context?.vars?.caso === "string" ? context.vars.caso : "";
      const rodada = Number(context?.vars?.rodada ?? 1) || 1;
      if (pulos.length === 0) pulos.push({ caso, rodada });
      return { error: `not started: the cap of US$ ${teto} was reached (total ${usd(total)})` };
    }
    const r = await provedorBase(prompt, context);
    if (r.error || !r.metadata) return r;
    const meta = r.metadata as MetadadosDoCaso;
    const custoUsd = r.cost ?? 0;
    total += custoUsd;
    const estado = estadoDoCaso(meta);
    rodadas.push({ ...meta, custoUsd, estado });
    console.log(`${meta.caso} run ${meta.rodada}: ${estado.toUpperCase()} ${usd(custoUsd)} (total ${usd(total)})`);
    return r;
  };

  // promptfoo is heavy: import it only here, inside the run (B1/B2).
  const { evaluate } = await import("promptfoo");
  await evaluate(
    {
      prompts: ["{{caso}}"],
      providers: [provedor],
      tests: ids.flatMap((caso) =>
        Array.from({ length: vezes }, (_, i) => ({
          vars: { caso, rodada: i + 1 },
          assert: assercoesDeCodigo(),
        })),
      ),
    },
    { cache: false, maxConcurrency: 2 },
  );

  const ordem = new Map(ids.map((id, i) => [id, i]));
  rodadas.sort((a, b) => (ordem.get(a.caso) ?? 0) - (ordem.get(b.caso) ?? 0) || a.rodada - b.rodada);
  const em = new Date().toISOString();
  const resumo = resumir(
    rodadas.map((r) => ({
      caso: r.caso,
      rodada: r.rodada,
      estado: r.estado,
      motivo: r.motivo,
      custoUsd: r.custoUsd,
      duracoesMs: r.turnos.map((t) => t.duracaoMs),
    })),
    { em, k: vezes, capacidade: [...CAPACIDADE, ...propostos] },
  );
  const comparacao = baseResumo ? comparar(resumo, baseResumo) : undefined;
  const [primeiroPulo] = pulos;
  const parou =
    puladas > 0 && primeiroPulo
      ? `Parado antes de ${primeiroPulo.caso} (run ${primeiroPulo.rodada}): ${puladas} rodada(s) não executada(s), o total ${usd(total)} chegou ao teto de US$ ${teto}.`
      : null;

  const arquivo = {
    modo: seco ? "seco" : "pago",
    modelo: modeloArg ?? "atual",
    empresa: obs.nome,
    k: vezes,
    teto: Number.isFinite(teto) ? teto : null,
    totalUsd: total,
    parou,
    resumo,
    ...(comparacao ? { comparacao } : {}),
    rodadas,
  };
  writeFileSync(saida, JSON.stringify(arquivo, null, 2), "utf8");
  console.log(
    `\n${tabelaDoResumo(resumo, comparacao)}\n\nTotal: ${usd(total)}${parou ? `\n${parou}` : ""}\nDetails: ${saida}`,
  );

  if (historicoArquivo) {
    const historico: Historico = existsSync(historicoArquivo)
      ? (JSON.parse(readFileSync(historicoArquivo, "utf8")) as Historico)
      : [];
    const novo = registrar(historico, {
      em,
      k: vezes,
      casos: Object.fromEntries(resumo.casos.map((c) => [c.caso, { rodadas: c.rodadas, passou: c.passou }])),
    });
    writeFileSync(historicoArquivo, JSON.stringify(novo, null, 2), "utf8");
    const prom = promover(novo);
    console.log(`promote to regression: ${prom.length > 0 ? prom.join(", ") : "none"}`);
  }
}
