import "server-only";
import { envDoServidor } from "@/lib/env";
import { classificarEnvio, lerMensagens, type MensagemDaInstancia, type ResultadoDaParte } from "@/lib/evolution-respostas";
import { descricaoDaRecusa, descricaoDoErroDeRede, type ResultadoDoEnvio } from "@/lib/aviso-tentativas";

// Wrapper mínimo da Evolution API (server-only). Usa a apikey GLOBAL, que
// autoriza operações em qualquer instância.
const BASE = envDoServidor("EVOLUTION_API_URL");
const KEY = envDoServidor("EVOLUTION_API_KEY");

function ensureEnv() {
  if (!BASE || !KEY) {
    throw new Error(
      "Defina EVOLUTION_API_URL e EVOLUTION_API_KEY no ambiente do servidor"
    );
  }
}

function headers() {
  return { "Content-Type": "application/json", apikey: KEY as string };
}

const EVENTS = ["MESSAGES_UPSERT", "CONNECTION_UPDATE", "QRCODE_UPDATED"];

// O webhook de TODA instância, na criação e ao reapontar (uma fonte só).
// ⚠️ `base64: true` (27/10/2026): o n8n lê a mídia de `data.message.base64`
// (nó `Dados`). Com `false`, desde 04/08, nenhum áudio, imagem ou documento de
// instância criada pelo CRM chegou à IA nem ao bucket: 19 de 19 áudios da
// primeira cliente viraram "não foi possível transcrever". `npm run checar`
// falha se `base64: false` voltar a este arquivo.
function webhookDaInstancia(webhookUrl: string) {
  return { url: webhookUrl, byEvents: false, base64: true, events: EVENTS };
}

// Extrai o base64 do QR de formatos diferentes de resposta da Evolution.
export function extractQrBase64(payload: unknown): string | null {
  const p = payload as
    | { qrcode?: { base64?: string; code?: string }; base64?: string; code?: string }
    | null;
  const raw = p?.qrcode?.base64 ?? p?.base64 ?? null;
  if (!raw) return null;
  return raw.startsWith("data:") ? raw : `data:image/png;base64,${raw}`;
}

/**
 * Código de pareamento (8 caracteres) da resposta da Evolution, quando a conexão
 * foi pedida com `number`. É a alternativa ao QR para quem está no próprio
 * celular: a pessoa digita o código no WhatsApp, em Aparelhos conectados >
 * Conectar com número de telefone.
 */
export function extractPairingCode(payload: unknown): string | null {
  const p = payload as
    | { pairingCode?: string | null; qrcode?: { pairingCode?: string | null } }
    | null;
  const code = p?.pairingCode ?? p?.qrcode?.pairingCode ?? null;
  return typeof code === "string" && code.trim() ? code.trim() : null;
}

export async function createInstance(
  instanceName: string,
  webhookUrl: string,
  /** Só dígitos, com DDI. Presente, a Evolution já devolve o código de pareamento. */
  number?: string
) {
  ensureEnv();
  return fetch(`${BASE}/instance/create`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      instanceName,
      integration: "WHATSAPP-BAILEYS",
      qrcode: true,
      ...(number ? { number } : {}),
      // ⚠️ NÃO pede histórico (23/09/2026, decisão do dono: o CRM não importa
      // o passado de forma nenhuma). Vale para instância criada daqui em
      // diante; as que já existem foram criadas com `true`.
      syncFullHistory: false,
      webhook: webhookDaInstancia(webhookUrl),
    }),
  });
}

// `findChats` e `findMessages` SAÍRAM junto com a importação de histórico
// (23/09/2026): eram usados só por ela, e deixar o caminho pronto é convite a
// religar sem querer.

export async function connectInstance(instanceName: string, number?: string) {
  ensureEnv();
  const qs = number ? `?number=${encodeURIComponent(number)}` : "";
  return fetch(`${BASE}/instance/connect/${encodeURIComponent(instanceName)}${qs}`, {
    method: "GET",
    headers: headers(),
  });
}

/**
 * Derruba a sessão da instância (a instância e o webhook continuam existindo,
 * só o aparelho sai). A Evolution só gera código de pareamento a partir do
 * estado fechado, e uma instância parada em "connecting" (QR pedido e não lido)
 * precisa voltar a fechado antes.
 * ⚠️ Numa instância ABERTA isto desconecta o WhatsApp de quem atende: só a rota
 * `disconnect-whatsapp` (ação explícita do dono) faz isso de propósito.
 */
export async function logoutInstance(instanceName: string) {
  ensureEnv();
  return fetch(`${BASE}/instance/logout/${encodeURIComponent(instanceName)}`, {
    method: "DELETE",
    headers: headers(),
  });
}

/**
 * APAGA a instância na Evolution (`DELETE /instance/delete/{instance}`, Evolution
 * v2: conferido na referência da API v2 e no código do projeto pelo context7 em
 * 15/10/2026; a Evolution implantada é a 2.3.x, ver o comentário dos avisos
 * abaixo). Responde 200 `{ status: "SUCCESS" }`; 404 = a instância não existe.
 * Pela doc, a própria Evolution derruba a sessão antes de apagar quando ela está
 * aberta ou conectando. Irreversível: só o "Apagar de vez" da central
 * (`apagarCliente`, lib/admin.ts) chama, depois do `logoutInstance`.
 */
export async function deleteInstance(instanceName: string) {
  ensureEnv();
  return fetch(`${BASE}/instance/delete/${encodeURIComponent(instanceName)}`, {
    method: "DELETE",
    headers: headers(),
  });
}

/**
 * Reaponta o webhook da instância para o n8n (`POST /webhook/set/{instance}`,
 * Evolution v2, corpo `{ webhook: {...} }`). Usado ao RECONECTAR uma instância
 * que já existia (troca de número): o `createInstance` só grava o webhook na
 * criação, e uma instância antiga pode ter ficado com a URL de outra época.
 * Devolve `true` só com 2xx; quem chama trata `false` como "segue" (o webhook
 * da instância continua o que era).
 */
export async function setWebhook(
  instanceName: string,
  webhookUrl: string
): Promise<boolean> {
  try {
    ensureEnv();
    const res = await fetch(
      `${BASE}/webhook/set/${encodeURIComponent(instanceName)}`,
      {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          webhook: { enabled: true, ...webhookDaInstancia(webhookUrl) },
        }),
        signal: AbortSignal.timeout(10_000),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function connectionState(instanceName: string) {
  ensureEnv();
  return fetch(
    `${BASE}/instance/connectionState/${encodeURIComponent(instanceName)}`,
    { method: "GET", headers: headers() }
  );
}

/**
 * O estado CRU da instância (`open`, `close`, `connecting`) já lido do corpo da
 * resposta, ou `null` quando a Evolution não respondeu com sucesso. Quem
 * normaliza é `normalizarEstado` (lib/whatsapp-estado.ts). Lança em falha de
 * rede, como `connectionState`.
 */
export async function estadoDaInstancia(instanceName: string): Promise<string | null> {
  const res = await connectionState(instanceName);
  if (!res.ok) return null;
  const corpo = (await res.json()) as { instance?: { state?: string }; state?: string };
  return corpo.instance?.state ?? corpo.state ?? null;
}

// AVISOS NO WHATSAPP (29/09/2026, docs/plano-avisos.md).
// Os três formatos abaixo foram conferidos na doc (context7) E numa leitura real
// da instância da OBM em 29/09/2026 (Evolution 2.3.x). ⚠️ A doc publicada da v2
// ainda mostra `fetchInstances` como `[{ instance: { owner } }]`; a resposta de
// verdade é a linha do banco dela, com `ownerJid` no topo. Não trocar para o
// formato da doc sem medir de novo.

/**
 * Manda um texto. `destino` é o JID inteiro (`...@g.us` ou
 * `...@s.whatsapp.net`), igual ao que o nó "Notifica grupo" do n8n passa.
 * Devolve `true` só com 2xx (a Evolution responde 201).
 */
/**
 * Manda texto. ⚠️ `linkPreview: false` (30/09/2026): com a prévia ligada, o
 * aviso com o link "Abrir no CRM" chegava com o cartão grande do site em cima,
 * maior que a própria mensagem.
 */
export async function sendText(
  instanceName: string,
  destino: string,
  text: string,
  /** "Digitando..." antes de mandar, em ms (`delay` da Evolution v2). Só a sequência da campanha usa. */
  delayMs?: number
): Promise<boolean> {
  return (await postarTexto(instanceName, destino, text, delayMs)).ok;
}

async function postarTexto(instanceName: string, destino: string, text: string, delayMs?: number): Promise<Response> {
  ensureEnv();
  return fetch(`${BASE}/message/sendText/${encodeURIComponent(instanceName)}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ number: destino, text, linkPreview: false, ...(delayMs ? { delay: delayMs } : {}) }),
    signal: AbortSignal.timeout(15_000 + (delayMs ?? 0)),
  });
}

/**
 * O mesmo envio de `sendText`, mas diz POR QUE não saiu (06/12/2026): o status HTTP e a mensagem
 * da Evolution, ou o tempo esgotado. NUNCA lança. Usado pelo aviso ao time, que guarda o motivo
 * em `agent_turns.falhas` (o telefone e o JID saem do texto guardado, `semDadosDoContato`).
 */
export async function enviarTexto(instanceName: string, destino: string, text: string): Promise<ResultadoDoEnvio> {
  try {
    const res = await postarTexto(instanceName, destino, text);
    if (res.ok) return { ok: true };
    return { ok: false, erro: descricaoDaRecusa(res.status, await res.text().catch(() => "")) };
  } catch (e) {
    return { ok: false, erro: descricaoDoErroDeRede(e) };
  }
}

/** Um arquivo para mandar: o conteúdo em base64 (sem o prefixo `data:`), o tipo e o nome que aparece. */
export interface ArquivoParaEnviar {
  tipo: "imagem" | "video" | "documento" | "audio";
  base64: string;
  mime: string;
  nome: string;
  legenda?: string;
}

const MEDIATYPE: Record<Exclude<ArquivoParaEnviar["tipo"], "audio">, string> = {
  imagem: "image",
  video: "video",
  documento: "document",
};

/**
 * Manda um arquivo (27/11/2026, a sequência da campanha). Imagem, vídeo e documento por
 * `POST /message/sendMedia/{instance}` (`mediatype`, `mimetype`, `caption`, `media`,
 * `fileName`); áudio como mensagem de voz por `POST /message/sendWhatsAppAudio/{instance}`
 * (`audio`). Os dois aceitam base64 e `delay` (docs da Evolution v2, conferidas em
 * 27/11/2026 e 30/11/2026). Nada de link: o lead recebe o ARQUIVO.
 */
export async function enviarArquivo(
  instanceName: string,
  destino: string,
  a: ArquivoParaEnviar,
  delayMs?: number
): Promise<boolean> {
  ensureEnv();
  const atraso = delayMs ? { delay: delayMs } : {};
  const [rota, corpo] =
    a.tipo === "audio"
      ? ["sendWhatsAppAudio", { number: destino, audio: a.base64, ...atraso }]
      : [
          "sendMedia",
          { number: destino, mediatype: MEDIATYPE[a.tipo], mimetype: a.mime, caption: a.legenda ?? "", media: a.base64, fileName: a.nome, ...atraso },
        ];
  const res = await fetch(`${BASE}/message/${rota}/${encodeURIComponent(instanceName)}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(corpo),
    // Um arquivo de até 16 MB sobe devagar: mais folga que o texto.
    signal: AbortSignal.timeout(60_000 + (delayMs ?? 0)),
  });
  return res.ok;
}

export interface GrupoWhatsApp {
  jid: string;
  nome: string;
}

/**
 * Grupos em que o número conectado participa (`getParticipants=false`: só o
 * nome interessa, e com participantes a resposta cresce com o tamanho do grupo).
 * ⚠️ A comunidade em si (`isCommunity`) sai da lista: ela é o contêiner dos
 * grupos e não recebe mensagem; os grupos dela aparecem cada um na própria linha.
 * `null` = a Evolution não respondeu ou respondeu algo que não dá para ler.
 */
export async function fetchGroups(
  instanceName: string
): Promise<GrupoWhatsApp[] | null> {
  ensureEnv();
  const res = await fetch(
    `${BASE}/group/fetchAllGroups/${encodeURIComponent(instanceName)}?getParticipants=false`,
    { method: "GET", headers: headers(), signal: AbortSignal.timeout(20_000) }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as unknown;
  if (!Array.isArray(data)) return null;
  return data
    .filter(
      (g): g is { id: string; subject?: unknown; isCommunity?: unknown } =>
        !!g &&
        typeof g === "object" &&
        typeof (g as { id?: unknown }).id === "string" &&
        (g as { id: string }).id.endsWith("@g.us") &&
        (g as { isCommunity?: unknown }).isCommunity !== true
    )
    .map((g) => ({
      jid: g.id,
      nome:
        typeof g.subject === "string" && g.subject.trim()
          ? g.subject.trim()
          : "Grupo sem nome",
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/**
 * Dígitos do número conectado na instância (`ownerJid`), ou `null` quando não
 * dá para saber (instância nunca conectada, Evolution fora do ar, formato
 * diferente). Quem usa trata `null` como "não sei" e NÃO bloqueia: dado
 * faltando não derruba quem está configurando, a mesma regra do `publish`.
 */
export async function ownerNumber(instanceName: string, prazoMs = 10_000): Promise<string | null> {
  try {
    ensureEnv();
    const res = await fetch(
      `${BASE}/instance/fetchInstances?instanceName=${encodeURIComponent(instanceName)}`,
      { method: "GET", headers: headers(), signal: AbortSignal.timeout(prazoMs) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    const linha = Array.isArray(data) ? data[0] : null;
    const jid = (linha as { ownerJid?: unknown } | null)?.ownerJid;
    if (typeof jid !== "string" || !jid.includes("@")) return null;
    const d = jid.split("@")[0].split(":")[0].replace(/\D/g, "");
    return d || null;
  } catch {
    return null;
  }
}

/**
 * O endereço REAL desse número no WhatsApp (`/chat/whatsappNumbers`). Existe
 * para o "Novo cliente" (01/10/2026): número antigo de celular chega pelo
 * WhatsApp SEM o nono dígito, e gravar a grafia digitada faria a resposta da
 * pessoa nascer como OUTRO contato (o n8n acha o lead pelo `remoteJid` exato).
 * `{ existe: false }` = o número não tem WhatsApp. `null` = não deu para saber
 * (Evolution fora, formato diferente): quem chama segue com a grafia digitada.
 */
export async function numeroNoWhatsApp(
  instanceName: string,
  digitos: string
): Promise<{ existe: boolean; jid: string | null } | null> {
  try {
    ensureEnv();
    const res = await fetch(
      `${BASE}/chat/whatsappNumbers/${encodeURIComponent(instanceName)}`,
      {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ numbers: [digitos] }),
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    const linha = Array.isArray(data) ? (data[0] as { exists?: unknown; jid?: unknown } | undefined) : undefined;
    if (!linha || typeof linha.exists !== "boolean") return null;
    const jid = typeof linha.jid === "string" && linha.jid.endsWith("@s.whatsapp.net") ? linha.jid : null;
    return { existe: linha.exists, jid };
  } catch {
    return null;
  }
}

/**
 * O link atual da foto de perfil de um contato (`/chat/fetchProfilePictureUrl`).
 * `null` no link = a pessoa não mostra foto (privacidade ou sem foto).
 * `undefined` = não deu para saber (Evolution fora, formato diferente): quem
 * chama não mexe em nada, para não apagar a foto de ninguém por falha nossa.
 */
export async function linkDaFotoDePerfil(
  instanceName: string,
  numero: string
): Promise<string | null | undefined> {
  try {
    ensureEnv();
    const res = await fetch(
      `${BASE}/chat/fetchProfilePictureUrl/${encodeURIComponent(instanceName)}`,
      {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ number: numero }),
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!res.ok) return undefined;
    const data = (await res.json()) as { profilePictureUrl?: unknown } | null;
    if (!data || typeof data !== "object") return undefined;
    const url = data.profilePictureUrl;
    return typeof url === "string" && url.startsWith("https://") ? url : null;
  } catch {
    return undefined;
  }
}

// AGENT CORE (docs/plano-core-agente-v6.md, 4.2 and 10.3). Unlike `enviarTexto`, these keep the
// WhatsApp id and tell "refused" from "unknown". Reading the answers: lib/evolution-respostas.ts.

/** Ceiling of one send, the "digitando" delay apart (F3). */
const TETO_DO_ENVIO_MS = 25_000;

export type ConteudoDaParte =
  | { texto: string }
  | { arquivo: { tipo: "imagem" | "video" | "documento"; url: string; mime: string; nome: string; legenda?: string } };

/** One part of a reply. Never throws. */
export async function enviarParte(
  instanceName: string,
  destino: string,
  conteudo: ConteudoDaParte,
  delayMs: number
): Promise<ResultadoDaParte> {
  ensureEnv();
  const atraso = delayMs ? { delay: delayMs } : {};
  const [rota, corpo] =
    "texto" in conteudo
      ? ["sendText", { number: destino, text: conteudo.texto, linkPreview: false, ...atraso }]
      : [
          "sendMedia",
          {
            number: destino,
            mediatype: MEDIATYPE[conteudo.arquivo.tipo],
            mimetype: conteudo.arquivo.mime,
            caption: conteudo.arquivo.legenda ?? "",
            media: conteudo.arquivo.url,
            fileName: conteudo.arquivo.nome,
            ...atraso,
          },
        ];
  try {
    const res = await fetch(`${BASE}/message/${rota}/${encodeURIComponent(instanceName)}`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(TETO_DO_ENVIO_MS + delayMs),
    });
    return classificarEnvio(res.status, await res.json().catch(() => null));
  } catch (e) {
    const erro = e as Error & { cause?: { code?: string } };
    return classificarEnvio(null, null, erro.cause?.code ?? erro.name);
  }
}

/** Messages the instance keeps, newest first (`POST /chat/findMessages/{instance}`). Throws on failure. */
export async function buscarMensagens(
  instanceName: string,
  filtro: { id?: string; remoteJid?: string; fromMe?: boolean; desdeMs?: number; ateMs?: number; pagina?: number }
): Promise<{ paginas: number; mensagens: MensagemDaInstancia[] }> {
  ensureEnv();
  const key = {
    ...(filtro.id ? { id: filtro.id } : {}),
    ...(filtro.remoteJid ? { remoteJid: filtro.remoteJid } : {}),
    ...(filtro.fromMe === undefined ? {} : { fromMe: filtro.fromMe }),
  };
  const messageTimestamp =
    filtro.desdeMs === undefined
      ? {}
      : { messageTimestamp: { gte: new Date(filtro.desdeMs).toISOString(), lte: new Date(filtro.ateMs ?? Date.now()).toISOString() } };
  const res = await fetch(`${BASE}/chat/findMessages/${encodeURIComponent(instanceName)}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ where: { key, ...messageTimestamp }, page: filtro.pagina ?? 1, offset: 50 }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`findMessages: HTTP ${res.status}`);
  return lerMensagens(await res.json());
}

/** Fallback for a media n8n did not deliver (4.4). null = the instance has no file for it. */
export async function baixarMidiaDaMensagem(
  instanceName: string,
  whatsappId: string
): Promise<{ base64: string; mime: string } | null> {
  ensureEnv();
  const res = await fetch(`${BASE}/chat/getBase64FromMediaMessage/${encodeURIComponent(instanceName)}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ message: { key: { id: whatsappId } } }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) return null;
  const d = (await res.json().catch(() => null)) as { base64?: string; mimetype?: string } | null;
  return d?.base64 ? { base64: d.base64, mime: d.mimetype ?? "application/octet-stream" } : null;
}
