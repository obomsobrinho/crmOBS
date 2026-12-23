import fs from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { FONE_TESTE, NOME_TESTE, servico, tenantDeTeste } from "./semente";
import { listaDeTabelasDoContato, TABELAS_MANTIDAS_DO_CONTATO } from "../lib/apagar-contato";
import { feriadoDoDia } from "../lib/feriados";
import { diaIsoSP, FUSO } from "../lib/fuso";

// Esta suíte roda no relógio REAL (o n8n não aceita `agoraTeste`). "Amanhã às 15h"
// falhou numa sexta (16/10/2026): amanhã era sábado, a OBM não abre, e a IA acertou
// ao recusar. O dia pedido é sempre um dia útil de 2 a 6 dias à frente, pelo nome.
function diaUtilAFrente(): string {
  const nomes = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  const curto = new Intl.DateTimeFormat("en-US", { timeZone: FUSO, weekday: "short" });
  const idx = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  for (let d = 2; d <= 6; d++) {
    const dia = idx.indexOf(curto.format(new Date(Date.now() + d * 86_400_000)));
    // 23/12/2026: "sexta" was Christmas and the agenda rightly refused it.
    if (dia >= 1 && dia <= 5 && feriadoDoDia(diaIsoSP(Date.now() + d * 86_400_000))?.tipo !== "nacional") return nomes[dia];
  }
  return "terça";
}

// ATENDIMENTO DE PONTA A PONTA (01/10/2026, pedido do dono: "só me mande testar
// depois de estar 100%").
//
// Cada cenário manda à MÃO o que a Evolution mandaria (o webhook de verdade do
// n8n de produção), com o telefone impossível (DDD 00), e confere o resultado no
// banco e na tela de Conversas: n8n -> cérebro real -> Supabase -> CRM. A
// resposta da IA NÃO sai pelo WhatsApp: os nós `Telefone real?` do n8n pulam
// toda chamada da Evolution para 5500... (03/10/2026, o número de teste foi
// restringido pelo WhatsApp com 403 depois de rodadas mandando de verdade;
// docs/adr/2026-10-03-test-phone-never-reaches-evolution.md).
//
// ⚠️ O cenário de agendamento troca o destino de avisos do tenant de teste por
// um número impossível enquanto roda, e devolve o original no fim (senão o aviso
// "Conversa marcada" iria de verdade para o grupo do dono).
//
// Paga (modelo, Whisper e visão de verdade): só roda com `npm run test:e2e:n8n`.

// ⚠️ O caminho do webhook é SEGREDO desde 02/10/2026 (R-01 da auditoria): vem
// só de `E2E_N8N_WEBHOOK` no `.env.e2e.local`, nunca escrito aqui.
const WEBHOOK = process.env.E2E_N8N_WEBHOOK ?? "";
test.skip(!WEBHOOK, "defina E2E_N8N_WEBHOOK no .env.e2e.local (caminho secreto do webhook do atendimento)");
const INSTANCIA = process.env.E2E_N8N_INSTANCIA || "OBM";
const JID = `${FONE_TESTE}@s.whatsapp.net`;
const AUDIO = fs.readFileSync("e2e/fixtures/audio-whatsapp.ogg").toString("base64");
const SEM_TRANSCRICAO = "[Áudio enviado. Não foi possível transcrever.]";

let clientId = "";
let seq = 0;
// Instante do primeiro envio do cenário: só conta resposta que chegou DEPOIS dele
// (o cenário de agendamento grava respostas antigas para montar a conversa).
let desde = 0;

type Linha = {
  id: number;
  created_at: string;
  user_message: string | null;
  bot_message: string | null;
  media_type: string | null;
  media_url: string | null;
};

async function limpar() {
  const svc = servico();
  // `agendamentos` (24/11/2026): o cenário de agendamento MARCA de verdade na agenda própria
  // do tenant de teste; sem apagar, a rodada seguinte no mesmo dia encontra o horário ocupado
  // e a IA oferece outro (o cenário falhou assim às 12h de 24/11 depois da rodada das 01h52).
  // A função oficial de apagar um contato leva também a memória e as pendências do núcleo, que
  // sobravam de um cenário para o outro (23/12/2026).
  const { error } = await svc.rpc("apagar_contato", {
    p_client_id: clientId,
    p_phone: JID,
    p_lista: listaDeTabelasDoContato(),
    p_mantidas: [...TABELAS_MANTIDAS_DO_CONTATO],
  });
  expect(error, "limpou o contato de teste").toBeNull();
  await svc.from("agent_turns").delete().eq("client_id", clientId).like("phone", `${FONE_TESTE}%`);
}

async function enviar(message: Record<string, unknown>, messageType: string, id?: string) {
  if (!desde) desde = Date.now() - 2000;
  const corpo = {
    event: "messages.upsert",
    instance: INSTANCIA,
    data: {
      key: { remoteJid: JID, fromMe: false, id: id ?? `E2EN8N${Date.now()}${seq++}` },
      pushName: NOME_TESTE,
      message,
      messageType,
      messageTimestamp: Math.floor(Date.now() / 1000),
    },
  };
  const r = await fetch(WEBHOOK, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  expect(r.status, "o webhook do n8n aceitou").toBe(200);
}

const texto = (t: string) => enviar({ conversation: t }, "conversation");
const audio = () => enviar({ audioMessage: { mimetype: "audio/ogg; codecs=opus" }, base64: AUDIO }, "audioMessage");
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function linhas(): Promise<Linha[]> {
  const { data } = await servico()
    .from("chat_messages")
    .select("id, created_at, user_message, bot_message, media_type, media_url")
    .eq("client_id", clientId)
    .like("phone", `${FONE_TESTE}%`)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  return (data ?? []) as Linha[];
}

const respostas = (l: Linha[]) =>
  l.filter((x) => x.bot_message?.trim() && Date.parse(x.created_at) >= desde);
/** O que a pessoa mandou: a mídia da IA também tem `media_url`, e nunca `user_message`. */
const recebidas = (l: Linha[]) => l.filter((x) => x.user_message?.trim() && !x.user_message.startsWith("[Reação]"));

/** Espera a primeira resposta da IA e depois mais um tempo, para pegar uma SEGUNDA que não devia existir. */
async function respostaUnica(folgaMs = 25_000): Promise<Linha[]> {
  await expect
    .poll(async () => respostas(await linhas()).length, { timeout: 120_000, intervals: [3000] })
    .toBeGreaterThanOrEqual(1);
  await espera(folgaMs);
  const l = await linhas();
  // O núcleo grava uma linha por balão (23/12/2026): uma resposta só = uma rodada que enviou, não um balão.
  const { data, error } = await servico()
    .from("nucleo_execucoes")
    .select("resultado")
    .eq("client_id", clientId)
    .like("phone", `${FONE_TESTE}%`)
    .gte("inicio", new Date(desde).toISOString())
    .in("resultado", ["enviou", "pediu_pessoa"]);
  expect(error).toBeNull();
  expect(data ?? [], `uma resposta só para o lote: ${respostas(l).map((x) => x.bot_message).join(" / ")}`).toHaveLength(1);
  return l;
}

async function imagemBase64(page: Page): Promise<string> {
  await page.setContent(
    `<div style="font:28px sans-serif;padding:24px;background:#fff;color:#111;width:520px">Orçamento: troca de tela do celular, modelo X12, R$ 450</div>`
  );
  return (await page.locator("div").screenshot()).toString("base64");
}

test.beforeAll(async () => {
  clientId = (await tenantDeTeste(servico())).clientId;
});

test.beforeEach(async () => {
  desde = 0;
  await limpar();
  // Folga para o Redis da espera (chaves com 120s) não misturar cenários.
  await espera(3000);
});

test.afterEach(async () => {
  // Um cenário que falhou cedo pode ter um turno ainda rodando no n8n: espera
  // ele terminar antes de o próximo limpar a conversa, senão a resposta
  // atrasada cai dentro do cenário seguinte.
  if (test.info().status !== test.info().expectedStatus) await espera(45_000);
});

test.afterAll(async () => {
  await limpar();
});

test("lote misto: texto, áudio real do WhatsApp, texto e imagem viram quatro linhas e UMA resposta", async ({ page }) => {
  const img = await imagemBase64(page);
  await texto("Boa noite, tudo bem?");
  await espera(2000);
  await audio();
  await espera(2000);
  await texto("e essa imagem aqui");
  await espera(2000);
  await enviar({ imageMessage: { mimetype: "image/png", caption: "" }, base64: img }, "imageMessage");

  const l = await respostaUnica();
  const r = recebidas(l);
  expect(r).toHaveLength(4);
  // Ordem de chegada, com cada mídia na própria linha.
  expect(r[0].user_message).toBe("Boa noite, tudo bem?");
  expect(r[1].media_type).toBe("audio");
  expect(r[1].media_url).toMatch(/\.ogg$/);
  expect(r[1].user_message).not.toBe(SEM_TRANSCRICAO);
  expect(r[1].user_message?.toLowerCase()).toContain("contato");
  expect(r[2].user_message).toBe("e essa imagem aqui");
  expect(r[3].media_type).toBe("image");
  expect(r[3].user_message).toMatch(/^\[Imagem enviada: /);
  // A resposta vem depois de todas as mensagens.
  const resp = respostas(l)[0];
  expect(Date.parse(resp.created_at)).toBeGreaterThan(Date.parse(r[3].created_at));

  // E a tela de Conversas mostra o áudio tocável e a imagem.
  await page.goto(`/inbox/${encodeURIComponent(JID)}`);
  const player = page.locator("main audio").first();
  await expect(player).toBeAttached({ timeout: 30_000 });
  const src = await player.getAttribute("src");
  expect(src, "o áudio tem endereço").toBeTruthy();
  const arquivo = await page.request.get(src!);
  expect(arquivo.status(), "o arquivo de áudio abre").toBe(200);
  await expect(page.locator("main img[src*='whatsapp-media'], main img[src*='token']").first()).toBeAttached();
});

test("áudio chegando no fim da espera não abre um segundo turno", async () => {
  await texto("Oi");
  await espera(11_000);
  await audio();
  await espera(2000);
  await audio();
  await espera(4000);
  await texto("conseguiu ver?");
  const l = await respostaUnica();
  expect(recebidas(l)).toHaveLength(4);
});

test("reação no meio do lote não segura a resposta até o teto", async () => {
  const t0 = Date.now();
  await texto("Oi, tudo bem?");
  await espera(3000);
  await enviar({ reactionMessage: { text: "👍", key: { id: "qualquer" } } }, "reactionMessage");
  await espera(3000);
  await texto("queria saber como funciona");
  const l = await respostaUnica(15_000);
  const resp = respostas(l)[0];
  expect(Date.parse(resp.created_at) - t0, "resposta antes do teto de espera").toBeLessThan(45_000);
  // A reação fica guardada (o núcleo grava "[Reação]") e não gera resposta.
  expect(recebidas(l)).toHaveLength(2);
});

test("documento é guardado com o nome e a IA responde", async () => {
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n").toString("base64");
  await enviar(
    { documentMessage: { mimetype: "application/pdf", fileName: "proposta.pdf" }, base64: pdf },
    "documentMessage"
  );
  const l = await respostaUnica(10_000);
  const doc = recebidas(l)[0];
  expect(doc.media_type).toBe("document");
  expect(doc.media_url).toMatch(/\.pdf$/);
  expect(doc.user_message).toContain("Documento enviado: proposta.pdf");
});

test("pedir uma pessoa abre pedido de ajuda", async () => {
  await texto("Quero falar com uma pessoa do time, por favor");
  await respostaUnica(8000);
  const { data } = await servico()
    .from("handoffs")
    .select("id, closed_at")
    .eq("client_id", clientId)
    .like("phone", `${FONE_TESTE}%`);
  expect(data ?? []).toHaveLength(1);
  expect(data![0].closed_at).toBeNull();
});

test("conversa marcada é agendar e NÃO abre pedido de ajuda", async () => {
  const svc = servico();
  const { data: antes } = await svc.from("clients").select("notify_group_jid").eq("id", clientId).single();
  await svc.from("clients").update({ notify_group_jid: "5500000000099@s.whatsapp.net" }).eq("id", clientId);
  try {
    // Uma conversa já encaminhada, gravada direto no banco.
    const base = Date.now() - 10 * 60_000;
    await svc.from("dados_cliente").insert({ client_id: clientId, telefone: JID, nomewpp: NOME_TESTE, atendimento_ia: "ativa" });
    await svc.from("chat_messages").insert([
      { client_id: clientId, phone: JID, nomewpp: NOME_TESTE, user_message: "Tenho uma loja e perco cliente porque demoro a responder no WhatsApp", created_at: new Date(base).toISOString() },
      { client_id: clientId, phone: JID, bot_message: "Faz sentido, e esse é um dos cenários que a gente mais resolve. | Posso te mostrar numa conversa rápida como ficaria pra sua loja. Quer marcar?", message_type: "text", created_at: new Date(base + 30_000).toISOString() },
      { client_id: clientId, phone: JID, nomewpp: NOME_TESTE, user_message: "Quero sim", created_at: new Date(base + 60_000).toISOString() },
      { client_id: clientId, phone: JID, bot_message: "Ótimo. Me diz um dia e um período que fiquem melhores pra você.", message_type: "text", created_at: new Date(base + 90_000).toISOString() },
    ]);
    await texto(`Pode ser ${diaUtilAFrente()} às 15h`);
    await respostaUnica(8000);
    const { data: q } = await svc
      .from("conversation_qualifications")
      .select("action")
      .eq("client_id", clientId)
      .like("phone", `${FONE_TESTE}%`)
      .order("created_at", { ascending: false })
      .limit(1);
    expect(q?.[0]?.action).toBe("agendar");
    const { data: h } = await svc.from("handoffs").select("id").eq("client_id", clientId).like("phone", `${FONE_TESTE}%`);
    expect(h ?? [], "agendar não abre pedido").toHaveLength(0);
  } finally {
    // ⚠️ O supabase-js DEVOLVE o erro em vez de lançar: sem conferir, uma falha
    // aqui deixaria o tenant de teste com o destino de avisos trocado em silêncio.
    const { error } = await svc
      .from("clients")
      .update({ notify_group_jid: antes?.notify_group_jid ?? null })
      .eq("id", clientId);
    if (error) throw new Error(`NÃO devolveu o destino de avisos: ${error.message}`);
  }
});

test("com a IA pausada, a mensagem é guardada e ninguém responde", async () => {
  const svc = servico();
  await svc.from("dados_cliente").insert({ client_id: clientId, telefone: JID, nomewpp: NOME_TESTE, atendimento_ia: "pause" });
  await texto("Alguém aí?");
  await expect
    .poll(async () => recebidas(await linhas()).length, { timeout: 60_000, intervals: [3000] })
    .toBe(1);
  await espera(30_000);
  expect(respostas(await linhas())).toHaveLength(0);
});

test("a mesma mensagem entregue duas vezes vira uma linha só", async () => {
  const id = `E2EN8NDUP${Date.now()}`;
  await enviar({ conversation: "Mensagem repetida" }, "conversation", id);
  await enviar({ conversation: "Mensagem repetida" }, "conversation", id);
  await respostaUnica(8000);
  expect(recebidas(await linhas())).toHaveLength(1);
});

// ── CONVERSA DE CAMPANHA DE PONTA A PONTA (24/11/2026) ───────────────────────────
// A trava de robô nunca tinha rodado em produção: a leitura da origem falhava em
// todo turno e nenhum teste usava um lead de campanha (o DDD 00 não era lead).
// Aqui o telefone de teste vira, só durante o cenário, um lead de uma campanha
// APAGADA (`apagada_em`, fora das telas) do tenant de teste, com o envio gravado; no
// fim tudo é removido. O aviso "Lead da campanha respondeu" nunca sai para DDD 00
// (`telefoneImpossivel`). docs/adr/2026-11-24-campaign-origin-embed-and-first-reply-window.md
test.describe("conversa de campanha", () => {
  const TEXTO_DA_CAMPANHA =
    "Boa tarde, Cliente de teste! Tudo bem? Sou o Tony, da OBS. Hoje, quando chega mensagem no WhatsApp com vocês ocupados, quem responde?\n\nSe não fizer sentido pra vocês, é só me avisar que eu não mando mais.";
  // A saudação real de um robô de pizzaria (campanha de Lajinha, 16/11/2026), com o link trocado.
  const ROBO =
    "Boa noite 😄 Bem vindo(a) ao atendimento da *Pizzaria Teste!* Você pode visualizar nosso CARDÁPIO 🍕 e pedir através desse link: \n\n*Peça aqui 👉*• pizzariateste.saipos.com\n\nTenha garantia de prioridade pedindo por esse link e receba sua pizza em casa em até 30 minutos ☺️✨";
  let ids: { busca: string; lead: string; campanha: string } | null = null;

  async function semearCampanha(enviadoHaMs: number) {
    const svc = servico();
    const { data: busca, error: e1 } = await svc
      .from("prospeccao_buscas")
      .insert({ id: crypto.randomUUID(), termo: "e2e trava de robô", cidade: "", fonte: "planilha", status: "pronta", apagada_em: new Date().toISOString() })
      .select("id")
      .single();
    expect(e1, "semeou a lista").toBeNull();
    const { data: lead, error: e2 } = await svc
      .from("prospeccao_leads")
      .insert({ id: crypto.randomUUID(), busca_id: busca!.id, nome: NOME_TESTE, telefone: FONE_TESTE })
      .select("id")
      .single();
    expect(e2, "semeou o lead").toBeNull();
    const campanha = crypto.randomUUID();
    const { error: e3 } = await svc.from("prospeccao_campanhas").insert({
      id: campanha,
      client_id: clientId,
      nome: "e2e trava de robô (apagada no fim)",
      status: "concluida",
      apagada_em: new Date().toISOString(),
    });
    expect(e3, "semeou a campanha").toBeNull();
    const enviadoEm = new Date(Date.now() - enviadoHaMs).toISOString();
    const { error: e4 } = await svc.from("prospeccao_campanha_leads").insert({
      campanha_id: campanha,
      lead_id: lead!.id,
      ordem: 0,
      status: "enviado",
      variante: 0,
      tentado_em: enviadoEm,
      enviado_em: enviadoEm,
      texto: TEXTO_DA_CAMPANHA,
    });
    expect(e4, "semeou o envio").toBeNull();
    ids = { busca: busca!.id, lead: lead!.id, campanha };
  }

  async function apagarCampanha() {
    if (!ids) return;
    const svc = servico();
    await svc.from("prospeccao_campanha_leads").delete().eq("campanha_id", ids.campanha);
    await svc.from("prospeccao_campanhas").delete().eq("id", ids.campanha);
    await svc.from("prospeccao_busca_leads").delete().eq("lead_id", ids.lead);
    await svc.from("prospeccao_leads").delete().eq("id", ids.lead);
    await svc.from("prospeccao_buscas").delete().eq("id", ids.busca);
    ids = null;
  }

  test.afterEach(async () => {
    await apagarCampanha();
  });

  async function turnos() {
    const { data } = await servico()
      .from("agent_turns")
      .select("silenced, messages_sent, origem_erro, robo")
      .eq("client_id", clientId)
      .like("phone", `${FONE_TESTE}%`)
      .eq("dry_run", false)
      .order("created_at", { ascending: true });
    return data ?? [];
  }

  // Robô em campanha (dono, 01/12/2026): pede uma pessoa UMA vez, nunca "não entendi"; o robô
  // de novo fica sem resposta (docs/adr/2026-12-01-bot-in-campaign-ask-for-a-person-once.md).
  test("o robô que responde na hora recebe UM pedido de uma pessoa; de novo, silêncio", async () => {
    await semearCampanha(3_000);
    await texto(ROBO);
    const l = await respostaUnica(10_000);
    const pedido = respostas(l)[0].bot_message ?? "";
    console.log(`[robô] ${ROBO}
[tony] ${pedido}`);
    expect(pedido).not.toMatch(/não consegui entender|pode repetir/i);
    let t = await turnos();
    expect(t.map((x) => x.robo)).toEqual(["pediu_pessoa"]);
    expect(t[0].origem_erro ?? null).toBeNull();
    // O robô responde de novo: silêncio, sem modelo.
    await texto(ROBO);
    await expect.poll(async () => (await turnos()).length, { timeout: 90_000, intervals: [3000] }).toBeGreaterThanOrEqual(2);
    await espera(10_000);
    t = await turnos();
    expect(t.map((x) => x.robo)).toEqual(["pediu_pessoa", "silencio"]);
    expect(respostas(await linhas()), "só o pedido saiu").toHaveLength(1);
  });

  test("a pessoa que responde depois é atendida com a campanha em mente, sem \"não consegui entender\"", async () => {
    await semearCampanha(30 * 60_000);
    await texto("Faz sim, mas no sábado fica corrido. O que vocês fazem?");
    const l = await respostaUnica();
    const resposta = respostas(l)[0].bot_message ?? "";
    console.log(`[lead] Faz sim, mas no sábado fica corrido. O que vocês fazem?\n[tony] ${resposta}`);
    expect(resposta).not.toMatch(/não consegui entender|pode repetir/i);
    const t = await turnos();
    expect(t.map((x) => x.silenced)).toEqual([null]);
    expect(t[0].origem_erro ?? null).toBeNull();
  });
});
