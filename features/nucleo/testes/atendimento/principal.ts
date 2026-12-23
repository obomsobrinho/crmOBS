// The attendance test: reads the owner's sheet, runs every conversation on the core and writes the results next
// to it. NOT part of vitest nor of CI: only the launcher starts it, and a real run spends money.
//
//   node scripts/teste-atendimento.mjs --seco                                   (fake model, nothing paid)
//   node scripts/teste-atendimento.mjs --teto 5                                 (PAID: the whole sheet)
//   node scripts/teste-atendimento.mjs --teto 0.5 --linhas 3,71a --empresa clinica
//   node scripts/teste-atendimento.mjs --julgar <results.jsonl> --juiz <openrouter model> --teto 3   (PAID)
//   node scripts/teste-atendimento.mjs --recorrigir <results.jsonl>             (free: grades a saved run again)
//
// Main situations: phrase "a" runs 5 times and must pass all 5, phrase "b" once; the others once; everything on
// both companies. Each conversation is written as soon as it ends: the same --saida continues a run that stopped
// (what passed or failed is not paid again; what was inconclusive runs again).
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runAgent } from "@/lib/agent";
import { estimarTokens } from "@/lib/agent-prompt";
import { envDoServidor } from "@/lib/env";
import { diaIsoSP } from "@/lib/fuso";
import { criarJuiz, montarPromptDoJuiz } from "../bancada/juiz/julgar";
import type { VereditoDoJuiz } from "../bancada/juiz/combinar";
import { modeloSeco } from "../casos-pagos/modelo-seco";
import { conferirCobertura } from "./corretor";
import { entradaDoJuiz, rubricaDaLinha } from "./juiz";
import { EMPRESAS, lerPlanilha, type Linha, type NomeDaEmpresa, type Planilha } from "./planilha";
import { gravarPlanilhaDeResultado, resumoDoTeste } from "./resultado";
import { recorrigir, rodarLinha, type Resultado } from "./rodar";

const PASTA = fileURLToPath(new URL("../bancada/dados-reais/", import.meta.url));
const VEZES_DA_PRINCIPAL = 5;
/** This many conversations in a row with no result (model down, no credit) stop the run. */
const QUEDAS_SEGUIDAS = 10;
const usd = (n: number) => `US$ ${n.toFixed(4)}`;

export type Julgado = Resultado & { juiz?: VereditoDoJuiz[] };
type Tarefa = { linha: Linha; empresa: NomeDaEmpresa; rodada: number };

const chave = (r: { id: string; empresa: string; rodada: number }) => `${r.id}|${r.empresa}|${r.rodada}`;

export function tarefas(linhas: Linha[], empresas: NomeDaEmpresa[]): Tarefa[] {
  return linhas.flatMap((linha) =>
    empresas.flatMap((empresa) =>
      Array.from({ length: linha.principal && linha.id.endsWith("a") ? VEZES_DA_PRINCIPAL : 1 }, (_, i) => ({ linha, empresa, rodada: i + 1 })),
    ),
  );
}

/** "3,71a" = every phrase of 3 and the phrase "a" of 71. */
export function escolherLinhas(linhas: Linha[], pedido: string | null): Linha[] {
  if (!pedido) return linhas;
  const quais = pedido.split(",").map((s) => s.trim()).filter(Boolean);
  const perdida = quais.find((q) => !linhas.some((l) => l.id === q || l.situacao === q));
  if (perdida) throw new Error(`--linhas: "${perdida}" não está na planilha`);
  return linhas.filter((l) => quais.includes(l.id) || quais.includes(l.situacao));
}

/** The last record of each conversation wins (a judged one is written again). */
export function lerResultados(caminho: string): Julgado[] {
  if (!existsSync(caminho)) return [];
  const porChave = new Map<string, Julgado>();
  for (const l of readFileSync(caminho, "utf8").split("\n")) if (l.trim()) porChave.set(chave(JSON.parse(l)), JSON.parse(l));
  return [...porChave.values()];
}

/** At most `n` at a time; nothing new starts after `parar` answers true. */
async function emParalelo<T>(itens: T[], n: number, parar: () => boolean, f: (x: T) => Promise<void>): Promise<number> {
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < itens.length && !parar()) await f(itens[i++]);
    }),
  );
  return itens.length - i;
}

function lerArgumentos(args: string[]) {
  const valor = (nome: string) => {
    const i = args.indexOf(`--${nome}`);
    if (i < 0) return null;
    const v = args[i + 1];
    if (!v || v.startsWith("--")) throw new Error(`--${nome} precisa de um valor`);
    return v;
  };
  const conhecidos = ["planilha", "linhas", "empresa", "paralelo", "teto", "saida", "julgar", "juiz", "recorrigir", "seco"];
  const estranho = args.find((a) => a.startsWith("--") && !conhecidos.includes(a.slice(2)));
  if (estranho) throw new Error(`argumento desconhecido: ${estranho}`);
  const seco = args.includes("--seco");
  const recorrigir = valor("recorrigir");
  const teto = Number(valor("teto") ?? (seco ? 0 : Number.NaN));
  if (!seco && !recorrigir && !(teto > 0)) throw new Error("rodada paga: diga o limite de gasto em dólares com --teto");
  const empresa = valor("empresa");
  if (empresa && !EMPRESAS.includes(empresa as NomeDaEmpresa)) throw new Error(`--empresa aceita: ${EMPRESAS.join(" ou ")}`);
  return {
    seco,
    teto,
    planilha: valor("planilha") ?? `${PASTA}teste-atendimento.xlsx`,
    linhas: valor("linhas"),
    empresas: empresa ? [empresa as NomeDaEmpresa] : EMPRESAS,
    paralelo: Math.max(1, Number(valor("paralelo") ?? 6) || 1),
    saida: valor("saida"),
    julgar: valor("julgar"),
    recorrigir,
    juiz: valor("juiz"),
  };
}

function chaveDeApi(nome: "OPENAI_API_KEY" | "OPENROUTER_API_KEY"): string {
  const k = envDoServidor(nome) ?? "";
  if (!k) throw new Error(`Defina ${nome} no .env.local (rodada paga).`);
  return k;
}

async function rodarTudo(o: ReturnType<typeof lerArgumentos>, planilha: Planilha, saida: string) {
  const todas = tarefas(escolherLinhas(planilha.linhas, o.linhas), o.empresas);
  const prontas = new Set(lerResultados(saida).filter((r) => r.estado !== "inconclusivo").map(chave));
  const faltam = todas.filter((t) => !prontas.has(chave({ id: t.linha.id, empresa: t.empresa, rodada: t.rodada })));
  const ambiente = { planilha, modelo: o.seco ? modeloSeco : runAgent, apiKey: o.seco ? "" : chaveDeApi("OPENAI_API_KEY"), seco: o.seco };
  console.log(`${faltam.length} conversas${prontas.size ? ` (${prontas.size} já feitas)` : ""} | ${o.seco ? "SECO, sem custo" : `PAGO, limite US$ ${o.teto}`}`);
  let gasto = 0;
  let feitas = 0;
  let quedas = 0;
  const parar = () => quedas >= QUEDAS_SEGUIDAS || (!o.seco && gasto >= o.teto);
  const sobraram = await emParalelo(faltam, o.paralelo, parar, async (t) => {
    const r = await rodarLinha(t.linha, t.empresa, t.rodada, ambiente);
    gasto += r.custoUsd;
    feitas++;
    quedas = r.estado === "inconclusivo" ? quedas + 1 : 0;
    appendFileSync(saida, `${JSON.stringify(r)}\n`, "utf8");
    if (!o.seco && (r.estado !== "passou" || feitas % 25 === 0)) console.log(`${feitas}/${faltam.length} ${usd(gasto)} | ${r.id} ${r.empresa} ${r.rodada}: ${r.estado} ${r.erros.join(" | ")}`);
  });
  if (sobraram) console.log(`Parou ${quedas >= QUEDAS_SEGUIDAS ? "porque o modelo não responde" : `no limite de US$ ${o.teto}`}: faltam ${sobraram} conversas. O mesmo comando com --saida continua daqui.`);
  console.log(`Custo desta rodada: ${usd(gasto)}`);
}

async function julgarTudo(o: ReturnType<typeof lerArgumentos>, planilha: Planilha, saida: string) {
  const porId = new Map(planilha.linhas.map((l) => [l.id, l]));
  const faltam = lerResultados(saida).filter((r) => r.estado !== "inconclusivo" && !r.juiz && porId.has(r.id));
  if (o.seco) {
    const tokens = faltam.reduce((s, r) => {
      const l = porId.get(r.id)!;
      const p = montarPromptDoJuiz(entradaDoJuiz(l, r, planilha), rubricaDaLinha(l));
      return s + estimarTokens(p.sistema + p.usuario);
    }, 0);
    console.log(`${faltam.length} conversas para o juiz ler, cerca de ${tokens} tokens de entrada. Nada foi chamado.`);
    return;
  }
  if (!o.juiz) throw new Error("diga o modelo do juiz com --juiz (um id do OpenRouter que não seja openai/)");
  const juiz = criarJuiz({ modelo: o.juiz, chave: chaveDeApi("OPENROUTER_API_KEY") });
  const sobraram = await emParalelo(faltam, o.paralelo, () => juiz.custo() >= o.teto, async (r) => {
    const l = porId.get(r.id)!;
    try {
      const v = await juiz.julgar(entradaDoJuiz(l, r, planilha), rubricaDaLinha(l));
      appendFileSync(saida, `${JSON.stringify({ ...r, juiz: v })}\n`, "utf8");
    } catch (e) {
      console.log(`${chave(r)}: o juiz não respondeu (${e instanceof Error ? e.message : String(e)})`);
    }
  });
  console.log(`Juiz: ${juiz.chamadas()} leituras, ${usd(juiz.custo())}${sobraram ? `. Parou no limite: faltam ${sobraram}` : ""}`);
}

export async function principal(args: string[]): Promise<void> {
  const o = lerArgumentos(args);
  const planilha = await lerPlanilha(o.planilha);
  conferirCobertura(planilha.linhas);
  const pronta = o.julgar ?? o.recorrigir;
  const saida = pronta ?? o.saida ?? `${PASTA}resultado-atendimento-${diaIsoSP(Date.now())}${o.seco ? "-seco" : ""}.jsonl`;
  if (pronta && !existsSync(saida)) throw new Error(`não achei o arquivo de resultados ${saida}`);
  // A dry result is never kept between runs: it would count as done.
  if (o.seco && !pronta) writeFileSync(saida, "", "utf8");
  if (o.julgar) await julgarTudo(o, planilha, saida);
  else if (!o.recorrigir) await rodarTudo(o, planilha, saida);
  const porId = new Map(planilha.linhas.map((l) => [l.id, l]));
  const resultados = lerResultados(saida).map((r) => (o.recorrigir && porId.has(r.id) ? { ...r, ...recorrigir(porId.get(r.id)!, r, planilha) } : r));
  if (o.recorrigir) writeFileSync(saida, resultados.map((r) => `${JSON.stringify(r)}\n`).join(""), "utf8");
  const resumo = resumoDoTeste(planilha.linhas, resultados);
  const xlsx = saida.replace(/\.jsonl$/, "") + ".xlsx";
  await gravarPlanilhaDeResultado(xlsx, planilha.linhas, resultados, resumo);
  console.log(`\nSituações: ${resumo.aprovadas} aprovadas de ${resumo.situacoes.length}. Conversas: ${resumo.passou} passaram, ${resumo.errou} erraram, ${resumo.inconclusivo} sem resultado.`);
  for (const s of resumo.situacoes.filter((x) => !x.aprovada)) console.log(`- ${s.situacao} ${s.titulo} (${s.passou}/${s.total}): ${s.motivos.slice(0, 3).join(" | ").slice(0, 260)}`);
  console.log(`\nPara ler: ${xlsx}\nCompleto: ${saida}`);
}
