import type { AgentOutput } from "@/lib/agent";
import type { GuardrailDiag } from "@/lib/agent-diagnostics";
import { SAIDA_DA_AGENDA_VAZIA } from "@/lib/agenda";
import { mensagemDoErro } from "@/lib/falhas-do-turno";

// Guardrail: uma checagem independente da resposta PRONTA do agente, antes de
// sair. É o reforço do eixo "IA que não inventa": a seção FONTES E HONESTIDADE
// da persona pede para o modelo não chutar, mas a mesma chamada que escreve se
// auto-aprova (ponto cego). Aqui, um segundo passo (fora do modelo) confere.
//
// v1 = só regras + checagem contra as fontes autorizadas (persona + trechos do
// RAG). Pega o subconjunto detectável por regra de "resposta fora da base":
// valores/preços, links e telefones que NÃO aparecem em nenhuma fonte, mais um
// conjunto de alta precisão de promessas/garantias. A checagem semântica geral
// (a resposta responde MESMO à pergunta a partir da base?) fica para um segundo
// modelo, adiado por custo/latência.
//
// Módulo puro (sem server-only): testável e reaproveitável. NUNCA lança: em
// qualquer erro interno, deixa a resposta passar (não pode quebrar o turno).

// Mensagem neutra e honesta quando a resposta é retida (mesmo tom da persona).
const SAFE_MESSAGE =
  "Deixa eu confirmar isso com o time pra te passar a informação certa. Já te retorno.";

// Promessas fortes demais para um atendimento: garantias de resultado. Lista
// curada de alta precisão (evita pegar "com certeza posso te ajudar", comum e
// inofensivo). Comparação sem acento e em minúsculas.
const OVER_PROMISES = [
  "garanto que",
  "eu garanto",
  "garantimos que",
  "garantido que",
  "100% garantido",
  "cem por cento garantido",
  "resultado garantido",
  "prometo que",
  "prometemos que",
  "sem nenhum risco",
  "certeza absoluta",
  "com toda certeza vai",
];

// Aplica o guardrail. Se reprovar, degrada com segurança: troca as mensagens por
// uma neutra e força action=pausar (abre handoff para um humano assumir ou
// orientar a IA no próximo turno). Guarda o rascunho retido só para diagnóstico.
// ctx.instruction (handoff coach): quando um humano do time orientou este turno,
// o que ele autorizou também vale como fonte (ele pode legitimamente mandar a IA
// dizer um preço/telefone). Um dado inventado que NÃO esteja na orientação nem na
// base continua bloqueado.
export function applyGuardrail(
  output: AgentOutput,
  ctx: { persona: string; knowledge: string[]; instruction?: string | null }
): { output: AgentOutput; guardrail: GuardrailDiag; erro?: string } {
  let reason: string | null = null;
  let erro: string | undefined;
  try {
    reason = checkOutput(output, ctx);
  } catch (e) {
    // A checagem quebrou: a resposta NÃO sai sem checar (dono, 01/12/2026). Degrada como
    // um bloqueio (frase neutra e pedido de ajuda) e o turno grava a falha (`guardrail`).
    erro = mensagemDoErro(e);
    reason = "a checagem da resposta falhou";
  }

  if (!reason) {
    return { output, guardrail: { blocked: false, reason: null, draft: null } };
  }

  const draft = output.messages.join(" | ");
  const degraded: AgentOutput = {
    messages: [SAFE_MESSAGE],
    action: "pausar",
    summary: `Resposta retida pelo guardrail: ${reason}.`,
    preferencia_horario: "",
    pedido_novo: output.pedido_novo,
    // `motivoDoPedido` (lib/motivos.ts) troca por "seguranca" ao gravar.
    motivo: "seguranca",
    // Resposta barrada nunca atualiza pedido aberto (`atualizacaoDoPedido`).
    pedido_aberto: 0,
    informacao_nova: false,
    // Resposta barrada nunca marca nada na agenda.
    agenda: SAIDA_DA_AGENDA_VAZIA,
    // Nem manda mídia (`escolherMidia`, lib/midias.ts).
    midia: "",
  };
  return { output: degraded, guardrail: { blocked: true, reason, draft }, ...(erro ? { erro } : {}) };
}

// Retorna o motivo (pt-BR) da primeira regra violada, ou null se passou.
function checkOutput(
  output: AgentOutput,
  ctx: { persona: string; knowledge: string[]; instruction?: string | null }
): string | null {
  const text = output.messages.join("\n");
  const sources = `${ctx.persona}\n${ctx.knowledge.join("\n")}\n${ctx.instruction ?? ""}`;

  const price = firstUngroundedPrice(text, sources);
  if (price) return `mencionou um valor (${price}) que não está na base`;

  const concession = firstUngroundedConcession(text, sources);
  if (concession) return `ofereceu uma condição (${concession}) que não está na base`;

  const link = firstUngroundedLink(text, sources);
  if (link) return `mencionou um link (${link}) que não está na base`;

  const phone = firstUngroundedPhone(text, sources);
  if (phone) return `mencionou um telefone (${phone}) que não está na base`;

  const promise = firstOverPromise(text);
  if (promise) return `fez uma promessa forte demais ("${promise}")`;

  return null;
}

// ---- Regra 1: valores/preços sem lastro ----
// Um valor citado na resposta só é autorizado se o MESMO número aparecer nas
// fontes. Comparação por token de dígitos (sem centavos, sem separador de
// milhar), então "R$ 200" bate com "200,00" mas não com "1200".
function firstUngroundedPrice(text: string, sources: string): string | null {
  const srcNums = numberSet(sources);
  const re = /r\$\s?\d[\d.]*(?:,\d{1,2})?|\d[\d.]*(?:,\d{1,2})?\s*(?:reais|real)\b/gi;
  for (const m of text.match(re) ?? []) {
    const norm = normalizeNum(m);
    if (norm && !srcNums.has(norm)) return m.trim();
  }
  return null;
}

// Conjunto dos números presentes nas fontes, normalizados (parte inteira).
function numberSet(sources: string): Set<string> {
  const set = new Set<string>();
  for (const m of sources.match(/\d[\d.]*(?:,\d{1,2})?/g) ?? []) {
    const n = normalizeNum(m);
    if (n) set.add(n);
  }
  return set;
}

// "R$ 1.200,00" -> "1200"; "50 reais" -> "50"; "R$50" -> "50".
function normalizeNum(s: string): string {
  return s.split(",")[0].replace(/\D/g, "");
}

// ---- Regra 1b: porcentagem e condição comercial sem lastro ----
// A regra 1 só vê dinheiro escrito como "R$" ou "reais"; "50% de desconto",
// "grátis" e "frete grátis" passavam (auditoria de segurança de 04/12/2026, item
// 11). Uma porcentagem só passa se o MESMO número com "%" estiver nas fontes; uma
// palavra de concessão só passa se a mesma família aparecer nas fontes FORA de
// uma negação na mesma frase ("nunca dar desconto por conta própria", do preset,
// não autoriza desconto nenhum). A resposta que NEGA ("não temos desconto") sem
// lastro também é retida: é condição comercial que a base não diz, e a saída
// segura (confirmar com o time) dá no mesmo para o cliente.
const PERCENT_RE = /\d+(?:[.,]\d+)?\s?(?:%|por\s?cento\b)/gi;

// Famílias de concessão, sem acento e em minúsculas. A ordem importa: "frete
// grátis" é conferido antes de "grátis", e só "frete grátis" nas fontes o autoriza.
const CONCESSIONS: { key: string; re: RegExp }[] = [
  // "frete grátis", "o frete é grátis", "entrega gratuita": até 20 caracteres na mesma frase.
  { key: "frete", re: /\b(?:frete|entrega)\b[^.!?\n]{0,20}?\b(?:gratis|gratuit[oa])\b/g },
  { key: "desconto", re: /\bdescontos?\b/g },
  {
    key: "gratis",
    re: /\bgratis\b|\bgratuit(?:o|a|os|as|amente)\b|\bde graca\b|\bsem (?:nenhum )?custos?\b/g,
  },
  { key: "taxa", re: /\bsem (?:nenhuma )?taxas?\b|\bisent[oa]s? de taxas?\b/g },
];

// Negação no começo da mesma frase da fonte, antes do termo.
const NEGATION_RE = /\b(?:nao|nunca|jamais|nem|sem)\b/;

function firstUngroundedConcession(text: string, sources: string): string | null {
  const srcPercents = new Set<string>();
  for (const m of sources.match(PERCENT_RE) ?? []) srcPercents.add(percentKey(m));
  for (const m of text.match(PERCENT_RE) ?? []) {
    if (!srcPercents.has(percentKey(m))) return m.trim();
  }

  let t = stripAccents(text.toLowerCase());
  const src = stripAccents(sources.toLowerCase());
  for (const { key, re } of CONCESSIONS) {
    const hit = new RegExp(re.source).exec(t);
    if (!hit) continue;
    // Sem acento e em minúsculas o tamanho não muda: o trecho original sai no motivo.
    if (!affirmedIn(src, re)) return text.slice(hit.index, hit.index + hit[0].length);
    // "frete grátis" com lastro: apaga a frase (mesmo tamanho) para "grátis" não barrá-la de novo.
    if (key === "frete") t = t.replace(re, (m) => " ".repeat(m.length));
  }
  return null;
}

// "10%", "10 %", "10 por cento", "10,0%" -> "10"; "12,5%" -> "12.5".
function percentKey(s: string): string {
  const n = s.match(/\d+(?:[.,]\d+)?/)?.[0] ?? "";
  return n.replace(",", ".").replace(/\.0+$/, "");
}

// A família aparece nas fontes pelo menos uma vez sem negação antes dela na mesma frase.
function affirmedIn(src: string, re: RegExp): boolean {
  for (const m of src.matchAll(new RegExp(re.source, "g"))) {
    const before = src.slice(0, m.index);
    const sentence = before.slice(Math.max(...[".", "!", "?", "\n", ";"].map((c) => before.lastIndexOf(c))) + 1);
    if (!NEGATION_RE.test(sentence)) return true;
  }
  return false;
}

// ---- Regra 2: links fabricados ----
// Pega URLs (http/www) ou domínios com TLD comum. Autorizado só se o host
// aparecer nas fontes (comparação em minúsculas).
function firstUngroundedLink(text: string, sources: string): string | null {
  const src = sources.toLowerCase();
  const re =
    /(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9][a-z0-9-]*\.(?:com|com\.br|net|org|io|app|br)\b(?:\/[^\s]*)?/gi;
  for (const m of text.match(re) ?? []) {
    const host = m
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .split("/")[0]
      .toLowerCase();
    if (host && !src.includes(host)) return m.trim();
  }
  return null;
}

// ---- Regra 3: telefones fabricados ----
// Telefone BR (10 a 11 dígitos com DDD). Autorizado só se a sequência de
// dígitos aparecer nas fontes (ignorando formatação).
function firstUngroundedPhone(text: string, sources: string): string | null {
  const srcDigits = sources.replace(/\D/g, "");
  const re = /\(?\d{2}\)?[\s.-]?9?\d{4}[\s.-]?\d{4}/g;
  for (const m of text.match(re) ?? []) {
    const digits = m.replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 11 && !srcDigits.includes(digits)) {
      return m.trim();
    }
  }
  return null;
}

// ---- Regra 4: promessas fortes demais ----
function firstOverPromise(text: string): string | null {
  const t = stripAccents(text.toLowerCase());
  for (const p of OVER_PROMISES) {
    if (t.includes(stripAccents(p))) return p;
  }
  return null;
}

function stripAccents(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}
