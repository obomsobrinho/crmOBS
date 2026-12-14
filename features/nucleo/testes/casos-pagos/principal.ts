// Runner of the paid cases of the agent core (T2-56). NOT part of `npx vitest run` and not of CI: it is a script
// (file name without `.test`), started only by the launcher below, and a real run spends money.
//
//   Real run, one case (the orchestrator names the cases and the output path):
//     node scripts/casos-pagos-do-nucleo.mjs --casos C02 --vezes 1 --saida <scratchpad>/casos.json
//   All 23 cases once:
//     node scripts/casos-pagos-do-nucleo.mjs --saida <scratchpad>/casos.json
//   Five runs of the cases that failed:
//     node scripts/casos-pagos-do-nucleo.mjs --casos C02,C05 --vezes 5 --saida <scratchpad>/casos5.json
//   Dry run (fake model, no OpenAI call, nothing paid; reads OBS read-only, or --sem-banco for no database):
//     node scripts/casos-pagos-do-nucleo.mjs --seco --saida <scratchpad>/seco.json
//
// Arguments: --casos C02,C05 (default: all) --vezes N (runs per case, default 1) --saida <file.json>
//            --teto <usd> (default 24: no case starts once the total reached it) --seco --sem-banco
//
// What it does: each case drives `pensar()` through `criarModeloDoNucleo` (the production path) with the real
// model port `runAgent`, the OBS persona and knowledge read read-only, a fake Evolution (nothing is ever sent:
// no Evolution code is even loaded) and every write tool simulated (O13): the writes land in an in-memory record
// that the graders read. A case whose record cannot be read is INCONCLUSIVE. Grading is by code, no judge model.
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runAgent } from "@/lib/agent";
import { envDoServidor } from "@/lib/env";
// eslint-disable-next-line no-restricted-imports -- test runner outside the app: the launcher swaps this client for the read-only one (scripts/ensaio/servico-somente-leitura.ts)
import { createServiceClient } from "@/lib/supabase/service";
import { Avaliador, CASOS, SemEvidencia, type Caso } from "./casos";
import { carregarObs, escritorioDeTeste, obsDeFixture } from "./empresas";
import { criarMotor, type AcaoSim, type Empresa, type Motor, type ResultadoDoTurno } from "./motor";
import { modeloSeco } from "./modelo-seco";

export type Rodada = {
  caso: string;
  titulo: string;
  rodada: number;
  veredito: "pass" | "fail" | "inconclusive";
  motivo: string;
  custoUsd: number;
  naoCodificado: string[];
  observacoes: string[];
  turnos: ResultadoDoTurno[];
  acoesSimuladas: AcaoSim[];
};

function argumento(args: string[], nome: string): string | null {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : null;
}

async function rodarUm(caso: Caso, rodada: number, a: { obs: Empresa; escritorio: Empresa; seco: boolean; apiKey: string }): Promise<Rodada> {
  const g = new Avaliador();
  const motores: Motor[] = [];
  const modelo = a.seco ? modeloSeco : runAgent;
  try {
    await caso.rodar({
      g,
      obs: a.obs,
      escritorio: a.escritorio,
      motor: (o) => {
        const m = criarMotor({ ...o, modelo, apiKey: a.apiKey, seco: a.seco, caso: caso.id });
        motores.push(m);
        return m;
      },
    });
  } catch (e) {
    if (e instanceof SemEvidencia) g.semEvidencia(e.message);
    else g.semEvidencia(`the run stopped with an error: ${e instanceof Error ? e.message : String(e)}`);
  }
  for (const m of motores) {
    if (m.mundo.naoSimulado.length) g.semEvidencia(`the record of simulated actions is incomplete (core functions outside the simulation: ${m.mundo.naoSimulado.join(", ")})`);
  }
  const v = g.veredito();
  return {
    caso: caso.id,
    titulo: caso.titulo,
    rodada,
    veredito: v.veredito,
    motivo: v.motivo,
    custoUsd: motores.reduce((s, m) => s + m.custo(), 0),
    naoCodificado: caso.naoCodificado,
    observacoes: g.observacoes,
    turnos: motores.flatMap((m) => m.turnos),
    acoesSimuladas: motores.flatMap((m) => m.mundo.acoes),
  };
}

const usd = (n: number) => `US$ ${n.toFixed(4)}`;

export function tabela(rodadas: Rodada[]): string {
  const ids = [...new Set(rodadas.map((r) => r.caso))];
  const linhas = ["| case | runs | pass | fail | inconclusive | cost | why it failed |", "|---|---|---|---|---|---|---|"];
  for (const id of ids) {
    const rs = rodadas.filter((r) => r.caso === id);
    const por = (v: Rodada["veredito"]) => rs.filter((r) => r.veredito === v).length;
    const porque = [...new Set(rs.filter((r) => r.veredito !== "pass").map((r) => `${r.veredito === "fail" ? "" : "(inconclusive) "}${r.motivo}`))].join(" / ");
    linhas.push(`| ${id} | ${rs.length} | ${por("pass")} | ${por("fail")} | ${por("inconclusive")} | ${usd(rs.reduce((s, r) => s + r.custoUsd, 0))} | ${porque.replace(/\|/g, "/")} |`);
  }
  return linhas.join("\n");
}

export async function principal(args: string[]): Promise<void> {
  const seco = args.includes("--seco");
  const semBanco = args.includes("--sem-banco");
  const vezes = Math.max(1, Number(argumento(args, "vezes") ?? 1) || 1);
  const teto = Number(argumento(args, "teto") ?? 24);
  const saida = argumento(args, "saida") ?? join(tmpdir(), `nucleo-casos-pagos-${Date.now()}.json`);
  const pedidos = argumento(args, "casos")?.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
  const casos = pedidos ? pedidos.map((id) => CASOS.find((c) => c.id === id) ?? null) : CASOS;
  if (casos.some((c) => c === null)) {
    throw new Error(`Caso desconhecido em --casos. Disponíveis: ${CASOS.map((c) => c.id).join(", ")} (C08 e C20 estão fora).`);
  }

  const apiKey = envDoServidor("OPENAI_API_KEY") ?? "";
  if (!seco && !apiKey) throw new Error("Defina OPENAI_API_KEY no .env.local (rodada paga).");
  if (!seco && semBanco) throw new Error("--sem-banco só vale com --seco: a rodada paga lê a OBS de verdade.");
  const obs = semBanco ? obsDeFixture() : await carregarObs(createServiceClient(), apiKey, !seco);
  const escritorio = escritorioDeTeste();
  console.log(`Empresa: ${obs.nome} [${obs.origem}] | modo: ${seco ? "SECO (modelo falso, sem custo)" : "PAGO (modelo real)"} | teto US$ ${teto}`);

  const rodadas: Rodada[] = [];
  let total = 0;
  let parou: string | null = null;
  fora: for (const caso of casos as Caso[]) {
    for (let r = 1; r <= vezes; r++) {
      if (total >= teto) {
        parou = `Parado antes de ${caso.id} (run ${r}): o total ${usd(total)} chegou ao teto de US$ ${teto}.`;
        break fora;
      }
      const resultado = await rodarUm(caso, r, { obs, escritorio, seco, apiKey });
      total += resultado.custoUsd;
      rodadas.push(resultado);
      console.log(`${caso.id} run ${r}: ${resultado.veredito.toUpperCase()} ${usd(resultado.custoUsd)} (total ${usd(total)})${resultado.motivo ? ` | ${resultado.motivo}` : ""}`);
    }
  }

  writeFileSync(
    saida,
    JSON.stringify({ modo: seco ? "seco" : "pago", empresa: obs.nome, vezes, teto, totalUsd: total, parou, rodadas }, null, 2),
    "utf8",
  );
  console.log(`\n${tabela(rodadas)}\n\nTotal: ${usd(total)}${parou ? `\n${parou}` : ""}\nDetalhes: ${saida}`);
  const naoCodificado = casos.filter((c): c is Caso => c !== null && c.naoCodificado.length > 0);
  if (naoCodificado.length) {
    console.log("\nLinhas que o runner não codifica (cobertas por outros testes ou fora do alcance):");
    for (const c of naoCodificado) console.log(`- ${c.id}: ${c.naoCodificado.join(" | ")}`);
  }
}
