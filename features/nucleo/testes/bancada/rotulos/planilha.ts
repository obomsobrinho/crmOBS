// The owner's label sheet (T3B-21): read OBS `observa` executions from production (READ ONLY: the launcher
// swaps the service client for scripts/ensaio/servico-somente-leitura.ts) and write the .xlsx plus the rounds
// JSON next to it; later, read the filled .xlsx and write the labels file (JSON lines) for T3B-17.
// Every file goes to `features/nucleo/testes/bancada/dados-reais/` (gitignored, B7). OBS only (never another
// company), DDD 00 test conversations left out. Texts pass through `mascarar` (cards, passwords).
//
//   node scripts/rotulos-do-nucleo.mjs gerar [--limite 80]
//   node scripts/rotulos-do-nucleo.mjs converter --planilha <file.xlsx>
//   node scripts/rotulos-do-nucleo.mjs perguntas   (T3B-22: empty question sheet plus the list of OBS documents)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { telefoneImpossivel } from "@/lib/avisos";
import { diaMesHoraSP } from "@/lib/fuso";
import { ehImportada, respostaDaIa, respostaHumana } from "@/lib/mensagem";
// eslint-disable-next-line no-restricted-imports -- bench script outside the app: the launcher swaps this client for the read-only one (scripts/ensaio/servico-somente-leitura.ts)
import { createServiceClient } from "@/lib/supabase/service";
import { mascarar } from "../../../regras/mascarar";
import { COLUNAS, linhaDaPlanilha, rotulosDaPlanilha, type Linha, type LinhaDaPlanilha, type RodadaReal } from "./rotulos";

export const PASTA = fileURLToPath(new URL("../dados-reais/", import.meta.url));
const HISTORICO_ANTES = 8;

type Svc = ReturnType<typeof createServiceClient>;
type Passo = { execucao_id: string; ordem: number; tipo: string; resumo: Record<string, unknown> | null };
type Mensagem = { id: number; user_message: string | null; bot_message: string | null; message_type: string | null; created_at: string };

function falhou(o: string, e: { message: string } | null): void {
  if (e) throw new Error(`${o}: ${e.message}`);
}

const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map(mascarar) : []);
const ids = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n) && n > 0) : []);

async function idDaObs(svc: Svc): Promise<string> {
  const { data, error } = await svc.from("clients").select("id").eq("name", "OBS");
  falhou("clients", error);
  if (!data || data.length !== 1) throw new Error(`esperava exatamente um tenant OBS, achei ${data?.length ?? 0}`);
  return data[0].id;
}

async function rodadaDe(svc: Svc, clientId: string, e: { id: string; phone: string; inicio: string }, passos: Passo[]): Promise<RodadaReal | null> {
  const contexto = passos.find((p) => p.tipo === "contexto" && Array.isArray(p.resumo?.mensagens));
  const lidas = ids(contexto?.resumo?.mensagens);
  if (!lidas.length) return null;
  const historicoAte = Number(contexto?.resumo?.historicoAte ?? Math.min(...lidas));
  const modelo = [...passos].reverse().find((p) => p.tipo === "modelo" && textos(p.resumo?.respostas).length > 0);
  const barrada = passos.some((p) => p.tipo === "conferencia" && p.resumo?.recusada === true);
  const colunas = "id, user_message, bot_message, message_type, created_at";

  const [daRodada, antes, depois] = await Promise.all([
    svc.from("chat_messages").select(colunas).eq("client_id", clientId).in("id", lidas).order("id"),
    svc.from("chat_messages").select(colunas).eq("client_id", clientId).eq("phone", e.phone).lt("id", Math.min(...lidas)).order("id", { ascending: false }).limit(HISTORICO_ANTES),
    // Same window as `nucleo_admin_execucoes` (what today's engine answered to the same messages); who replied is lib/mensagem.ts.
    svc
      .from("chat_messages")
      .select(colunas)
      .eq("client_id", clientId)
      .eq("phone", e.phone)
      .gte("id", historicoAte)
      .not("bot_message", "is", null)
      .lte("created_at", new Date(Date.parse(e.inicio) + 3 * 60_000).toISOString())
      .order("id")
      .limit(5),
  ]);
  falhou("chat_messages da rodada", daRodada.error);
  falhou("chat_messages antes", antes.error);
  falhou("chat_messages do motor atual", depois.error);

  const linhasAntes: Linha[] = [];
  for (const m of ((antes.data ?? []) as Mensagem[]).reverse()) {
    if (ehImportada(m.message_type)) continue;
    if (m.user_message?.trim()) linhasAntes.push({ de: "cliente", texto: mascarar(m.user_message) });
    if (m.bot_message?.trim() && (respostaDaIa(m) || respostaHumana(m))) linhasAntes.push({ de: respostaDaIa(m) ? "ia" : "time", texto: mascarar(m.bot_message) });
  }
  const atual = ((depois.data ?? []) as Mensagem[])
    .filter(respostaDaIa)
    .flatMap((m) => textos([m.bot_message]));
  return {
    id: e.id,
    inicio: e.inicio,
    antes: linhasAntes,
    cliente: ((daRodada.data ?? []) as Mensagem[]).flatMap((m) => textos([m.user_message])),
    nucleo: textos(modelo?.resumo?.respostas),
    barrada,
    atual,
  };
}

export async function gerar(limite: number): Promise<void> {
  const svc = createServiceClient();
  const clientId = await idDaObs(svc);
  const { data: execucoes, error } = await svc
    .from("nucleo_execucoes")
    .select("id, phone, inicio")
    .eq("client_id", clientId)
    .eq("modo", "observa")
    .order("inicio", { ascending: false })
    .limit(limite);
  falhou("nucleo_execucoes", error);
  const validas = (execucoes ?? []).filter((e) => !telefoneImpossivel(e.phone));
  const { data: passos, error: ep } = validas.length
    ? await svc.from("nucleo_passos").select("execucao_id, ordem, tipo, resumo").eq("client_id", clientId).in("execucao_id", validas.map((e) => e.id)).order("ordem")
    : { data: [], error: null };
  falhou("nucleo_passos", ep);

  const rodadas: RodadaReal[] = [];
  for (const e of [...validas].reverse()) {
    const r = await rodadaDe(svc, clientId, e, ((passos ?? []) as Passo[]).filter((p) => p.execucao_id === e.id));
    if (r && (r.nucleo.length || r.atual.length)) rodadas.push(r);
  }

  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const aba = wb.addWorksheet("rotulos");
  aba.columns = COLUNAS.map((c) => ({ header: c.titulo, key: c.chave, width: c.largura }));
  for (const r of rodadas) aba.addRow(linhaDaPlanilha(r, diaMesHoraSP(Date.parse(r.inicio))));
  aba.getRow(1).font = { bold: true };
  aba.views = [{ state: "frozen", ySplit: 1 }];
  aba.eachRow((linha) => (linha.alignment = { wrapText: true, vertical: "top" }));
  const lista = { type: "list" as const, allowBlank: true, formulae: ['"certo,errado"'] };
  for (let i = 2; i <= rodadas.length + 1; i++) {
    aba.getCell(`F${i}`).dataValidation = lista;
    aba.getCell(`I${i}`).dataValidation = lista;
  }

  mkdirSync(PASTA, { recursive: true });
  const nome = `rotulos-${new Date().toISOString().slice(0, 10)}`;
  await wb.xlsx.writeFile(join(PASTA, `${nome}.xlsx`));
  writeFileSync(join(PASTA, `${nome}.rodadas.json`), JSON.stringify(rodadas, null, 2), "utf8");
  const comNucleo = rodadas.filter((r) => r.nucleo.length).length;
  console.log(`OBS: ${execucoes?.length ?? 0} execuções observa lidas (limite ${limite}), ${rodadas.length} na planilha (${comNucleo} com resposta do núcleo).`);
  console.log(`Planilha: ${join(PASTA, `${nome}.xlsx`)}`);
}

export async function converter(planilha: string): Promise<void> {
  const rodadasArq = planilha.replace(/\.xlsx$/i, ".rodadas.json");
  const rodadas = JSON.parse(readFileSync(rodadasArq, "utf8")) as RodadaReal[];
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(planilha);
  const aba = wb.worksheets[0];
  if (!aba) throw new Error("planilha sem aba");
  const linhas: LinhaDaPlanilha[] = [];
  aba.eachRow((linha, n) => {
    if (n === 1) return;
    linhas.push(Object.fromEntries(COLUNAS.map((c, i) => [c.chave, linha.getCell(i + 1).text ?? ""])) as LinhaDaPlanilha);
  });
  const r = rotulosDaPlanilha(linhas, rodadas);
  if (!r.ok) throw new Error(`a planilha tem ${r.erros.length} problema(s), nada foi convertido:\n${r.erros.join("\n")}`);
  const saida = join(PASTA, `${basename(planilha, ".xlsx")}.jsonl`);
  writeFileSync(saida, r.rotulos.map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");
  const certos = r.rotulos.filter((x) => x.rotulo === "certo").length;
  console.log(`${r.rotulos.length} rótulos (${certos} certos, ${r.rotulos.length - certos} errados): ${saida}`);
}

/** T3B-22: an empty sheet for the owner's knowledge questions, with the OBS documents listed in a second tab. */
export async function perguntas(): Promise<void> {
  const svc = createServiceClient();
  const clientId = await idDaObs(svc);
  const { data: docs, error } = await svc.from("knowledge_documents").select("title, status, chunk_count").eq("client_id", clientId).order("title");
  falhou("knowledge_documents", error);
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const aba = wb.addWorksheet("perguntas");
  aba.columns = [
    { header: "pergunta (como o cliente escreveria)", key: "pergunta", width: 50 },
    { header: "resposta esperada", key: "resposta", width: 60 },
    { header: "documento esperado (nome da aba documentos)", key: "documento", width: 40 },
  ];
  aba.getRow(1).font = { bold: true };
  aba.views = [{ state: "frozen", ySplit: 1 }];
  const lista = wb.addWorksheet("documentos");
  lista.columns = [
    { header: "documento", key: "title", width: 60 },
    { header: "estado", key: "status", width: 14 },
    { header: "trechos", key: "chunk_count", width: 10 },
  ];
  lista.getRow(1).font = { bold: true };
  for (const d of docs ?? []) lista.addRow(d);
  mkdirSync(PASTA, { recursive: true });
  const arquivo = join(PASTA, "perguntas.xlsx");
  await wb.xlsx.writeFile(arquivo);
  console.log(`Planilha de perguntas (${docs?.length ?? 0} documentos da OBS listados): ${arquivo}`);
}

export async function principal(args: string[]): Promise<void> {
  const valor = (nome: string) => {
    const i = args.indexOf(`--${nome}`);
    return i >= 0 ? (args[i + 1] ?? null) : null;
  };
  if (args[0] === "gerar") return gerar(Math.max(1, Number(valor("limite") ?? 80) || 80));
  if (args[0] === "perguntas") return perguntas();
  if (args[0] === "converter") {
    const p = valor("planilha");
    if (!p) throw new Error("use: converter --planilha <arquivo.xlsx>");
    return converter(p);
  }
  throw new Error("use: gerar [--limite 80] | converter --planilha <arquivo.xlsx> | perguntas");
}
