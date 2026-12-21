// The owner's label sheet (T3B-21): read OBS `observa` executions from production (READ ONLY: the launcher
// swaps the service client for scripts/ensaio/servico-somente-leitura.ts) and write the .xlsx plus the rounds
// JSON next to it; later, read the filled .xlsx and write the labels file (JSON lines) for T3B-17.
// Every file goes to `features/nucleo/testes/bancada/dados-reais/` (gitignored, B7). OBS only (never another
// company), DDD 00 test conversations left out. Texts pass through `mascarar` (cards, passwords).
//
//   node scripts/rotulos-do-nucleo.mjs gerar [--limite 80]
//   node scripts/rotulos-do-nucleo.mjs campanha --planilha <file.xlsx>   (adds the campaign tab to an existing sheet)
//   node scripts/rotulos-do-nucleo.mjs converter --planilha <file.xlsx>
//   node scripts/rotulos-do-nucleo.mjs converter-perguntas --planilha <arquivo.xlsx>
//   node scripts/rotulos-do-nucleo.mjs fontes      (T3B-24: prompt and documents of OBS, for the judge)
//   node scripts/rotulos-do-nucleo.mjs perguntas   (T3B-22: empty question sheet plus the list of OBS documents)
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { telefoneImpossivel } from "@/lib/avisos";
import { diaMesHoraSP } from "@/lib/fuso";
import { ehImportada, respostaDaIa, respostaHumana } from "@/lib/mensagem";
// eslint-disable-next-line no-restricted-imports -- bench script outside the app: the launcher swaps this client for the read-only one (scripts/ensaio/servico-somente-leitura.ts)
import { createServiceClient } from "@/lib/supabase/service";
import { mascarar } from "../../../regras/mascarar";
import { carregarObs } from "../../casos-pagos/empresas";
import {
  COLUNAS,
  COLUNAS_DA_CAMPANHA,
  linhaDaAbaDeCampanha,
  linhaDaPlanilha,
  rodadasDeCampanha,
  rotulosDaAbaDeCampanha,
  rotulosDaPlanilha,
  type Linha,
  type LinhaDaAbaDeCampanha,
  type LinhaDaPlanilha,
  type MensagemDaConversa,
  type RodadaDeCampanha,
  type RodadaReal,
} from "./rotulos";
import { perguntasDaPlanilha, type LinhaDePergunta } from "./perguntas";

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

const ABA_DA_CAMPANHA = "campanha";

type LeadEnviado = { campanha_id: string; lead_id: string; enviado_em: string; texto: string | null; prospeccao_leads: { telefone: string | null } | { telefone: string | null }[] | null };

/**
 * The answered campaign conversations of OBS (read only): a lead counts when it wrote at least once on or after
 * the send. Link by the last 8 digits of the phone (spellings of the ninth digit differ). The send itself is not a
 * `chat_messages` row (the cron sends through Evolution), so its stored text comes in as context, never as a row.
 */
export async function lerCampanha(svc: Svc, clientId: string): Promise<{ rodadas: RodadaDeCampanha[]; leads: number; vazias: number }> {
  const { data, error } = await svc
    .from("prospeccao_campanha_leads")
    .select("campanha_id, lead_id, enviado_em, texto, prospeccao_leads(telefone), prospeccao_campanhas!inner(client_id)")
    .eq("prospeccao_campanhas.client_id", clientId)
    .not("enviado_em", "is", null)
    .order("enviado_em");
  falhou("prospeccao_campanha_leads", error);
  const porLead = new Map<string, LeadEnviado>();
  // eslint-disable-next-line no-restricted-syntax -- embedded select (prospeccao_leads, prospeccao_campanhas!inner) is checked by the LeadEnviado shape below, not by the generated types
  for (const l of (data ?? []) as unknown as LeadEnviado[]) if (!porLead.has(l.lead_id)) porLead.set(l.lead_id, l);

  const rodadas: RodadaDeCampanha[] = [];
  let leads = 0;
  let vazias = 0;
  for (const l of porLead.values()) {
    const lead = Array.isArray(l.prospeccao_leads) ? l.prospeccao_leads[0] : l.prospeccao_leads;
    const digitos = (lead?.telefone ?? "").replace(/\D/g, "");
    if (digitos.length < 8 || telefoneImpossivel(digitos)) continue;
    const { data: msgs, error: em } = await svc
      .from("chat_messages")
      .select("id, phone, user_message, bot_message, message_type, created_at")
      .eq("client_id", clientId)
      // the stored phone may carry a suffix (@s.whatsapp.net): match the 8 digits anywhere, then confirm below
      .like("phone", `%${digitos.slice(-8)}%`)
      .gte("created_at", l.enviado_em)
      .order("id");
    falhou("chat_messages da campanha", em);
    const lidas = ((msgs ?? []) as (MensagemDaConversa & { phone: string })[]).filter((m) => m.phone.replace(/\D/g, "").endsWith(digitos.slice(-8)));
    if (!lidas.some((m) => m.user_message?.trim())) continue;
    leads++;
    const r = rodadasDeCampanha(`c:${l.campanha_id.slice(0, 8)}:${l.lead_id.slice(0, 8)}`, l.texto ? mascarar(l.texto) : null, lidas.map((m) => ({ ...m, user_message: m.user_message ? mascarar(m.user_message) : null, bot_message: m.bot_message ? mascarar(m.bot_message) : null })));
    rodadas.push(...r.rodadas);
    vazias += r.vazias;
  }
  return { rodadas, leads, vazias };
}

function abaDeCampanha(wb: import("exceljs").Workbook, rodadas: RodadaDeCampanha[]): void {
  const aba = wb.addWorksheet(ABA_DA_CAMPANHA);
  aba.columns = COLUNAS_DA_CAMPANHA.map((c) => ({ header: c.titulo, key: c.chave, width: c.largura }));
  for (const r of rodadas) aba.addRow(linhaDaAbaDeCampanha(r, diaMesHoraSP(Date.parse(r.inicio))));
  aba.getRow(1).font = { bold: true };
  aba.views = [{ state: "frozen", ySplit: 1 }];
  aba.eachRow((linha) => (linha.alignment = { wrapText: true, vertical: "top" }));
  for (let i = 2; i <= rodadas.length + 1; i++) aba.getCell(`F${i}`).dataValidation = { type: "list", allowBlank: true, formulae: ['"certo,errado"'] };
}

/**
 * Adds the campaign tab to a sheet that already exists (the owner may be labeling it: a copy is saved first, the
 * other tab is never touched) and writes `<name>.campanha.json` next to it.
 */
export async function acrescentarCampanha(planilha: string): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(planilha);
  if (wb.getWorksheet(ABA_DA_CAMPANHA)) throw new Error(`a planilha já tem a aba "${ABA_DA_CAMPANHA}"; nada foi alterado`);
  const svc = createServiceClient();
  const { rodadas, leads, vazias } = await lerCampanha(svc, await idDaObs(svc));
  copyFileSync(planilha, planilha.replace(/\.xlsx$/i, `.antes-da-campanha.xlsx`));
  abaDeCampanha(wb, rodadas);
  await wb.xlsx.writeFile(planilha);
  writeFileSync(planilha.replace(/\.xlsx$/i, ".campanha.json"), JSON.stringify(rodadas, null, 2), "utf8");
  console.log(`Campanha da OBS: ${leads} leads que escreveram, ${rodadas.length} respostas da IA na aba "${ABA_DA_CAMPANHA}", ${vazias} respostas gravadas vazias (não viram linha). Cópia da planilha anterior ao lado.`);
}

export async function gerar(limite: number): Promise<void> {
  const nomeDeHoje = `rotulos-${new Date().toISOString().slice(0, 10)}`;
  if (existsSync(join(PASTA, `${nomeDeHoje}.xlsx`))) {
    throw new Error(`${nomeDeHoje}.xlsx já existe e pode estar sendo rotulada: nada foi gerado. Para só acrescentar a aba da campanha: campanha --planilha <arquivo.xlsx>`);
  }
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

  const campanha = await lerCampanha(svc, clientId);
  abaDeCampanha(wb, campanha.rodadas);
  mkdirSync(PASTA, { recursive: true });
  const nome = nomeDeHoje;
  await wb.xlsx.writeFile(join(PASTA, `${nome}.xlsx`));
  writeFileSync(join(PASTA, `${nome}.campanha.json`), JSON.stringify(campanha.rodadas, null, 2), "utf8");
  console.log(`Campanha: ${campanha.leads} leads, ${campanha.rodadas.length} respostas da IA na aba "${ABA_DA_CAMPANHA}".`);
  writeFileSync(join(PASTA, `${nome}.rodadas.json`), JSON.stringify(rodadas, null, 2), "utf8");
  const comNucleo = rodadas.filter((r) => r.nucleo.length).length;
  console.log(`OBS: ${execucoes?.length ?? 0} execuções observa lidas (limite ${limite}), ${rodadas.length} na planilha (${comNucleo} com resposta do núcleo).`);
  console.log(`Planilha: ${join(PASTA, `${nome}.xlsx`)}`);
}

/** The "de onde veio" cell of a row, found by the header (the column was added by hand); absent = empty. */
function origemDaLinha(aba: import("exceljs").Worksheet, linha: import("exceljs").Row): string {
  let coluna = 0;
  aba.getRow(1).eachCell((c, i) => {
    if (c.text.trim().toLowerCase() === "de onde veio") coluna = i;
  });
  return coluna ? (linha.getCell(coluna).text ?? "") : "";
}

export async function converter(planilha: string): Promise<void> {
  const rodadasArq = planilha.replace(/\.xlsx$/i, ".rodadas.json");
  const rodadas = JSON.parse(readFileSync(rodadasArq, "utf8")) as RodadaReal[];
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(planilha);
  const aba = wb.getWorksheet("rotulos") ?? wb.worksheets[0];
  if (!aba) throw new Error("planilha sem aba");
  const linhas: LinhaDaPlanilha[] = [];
  aba.eachRow((linha, n) => {
    if (n === 1) return;
    linhas.push({ ...(Object.fromEntries(COLUNAS.map((c, i) => [c.chave, linha.getCell(i + 1).text ?? ""])) as LinhaDaPlanilha), origem: origemDaLinha(aba, linha) });
  });
  const r = rotulosDaPlanilha(linhas, rodadas);
  if (!r.ok) throw new Error(`a planilha tem ${r.erros.length} problema(s), nada foi convertido:\n${r.erros.join("\n")}`);
  const todos = [...r.rotulos];
  const abaCampanha = wb.getWorksheet(ABA_DA_CAMPANHA);
  if (abaCampanha) {
    const rodadasDaCampanha = JSON.parse(readFileSync(planilha.replace(/\.xlsx$/i, ".campanha.json"), "utf8")) as RodadaDeCampanha[];
    const linhasDaCampanha: LinhaDaAbaDeCampanha[] = [];
    abaCampanha.eachRow((linha, n) => {
      if (n === 1) return;
      linhasDaCampanha.push({ ...(Object.fromEntries(COLUNAS_DA_CAMPANHA.map((c, i) => [c.chave, linha.getCell(i + 1).text ?? ""])) as LinhaDaAbaDeCampanha), origem: origemDaLinha(abaCampanha, linha) });
    });
    const rc = rotulosDaAbaDeCampanha(linhasDaCampanha, rodadasDaCampanha);
    if (!rc.ok) throw new Error(`a aba da campanha tem ${rc.erros.length} problema(s), nada foi convertido:\n${rc.erros.join("\n")}`);
    todos.push(...rc.rotulos);
  }
  const saida = join(PASTA, `${basename(planilha, ".xlsx")}.jsonl`);
  writeFileSync(saida, todos.map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");
  for (const aba of ["atendimento", "campanha"] as const) {
    const da = todos.filter((x) => x.aba === aba);
    const certos = da.filter((x) => x.rotulo === "certo").length;
    console.log(`aba ${aba}: ${da.length} rótulos (${certos} certos, ${da.length - certos} errados)`);
  }
  console.log(saida);
}

/** T3B-22: the approved `perguntas` tab becomes a JSON lines file in PASTA. Reads the sheet, never writes to it, and touches no database. Prints totals only, never question text. */
export async function converterPerguntas(planilha: string): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(planilha);
  const aba = wb.getWorksheet("perguntas");
  if (!aba) throw new Error(`a planilha não tem a aba "perguntas"; nada foi convertido`);
  const linhas: LinhaDePergunta[] = [];
  aba.eachRow((linha, n) => {
    if (n === 1) return;
    linhas.push({
      linha: n,
      pergunta: linha.getCell(1).text ?? "",
      respostaEsperada: linha.getCell(2).text ?? "",
      documento: linha.getCell(3).text ?? "",
      estilo: linha.getCell(4).text ?? "",
      aprovada: linha.getCell(5).text ?? "",
    });
  });
  const r = perguntasDaPlanilha(linhas);
  if (!r.ok) throw new Error(`a planilha tem ${r.erros.length} problema(s), nada foi convertido:\n${r.erros.join("\n")}`);
  mkdirSync(PASTA, { recursive: true });
  const saida = join(PASTA, `${basename(planilha.replace(/\.xlsx$/i, ""))}.jsonl`);
  writeFileSync(saida, r.perguntas.length ? `${r.perguntas.map((p) => JSON.stringify(p)).join("\n")}\n` : "", "utf8");
  console.log(`convertidas: ${r.perguntas.length}`);
  console.log(`recusadas: ${r.recusadas}`);
  const porDocumento = new Map<string, number>();
  for (const p of r.perguntas) if (p.documento !== null) porDocumento.set(p.documento, (porDocumento.get(p.documento) ?? 0) + 1);
  for (const [documento, total] of porDocumento) console.log(`documento ${documento}: ${total}`);
  console.log(`fora dos documentos: ${r.perguntas.filter((p) => p.estilo === "fora").length}`);
  for (const estilo of ["formal", "zap", "fora"] as const) {
    console.log(`estilo ${estilo}: ${r.perguntas.filter((p) => p.estilo === estilo).length}`);
  }
  console.log(saida);
}

/**
 * T3B-24: what the judge may take as true of OBS (the served prompt and the knowledge documents), read only, for
 * `scripts/calibrar-juiz.mjs --fontes`. Without it the judge cannot tell an invented price from a registered one.
 */
export async function fontes(): Promise<void> {
  const svc = createServiceClient();
  const clientId = await idDaObs(svc);
  const { data, error } = await svc
    .from("knowledge_chunks")
    .select("content, chunk_index, knowledge_documents!inner(title)")
    .eq("client_id", clientId)
    .order("document_id")
    .order("chunk_index");
  falhou("knowledge_chunks", error);
  const obs = await carregarObs(svc, "", false);
  const dados = ["Prompt da empresa:", obs.persona(false), "Documentos da empresa:", ...(data ?? []).map((t) => t.content)];
  mkdirSync(PASTA, { recursive: true });
  const arquivo = join(PASTA, `fontes-obs-${new Date().toISOString().slice(0, 10)}.json`);
  writeFileSync(arquivo, JSON.stringify({ dados }, null, 2), "utf8");
  console.log(`fontes da OBS: ${data?.length ?? 0} trechos, ${dados.join("\n").length} caracteres: ${arquivo}`);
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
  if (args[0] === "fontes") return fontes();
  if (args[0] === "campanha") {
    const p = valor("planilha");
    if (!p) throw new Error("use: campanha --planilha <arquivo.xlsx>");
    return acrescentarCampanha(p);
  }
  if (args[0] === "converter") {
    const p = valor("planilha");
    if (!p) throw new Error("use: converter --planilha <arquivo.xlsx>");
    return converter(p);
  }
  if (args[0] === "converter-perguntas") {
    const p = valor("planilha");
    if (!p) throw new Error("use: converter-perguntas --planilha <arquivo.xlsx>");
    return converterPerguntas(p);
  }
  throw new Error("use: gerar [--limite 80] | campanha --planilha <arquivo.xlsx> | converter --planilha <arquivo.xlsx> | converter-perguntas --planilha <arquivo.xlsx> | perguntas | fontes");
}
