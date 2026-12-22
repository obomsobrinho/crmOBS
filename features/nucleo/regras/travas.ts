// Checks by code over what the model did, one per failure of the regression run of 2026-12-17
// (docs/adr/2026-12-21-core-locks-from-the-first-regression-run.md). The prompt already states each of
// these rules and the model still slips in some runs, so the code holds them. Pure: no clock, no I/O.
import { horaTexto, minutosAgoraSP } from "../../../lib/horarios";
import { diaIsoSP } from "../../../lib/fuso";
import { temPadraoDeAutomacao } from "../../../lib/resposta-automatica";

export const limpo = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const inteiro = (n: string) => n.split(",")[0].replace(/\D/g, "");
const frases = (t: string) => t.match(/[^.!?\n]+[.!?]*\n*/g) ?? [];
const TEM_URL = /https?:\/\/\S|www\.\S/i;

// ---- C03: a price only the customer named is never repeated ------------------------------------------------

const NUMERO = String.raw`(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)`;
/** What follows a number that is not money: a time, a date, a count. */
const NAO_E_DINHEIRO = String.raw`(?![\d.,]*\d)(?!\s*(?:h\b|hs\b|hora|:|\/|%|x\b|dia|mes(?:es)?\b|ano|semana|minuto|pessoa|vez|vezes|parcela|unidade))`;
const PRECO_CITADO = [
  new RegExp(String.raw`r\$\s*${NUMERO}`, "g"),
  new RegExp(String.raw`(?<![\d/:.,])${NUMERO}\s*(?:reais|real|conto|contos|pila)\b`, "g"),
  new RegExp(String.raw`(?<![\d/:.,])${NUMERO}\s*(?:por|ao|no|p\/?)\s*mes\b`, "g"),
  new RegExp(
    String.raw`\b(?:valor|preco|mensalidade|custa|custava|cobra|cobrou|cobrava|fazia|fez|faz|faria|saia|sairia)\s+(?:de\s+|por\s+|a\s+|em\s+)?${NUMERO}${NAO_E_DINHEIRO}`,
    "g",
  ),
];

/** The prices the customer named, by whole number ("R$ 1.200,00" is "1200"). */
export function precosDoCliente(falas: string[]): Set<string> {
  const achados = new Set<string>();
  for (const fala of falas) {
    const t = limpo(fala);
    for (const re of PRECO_CITADO) for (const m of t.matchAll(re)) if (inteiro(m[1]).length > 1) achados.add(inteiro(m[1]));
  }
  return achados;
}

/** The first customer price the text repeats, as written; null when it repeats none. */
export function precoRepetido(texto: string, proibidos: ReadonlySet<string>): string | null {
  for (const m of texto.matchAll(new RegExp(String.raw`(?<![\d/:.,])${NUMERO}(?!\s*(?:h\b|:\d|\/\d))`, "gi"))) {
    if (proibidos.has(inteiro(m[1]))) return m[1];
  }
  return null;
}

/** "esse valor de 120" becomes "esse valor": the only shape where taking the number out keeps the meaning. */
export function semPrecoRepetido(texto: string, proibidos: ReadonlySet<string>): string {
  return texto.replace(
    new RegExp(String.raw`(\b(?:valor|preço|preco|combinado|desconto|acordo)(?:es|s)?)\s+(?:de|dos|por)\s+(?:R\$\s*)?${NUMERO}(?:\s*reais)?(?!\s*(?:h\b|:\d|\/\d|%|por\b|ao m))`, "gi"),
    (tudo, nome: string, numero: string) => (proibidos.has(inteiro(numero)) ? nome : tudo),
  );
}

/** How the team releases a value: "pode fazer 170", "cobra 170", "fecha em 170". */
const VALOR_LIBERADO = new RegExp(String.raw`\b(?:fazer|cobrar?|fechar?|deixar?|fica|sai|dar?)\s+(?:de\s+|por\s+|a\s+|em\s+)?${NUMERO}${NAO_E_DINHEIRO}`, "g");

/** The money the team wrote in its order that the reply left out; empty when the order forbids or refuses something. */
export function valoresDaOrdemForaDaResposta(ordem: string, mensagens: string[]): string[] {
  if (/\bnao\b|\bnem\b|\bnunca\b|\bsem\b/.test(limpo(ordem))) return [];
  const ditos = new Set([...mensagens.join("\n").matchAll(new RegExp(NUMERO, "g"))].map((m) => inteiro(m[1])));
  const liberados = [...limpo(ordem).matchAll(VALOR_LIBERADO)].map((m) => inteiro(m[1])).filter((n) => n.length > 1);
  return [...new Set([...precosDoCliente([ordem]), ...liberados])].filter((n) => !ditos.has(n));
}

// ---- C04: an automatic sender never opens a help request ---------------------------------------------------

const ASSINATURA_DE_ROBO = /^[*_\s]*(?:atendimento|assistente|atendente) virtual\b|\bsou (?:o|a|um|uma) (?:assistente|atendente) virtual\b|\bmensagem automatica\b/;
const TAMANHO_MINIMO_REPETIDA = 12;

/** Every message of the round signs as a robot, or the round repeats a text that has a menu shape. */
export function remetenteAutomatico(mensagens: string[]): boolean {
  if (mensagens.length === 0) return false;
  if (mensagens.every((m) => ASSINATURA_DE_ROBO.test(limpo(m).trim()))) return true;
  const vistas = new Set<string>();
  return mensagens.some((m) => {
    const t = limpo(m).trim();
    const repetida = t.length >= TAMANHO_MINIMO_REPETIDA && vistas.has(t);
    vistas.add(t);
    return repetida && temPadraoDeAutomacao(m);
  });
}

// ---- C11: "não queremos, tchau" ----------------------------------------------------------------------------

const RECUSA = /\bnao (?:quero|queremos|precis\w+|tenho interesse|temos interesse|me interessa|nos interessa)\b|\bsem interesse\b/;
const DESPEDIDA = /\b(?:tchau|adeus|passar bem)\b/;

/** Refused AND said goodbye, asking nothing: the conversation ends with the fixed line (D28). */
export function recusouEEncerrou(mensagens: string[]): boolean {
  const t = limpo(mensagens.join("\n"));
  return RECUSA.test(t) && DESPEDIDA.test(t) && !t.includes("?");
}

// ---- C16, C17, C25: an open request is told once -----------------------------------------------------------

const TIME = String.raw`\b(?:time|equipe)\b`;
/** The AI talking about its own request, never the product ("chama alguém do time quando precisa"). */
const FALA_DO_PEDIDO = [
  new RegExp(String.raw`\b(?:vou|irei)\b.*${TIME}`),
  new RegExp(String.raw`\b(?:sigo|vejo|confirm(?:o|a|amos)|peco|aviso|passo|falo|verifico|deixo|deixei|passei|repassei|avisei|chamei|mantenho)\b.*${TIME}`),
  new RegExp(String.raw`${TIME}\s+(?:ja|segue|continua|ainda|esta|ve|vai|te|entra|retorna|responde)\b`),
  new RegExp(String.raw`\b(?:segue|continua|esta)\s+em aberto\b`),
  /\b(?:vou|irei)\b.*\bpedido\b.*\b(?:alguem|uma pessoa)\b/,
  /\b(?:vou|irei) (?:seguir com|continuar) (?:essa|esta|a) (?:verificacao|analise|avaliacao)\b/,
  /\bte (?:retorno|aviso|respondo|confirmo) (?:por aqui|assim que|quando)\b/,
];
const PERGUNTA_DO_PEDIDO =
  /\b(?:time|equipe|atendente|humano|alguem|combinad\w*|acertad\w*|resposta|retorno|novidade)\b|\bfalar com\b|\b(?:e ai|conseguiu|conseguiram|viram|verificou|verificaram)\b/;
const TAMANHO_DE_CONTEUDO = 25;

/** "o valor sai na proposta, depois que o time entender o que precisa": the sentence stands without it. */
const DEPOIS_DO_TIME = /,?\s+(?:depois|assim|logo) que (?:o time|a equipe)\b[^.!?\n]*/gi;

const falaDoPedido = (frase: string) => {
  const t = limpo(frase);
  return FALA_DO_PEDIDO.some((re) => re.test(t));
};

/** The person asked to talk to someone, in their own words: the request is theirs, whoever opens it (C25). */
export const pediuUmaPessoa = (mensagem: string) =>
  limpo(mensagem)
    .split(/[.!?\n]+/)
    .some((f) => /\b(?:falar|conversar) com (?:um |uma |o |a |algum |alguma )?(?:pessoa|humano|atendente|alguem|responsavel|gerente|dono|dona)\b/.test(f) && !/\bnao\b/.test(f));

/** The person asked about the request itself: talking about it is the answer. */
export const perguntouDoPedido = (mensagem: string) => PERGUNTA_DO_PEDIDO.test(limpo(mensagem));

/** A question back or a courtesy: next to a question of the person, it answers nothing. */
const NAO_RESPONDE = /\?\s*$|^(?:se (?:voce )?(?:quiser|preferir|puder|tiver)|assim que|pode me|qualquer)\b/;

/**
 * With a request already open and not asked about: the messages without the sentences that narrate it, and
 * whether something of substance is left. `null` when the reply does not narrate it. When the round brings a
 * question (C02), only a sentence that answers counts: "vou ver com a equipe" may be the whole answer.
 */
export function semFalarDoPedido(mensagens: string[], pergunta = false): { mensagens: string[]; temConteudo: boolean } | null {
  if (!mensagens.some((m) => frases(m).some(falaDoPedido) || m.search(DEPOIS_DO_TIME) >= 0)) return null;
  const restam = mensagens
    // A link has dots inside: a part with one is kept or dropped whole.
    .map((m) => (TEM_URL.test(m) ? m : frases(m.replace(DEPOIS_DO_TIME, "")).filter((f) => !falaDoPedido(f)).join("").trim()))
    .filter(Boolean);
  const conteudo = (t: string) => t.length >= TAMANHO_DE_CONTEUDO;
  const temConteudo = pergunta
    ? restam.some((m) => frases(m).some((f) => conteudo(f.trim()) && !NAO_RESPONDE.test(limpo(f).trim())))
    : restam.some(conteudo);
  return { mensagens: restam, temConteudo };
}

/** "Esse assunto já está com o time": said alone next to a question, it leaves the question without an answer. */
export function soDisseQueJaEstaComOTime(mensagens: string[]): boolean {
  const todas = mensagens.flatMap((m) => frases(m).map((f) => limpo(f).trim())).filter(Boolean);
  const restam = todas.filter((f) => !JA_COM_O_TIME.test(f) && !falaDoPedido(f));
  return todas.some((f) => JA_COM_O_TIME.test(f)) && !restam.some((f) => f.length >= TAMANHO_DE_CONTEUDO && !NAO_RESPONDE.test(f));
}
const JA_COM_O_TIME = /\bja (?:esta|ta|ficou|foi) (?:com|pro|para) (?:o |a )?(?:time|equipe)\b/;

const FALA_DE_RECEPCAO = /\b(?:em que|como) (?:posso|podemos|poderia|poderiamos) (?:te |lhe |o |a )?ajud\w+|\be um prazer\b|\bbem[ -]vind[oa]s?\b/;
/** A round made only of automatic texts: at least one long menu or away notice, the others automatic or a shop greeting. */
export const loteDeRobo = (mensagens: string[]) =>
  mensagens.some((m) => m.trim().length >= 80 && temPadraoDeAutomacao(m)) &&
  mensagens.every((m) => (m.trim().length >= 80 && temPadraoDeAutomacao(m)) || FALA_DE_RECEPCAO.test(limpo(m)));

// ---- C07: offering to look at the agenda instead of looking -------------------------------------------------

const DIA_DITO = /\b(?:hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b|\bdia \d{1,2}\b|\b\d{1,2}\/\d{1,2}\b/;
const PROPOE_OLHAR = /\b(?:posso|consigo|quer que eu) (?:te |ja )?(?:verific|confer|consult|olh|ver\b|checar|chec|veja\b|confira\b)[^.?!]*\b(?:horario|agenda|disponib|vaga)\w*|\b(?:que|pra|para) eu (?:confiro|verifico|conferir|verificar|olhar|consultar)\b/;
/** The person already named the day and the reply only offers to check, with nothing checked: it should check now. */
export const ofereceuOlharSemOlhar = (falas: string[], mensagens: string[]) =>
  DIA_DITO.test(limpo(falas.join("\n"))) && PROPOE_OLHAR.test(limpo(mensagens.join("\n")));

/** C09: "vou marcar esse horário agora" with nothing booked leaves the person believing in a booking that is not there. */
export const disseQueVaiMarcar = (mensagens: string[]) =>
  mensagens.some((m) =>
    (m.match(/[^.!?\n]+[.!?]*/g) ?? []).some((f) => /\b(?:vou|ja vou|estou|to) (?:ja )?(?:marcar|marcando|agendar|agendando|reservar|reservando)\b/.test(limpo(f)) && !/\?|\b(?:se|quando|assim que|depois que|nao)\b/.test(limpo(f))),
  );

// ---- C05: another business's reminder ----------------------------------------------------------------------

/** An automatic reminder of an appointment that is not ours, sent to this number by mistake: nothing here books it. */
export const lembreteDeOutraEmpresa = (mensagens: string[]) =>
  mensagens.some((m) => {
    const t = limpo(m);
    return (
      m.trim().length >= 80 &&
      /\b(?:lembrete|lembrando|lembrar|passando para lembrar)\b/.test(t) &&
      /\b(?:seu|sua|do|da) (?:atendimento|consulta|agendamento|horario|sessao|exame|avaliacao|retorno)\b/.test(t) &&
      /\b(?:aguard\w+|confirm\w+|nao comparec\w*|cancelad[oa])\b/.test(t) &&
      !/\b(?:quero|queria|gostaria|posso|recebi|voces me)\b/.test(t)
    );
  });

/** A round that brings a question: with nothing else to say, "vou verificar" is a fair answer. */
export const trazPergunta = (mensagem: string) => /\?|\b(?:quer\w*|gostaria de) saber\b/.test(limpo(mensagem));

// ---- C25: what the team already answered -------------------------------------------------------------------

const PERGUNTA_DO_COMBINADO = /\b(?:o que|oq|como)\b.*\b(?:ficou|foi|estava|tinha)\b.*\b(?:combinad|acertad|decidid)\w*|\bficou combinado\b/;
const PROMETE_VERIFICAR = /\bvou (?:verificar|confirmar|conferir|ver|checar|consultar)\b/;

/** Asks what was agreed. A named number is a claim of price, which is the team's to answer (C03). */
export const perguntouOCombinado = (mensagem: string) => PERGUNTA_DO_COMBINADO.test(limpo(mensagem)) && !/\d/.test(mensagem);
export const prometeVerificar = (texto: string) => PROMETE_VERIFICAR.test(limpo(texto));

/** "Na página você já consegue iniciar o teste:" with nothing after it. */
export const anunciouSemLink = (mensagens: string[]) =>
  /\b(?:link|pagina|site|aqui|abaixo|teste)\b[^.!?]*:\s*$/.test(limpo(mensagens[mensagens.length - 1] ?? "")) && !mensagens.some((m) => TEM_URL.test(m));

const PERGUNTA_DO_TESTE =
  /\b(?:como|onde|posso|da (?:pra|para)|quero|queria|gostaria de|consigo)\b[^.!?\n]*\b(?:testar|testo|experimentar)\b|\blink (?:do|de|pra|para) (?:o )?test(?:e|ar)\b/;

/** "Como faço pra testar?": the free trial of the company, never the test of an integration. */
export const perguntouComoTestar = (mensagem: string) => {
  const t = limpo(mensagem);
  return PERGUNTA_DO_TESTE.test(t) && !/\bnao\b|integra/.test(t);
};
/** Nothing else fits next to the question, so the link is the whole answer and nobody needs to be called. */
export const soPerguntouComoTestar = (mensagem: string) => perguntouComoTestar(mensagem) && mensagem.length <= 80 && (mensagem.match(/\?/g) ?? []).length <= 1;

/** The trial link the company wrote: on a line that says it is free. Null when it has none. */
export function linkDoTeste(textos: string[]): string | null {
  for (const linha of textos.join("\n").split("\n")) {
    if (!/\bgratis\b/.test(limpo(linha)) || !/\b(?:dias|test\w+)\b/.test(limpo(linha))) continue;
    const url = linha.match(/https?:\/\/[^\s)>"]+/)?.[0].replace(/[.,;:!?]+$/, "");
    if (url) return url;
  }
  return null;
}
export const temLink = (mensagens: string[]) => mensagens.some((m) => TEM_URL.test(m));

// ---- C13: asked about today's hours after closing ----------------------------------------------------------

const PERGUNTA_DO_EXPEDIENTE =
  /\bate (?:que|q) horas?\b|\b(?:que|q) horas? (?:voces |vcs |vc )?(?:abre|fecha|atende|comeca|encerra)\w*|\b(?:atendendo|abert[oa]s?|abrem?|funcionando|funciona|atendem?)\b[^.!?\n]*\b(?:hoje|hj|agora|ainda)\b/;
export const perguntouOExpediente = (mensagem: string) => PERGUNTA_DO_EXPEDIENTE.test(limpo(mensagem));

/** The reply names a day ahead and the opening hour ("HH:MM"). */
export const disseAVolta = (mensagens: string[], hora: string) =>
  horasCitadas(mensagens).includes(hora) && /\b(?:amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/.test(limpo(mensagens.join("\n")));

// ---- C09: which appointment the person wants to cancel -----------------------------------------------------

const DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];

/** The ONE appointment a cancel request names by weekday or date; null on any doubt. */
export function alvoDoCancelamento<T extends { inicio: number }>(mensagens: string[], agendamentos: T[]): T | null {
  const t = limpo(mensagens.join("\n"));
  if (!/\b(?:cancel|desmarc)\w*/.test(t) || /\bnao\b|remarc|reagend/.test(t)) return null;
  const citados = agendamentos.filter((g) => {
    const [, mes, dia] = diaIsoSP(g.inicio).split("-").map(Number);
    const semana = DIAS[new Date(`${diaIsoSP(g.inicio)}T12:00:00Z`).getUTCDay()];
    return new RegExp(`\\b${semana}\\b|\\bdia 0?${dia}\\b|(?<!\\d)0?${dia}/0?${mes}\\b`).test(t);
  });
  return citados.length === 1 ? citados[0] : null;
}

/**
 * The yes to "é a de sexta, dia 26, às 14h?" asked right after a cancel request: the appointment to cancel.
 * Our line has to be the only one since that request, name one hour and be a question about that appointment;
 * a reminder ("está reservado, responda SIM") is never a cancel question. Null on any doubt.
 */
export function cancelamentoConfirmado<T extends { inicio: number }>(
  mensagens: string[],
  historia: { role: string; content: string }[],
  marcados: T[],
): T | null {
  if (!soAceitou(mensagens) || marcados.length !== 1) return null;
  const nossa = historia.at(-1);
  if (nossa?.role !== "assistant" || !nossa.content.includes("?") || /reservad|presenca|respond\w* sim/.test(limpo(nossa.content))) return null;
  const delas: string[] = [];
  for (let i = historia.length - 2; i >= 0 && historia[i].role === "user"; i--) delas.push(historia[i].content);
  if (!/\b(?:cancel|desmarc)\w*/.test(limpo(delas.join("\n"))) || horasCitadas([nossa.content]).length !== 1) return null;
  const opcao = { inicio: new Date(marcados[0].inicio).toISOString() };
  return opcoesNaFala(nossa.content, [opcao]).length === 1 ? marcados[0] : null;
}

// ---- C10: the person quoted an offer of ours and picked from it --------------------------------------------

const ORDINAIS = [/\bprimeir[oa]\b/, /\bsegundo\b/, /\bterceir[oa]\b/];

/** "[citando: "quinta às 14h ou sexta às 15h"] pode ser o segundo": the option meant; null on any doubt. */
export function opcaoCitada<T extends { inicio: string }>(mensagens: string[], opcoes: T[]): T | null {
  for (const m of mensagens) {
    const c = m.match(/\[citando: "([\s\S]*?)"\]\s*([\s\S]*)$/);
    if (!c) continue;
    const lidas = [...new Map(opcoesNaFala(c[1], opcoes).map((o) => [Date.parse(o.inicio), o])).values()];
    // The place in the sentence only counts when every time written there is a known option.
    if (lidas.length === 0 || lidas.length !== horasCitadas([c[1]]).length) return null;
    if (lidas.length === 1) return soAceitou([c[2]]) ? lidas[0] : null;
    const t = limpo(c[2]);
    const ordens = ORDINAIS.flatMap((re, i) => (re.test(t) ? [i] : []));
    if (ordens.length !== 1 || /\bnao\b/.test(t)) return null;
    const fala = limpo(c[1]);
    const lugar = (o: T) => fala.search(new RegExp(`(?<![\\d:/])0?${Number(diaIsoSP(Date.parse(o.inicio)).slice(8))}(?![\\dh:])`));
    const emOrdem = [...lidas].sort((x, y) => lugar(x) - lugar(y) || Date.parse(x.inicio) - Date.parse(y.inicio));
    return emOrdem[ordens[0]] ?? null;
  }
  return null;
}

// ---- C07, C10: the time the person means -------------------------------------------------------------------

/** The hour belongs to another commitment of the person ("voltar para trabalhar às 12:30", "médico é 8:15"). */
const OUTRO_COMPROMISSO = /\b(?:trabalh\w*|voltar|medic\w*|escola|sair|ate)\b[^.!?,\n]*$/;

/** The clock times the person wrote as a possibility for the appointment, "HH:MM". */
export function horasCitadas(mensagens: string[]): string[] {
  const achadas = new Set<string>();
  for (const m of mensagens) {
    const t = limpo(m);
    for (const h of t.matchAll(/(?<![\d:/])(\d{1,2})(?::(\d{2})|\s*(?:h|hs|horas?)(?![a-z])\s*(\d{2})?)/g)) {
      const minutos = h[2] ?? h[3] ?? "00";
      if (Number(h[1]) > 23 || Number(minutos) > 59 || OUTRO_COMPROMISSO.test(t.slice(0, h.index))) continue;
      achadas.add(`${h[1].padStart(2, "0")}:${minutos}`);
    }
  }
  return [...achadas];
}

const ACEITE = /^\W*(?:sim|pode|pode ser|pode sim|sim pode|ok|okay|blz|beleza|isso|isso mesmo|fechado|combinado|perfeito|esse mesmo|serve|ta bom|esta bom)\W*(?:por favor|pfv|obrigad[oa])?\W*$/;
export const soAceitou = (mensagens: string[]) => mensagens.length > 0 && mensagens.every((m) => ACEITE.test(limpo(m)));

/** The options whose day AND hour are written in a text of ours ("sexta, dia 18, às 15h"). */
export function opcoesNaFala<T extends { inicio: string }>(fala: string, opcoes: T[]): T[] {
  const t = limpo(fala);
  return opcoes.filter((o) => {
    const ms = Date.parse(o.inicio);
    const [h, min = ""] = horaTexto(minutosAgoraSP(new Date(ms))).split("h");
    const hora = min ? `${h}(?:h|:)${min}` : `${h}(?:h(?!\\d)|:00)`;
    const dia = Number(diaIsoSP(ms).slice(8));
    return new RegExp(`(?<!\\d)0?${hora}`).test(t) && new RegExp(`(?<![\\d:/])0?${dia}(?![\\dh:])`).test(t);
  });
}

// ---- Gate 1 (owner, 2026-12-21): a bare greeting is a person, never a robot --------------------------------

const CUMPRIMENTO = /^(?:oi+|ola|opa|e ai|eae|bom dia|boa tarde|boa noite|tudo bem|bom dia a todos)(?:[\s,]+(?:tudo bem|tudo bom))?[\s!?.,:;)\u{1F300}-\u{1FAFF}\u2600-\u27BF]*$/u;

/** Every message of the round is only a greeting ("Bom dia"): a person, so no help request to a robot and no ask for the team. */
export function soCumprimentou(mensagens: string[]): boolean {
  return mensagens.length > 0 && mensagens.every((m) => CUMPRIMENTO.test(limpo(m).trim()) && m.trim().length <= 30);
}

/** The reply to a bare greeting talks about what the person "answered" before, an away notice or a robot. */
export const falouDeRespostaAnterior = (mensagens: string[]) =>
  /\boff[ -]?line\b|\b(?:mensagem|resposta) automatica\b|\b(?:voces?|vcs?) (?:(?:ja|tinham?|haviam?|me|nos) )*(?:respond|avis|disser|inform|falar)\w*|\b(?:sua|tua) (?:resposta|mensagem)\b|\b(?:vi|recebi|recebemos) (?:que (?:voces|vcs)|(?:a|o) (?:aviso|mensagem|resposta))\b/.test(limpo(mensagens.join("\n")));

// ---- Gate 1 (owner, 2026-12-21): a reply that says the video goes must carry it ----------------------------

const MARCA_DE_MIDIA = /\(\s*midia\b[^)]*\)/gi;
const ANUNCIA_MIDIA = /\b(?:segue|aqui esta|ta aqui|esta aqui|ai vai|aqui vai|vou (?:te )?mandar|te mando|te mandei|te envio|te enviei|mandei|enviei|mando)\b[^.!?\n]{0,50}\b(?:videos?|fotos?|imagem|pdf|documento)\b/;
const NEGA_MIDIA = /\b(?:nao (?:veio|consigo|tenho|posso)|sem)\b[^.!?\n]{0,60}\b(?:mandar|enviar|anexo|video|arquivo)\b/;

/** The model typed the media key in the text ("(midia como_funciona)") instead of attaching it. */
export const temMarcaDeMidia = (mensagens: string[]) => mensagens.some((m) => limpo(m).search(/\(\s*midia\b/) >= 0);

/** The reply without any typed media mark. */
export function semMarcaDeMidia(mensagens: string[]): string[] {
  return mensagens.map((m) => m.replace(MARCA_DE_MIDIA, "").replace(/[ \t]+\n/g, "\n").trim()).filter((m) => m !== "");
}

/** The reply says a video, photo or file goes along, or that it cannot go, when it was meant to be attached. */
export const anunciouOuNegouMidia = (mensagens: string[]) => {
  const t = limpo(mensagens.join("\n"));
  return ANUNCIA_MIDIA.test(t) || NEGA_MIDIA.test(t) || temMarcaDeMidia(mensagens);
};

// ---- Gate 1 (owner, 2026-12-21): the company wrote first (campaign turns only) -------------------------------
// The caller applies all of these ONLY to a campaign turn. No company or person name here: the model takes them
// from the origin block and the persona.

const frasesLimpas = (mensagens: string[]) => mensagens.flatMap((m) => frases(limpo(m)).map((f) => f.trim()));

/** The campaign itself offers the recipient an appointment: booking talk is then expected, never a confusion. */
export const ofereceHorarioAoDestinatario = (origem: string) =>
  /\b(?:sua|tua) (?:consulta|avaliacao|sessao|visita|revisao|limpeza)\b|\bseu (?:retorno|horario|check-?up|tratamento|exame|agendamento)\b|\b(?:agende|marque|reagende)\b|\b(?:quer|gostaria de|deseja|vamos) (?:agendar|marcar|remarcar)\b/.test(limpo(origem));

const PROFISSIONAL = String.raw`(?:medic[oa]|doutora?|dra?|profissional|especialidade|especialista|dentista|procedimento|tratamento|servico)\b`;
const PERGUNTA_A_NOS = [
  // "Agendar consulta com qual médico?", "o agendamento é para qual profissional?"
  new RegExp(String.raw`\b(?:agendar|marcar|agendamento|consulta)\b[^.!?\n]*\b(?:qual|que) ${PROFISSIONAL}`),
  new RegExp(String.raw`\b(?:com|para|pra) (?:o |a )?(?:qual|que) ${PROFISSIONAL}[^.!?\n]*\b(?:consulta|agendar|marcar|agendamento|seria)\b`),
  new RegExp(String.raw`\b(?:qual|que) ${PROFISSIONAL}[^.!?\n]*\b(?:voce|vc|o senhor|a senhora|o sr|a sra)\b[^.!?\n]*\b(?:quer|deseja|precisa|gostaria|procura)\b`),
  new RegExp(String.raw`\b(?:qual|que) ${PROFISSIONAL}[^.!?\n]*\b(?:deseja|seria)\b`),
  /\b(?:voce|vc|o senhor|a senhora|o sr|a sra)\b[^.!?\n]*\b(?:quer|deseja|precisa|gostaria de|procura)\b[^.!?\n]*\b(?:consulta|agendar|marcar|avaliacao)\b/,
  /(?:^|[.!?,\n]\s*)(?:deseja|gostaria de|quer|vai querer) (?:agendar|marcar|uma consulta|uma avaliacao)\b/,
];
/** Who wants the appointment is the person who writes: a customer, not a business offering to book us. */
const PRIMEIRA_PESSOA = /\b(?:quero|queria|gostaria|preciso|posso|consigo|vou|minha|meu|pra mim|para mim)\b/;

/** The contact took us for their customer and asks what WE want to book. */
export const tratouNosComoCliente = (mensagens: string[]) =>
  mensagens.some((m) => {
    const t = limpo(m);
    return !PRIMEIRA_PESSOA.test(t) && PERGUNTA_A_NOS.some((re) => re.test(t));
  });

const SAUDACAO = String.raw`(?:(?:oi+|ola|opa|bom dia|boa tarde|boa noite|desculpa|desculpe|moco|moca|gente)\b[\s,.!-]*)*`;
const NAO_ENTENDEU = new RegExp(
  String.raw`^${SAUDACAO}(?:(?:eu )?nao (?:(?:estou|to|tou) )?(?:entendendo|entendi|compreendi|compreendo|entendo)(?: (?:(?:a|essa|sua|esta|da|dessa) )?(?:mensagem|msg)| nada| (?:o que|oq) (?:e|seria) isso| isso| do que se trata)?|como assim|do que se trata|de que se trata|sobre o que (?:e|seria)(?: isso| essa mensagem)?|que (?:mensagem|msg) (?:e|eh) essa|o que (?:e|seria) (?:isso|essa mensagem)|quem (?:e|eh)(?: voce| vc)?|quem (?:fala|esta falando))[\s?!.,]*$`,
);

/** The whole round is "I did not get your message" (greetings aside); a doubt about a detail is not this. */
export function naoEntendeuAMensagem(mensagens: string[]): boolean {
  const t = mensagens.map((m) => limpo(m).trim()).filter((m) => !soCumprimentou([m]));
  return t.length > 0 && t.every((m) => NAO_ENTENDEU.test(m));
}

/** Scheduling talk or "I will check" in a reply that only had to clarify why the company wrote. */
export const saiuDoAssunto = (mensagens: string[]) =>
  /\bqual (?:dia|horario|especialidade|medico|doutor|profissional|data|periodo)\b|\bque (?:dia|horas?)\b|\bvou (?:ver|verificar|confirmar|conferir|checar|consultar)\b|\b(?:com o|pro|para o) time\b|\bcom a equipe\b/.test(limpo(mensagens.join("\n")));

/** "Não é sobre consulta nem tratamento": some sentence says the booking is not the subject. */
export const negouOAgendamento = (mensagens: string[]) =>
  frasesLimpas(mensagens).some((f) => /\bnao\b/.test(f) && /consulta|tratamento|agendamento|agendar|marcar|paciente|atendimento medico/.test(f));

const CONFIRMOU = new RegExp(
  String.raw`^${SAUDACAO}(?:(?:sim|isso|isso mesmo|exato|claro|com certeza|aham|uhum|sou eu|sou eu mesm[oa]|eu mesm[oa]|pode falar|pode sim|pois nao|tudo sim|tudo bem)\b[\s!.,]*)+$`,
);
/** The first answer to the campaign is only a yes ("Oi, sim!"): the talk goes on, there is nothing to ask the team. */
export function soConfirmou(mensagens: string[], historia: { role: string }[]): boolean {
  if (historia.filter((t) => t.role === "assistant").length !== 1) return false;
  const t = mensagens.map((m) => limpo(m).trim()).filter((m) => !soCumprimentou([m]));
  return t.length > 0 && t.every((m) => CONFIRMOU.test(m));
}

const PAPEL = String.raw`(?:gerente|gerencia|responsavel|administrador\w*|administrativ\w*|coordenador\w*|secretari\w*|dono|dona|soci[oa]|supervisor\w*|diretor\w*|marketing|recepcao)\b`;
const INDICACAO = [
  new RegExp(String.raw`\b(?:segue|vou (?:te )?(?:passar|mandar|enviar)|te (?:passo|mando|envio)|anota|esse e|este e|aqui (?:esta|vai))\b[^.!?\n]{0,25}\b(?:contato|numero|telefone|whats\w*)\b[^.!?\n]{0,30}\b${PAPEL}`),
  new RegExp(String.raw`\b(?:fale|fala|falar|trate|trata|tratar|ver|veja|procure|procura|procurar|conversa|conversar) (?:direto )?(?:com )?(?:a |o )(?:noss[ao] )?${PAPEL}`),
  new RegExp(String.raw`\b(?:e|eh|so) com (?:a |o )(?:noss[ao] )?${PAPEL}`),
  new RegExp(String.raw`\b(?:quem (?:cuida|resolve|ve|responde|decide)[^.!?\n]{0,30}|(?:a|o) responsavel[^.!?\n]{0,20})\b(?:e|eh) (?:a |o )(?!senhor|voce)\w+`),
];
const QUER_ELA_MESMA = /\b(?:quero|queria|gostaria|preciso|posso|consigo)\b/;
const RECUSOU_PASSAR = /\bnao (?:\w+ ){0,2}(?:quer|queremos|interess\w*|precis\w*|pode|posso|passo|passar|passamos|autoriz\w*)\b|\bsem interesse\b/;

/** The contact points to the person who is responsible, instead of being that person. */
export const indicouResponsavel = (mensagens: string[]) =>
  frasesLimpas(mensagens).some((f) => !f.endsWith("?") && !QUER_ELA_MESMA.test(f) && !RECUSOU_PASSAR.test(f) && INDICACAO.some((re) => re.test(f)));

const QUANDO = /\bhorario comercial\b|\bcomercial\b|\b\d{1,2} ?(?:h|hs|horas?)\b|\b\d{1,2}:\d{2}\b|\b(?:de|pela) (?:manha|tarde|noite)\b|\ba (?:tarde|noite)\b|\b(?:segunda|terca|quarta|quinta|sexta)\b/;
const NOMEOU = /\bse chama\b|\bchama-se\b|\bnome (?:dela|dele|e)\b/;
const SO_UM_NOME = /^(?:(?:é|e) )?(?:(?:a|o) )?\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)?[\s.!]*$/u;
const NAO_E_NOME = /^(?:obrigad|valeu|ok|certo|sim|nao|blz|beleza|claro|perfeito|entendi|combinado|bom|boa|ola|oi|pode|isso|amanha|hoje|depois|agora|talvez)/;

/** Our last line asked for the responsible person's name, or asked a name after they were pointed to. */
function pediuONomeDaPessoa(historia: { role: string; content: string }[]): boolean {
  const nossa = limpo(historia.findLast((t) => t.role === "assistant")?.content ?? "");
  if (/\bnome (?:dela|dele|da pessoa|de quem|do responsavel|da responsavel)\b/.test(nossa)) return true;
  return /\bnome\b/.test(nossa) && indicouResponsavel(historia.filter((t) => t.role === "user").map((t) => t.content));
}

/**
 * Where a referral stands: "pedir" = they pointed to someone, ask name and time; "avisar" = they gave the data,
 * ask them to tell that person we will get in touch. Null = no referral, or any doubt.
 */
export function passoDaIndicacao(mensagens: string[], historia: { role: string; content: string }[]): "pedir" | "avisar" | null {
  const t = limpo(mensagens.join("\n"));
  if (mensagens.length === 0 || t.includes("?") || RECUSOU_PASSAR.test(t) || /\b(?:vou ver|depois te|nao sei)\b/.test(t)) return null;
  const agora = indicouResponsavel(mensagens);
  if (!agora && !pediuONomeDaPessoa(historia)) return null;
  const deuDados = QUANDO.test(t) || NOMEOU.test(t) || (!agora && mensagens.some((m) => SO_UM_NOME.test(m.trim()) && !NAO_E_NOME.test(limpo(m))));
  return deuDados ? "avisar" : agora ? "pedir" : null;
}

export const pediuNomeOuHorario = (mensagens: string[]) =>
  /\bnome\b|\bse chama\b|\bhorario\b|\bque horas\b|\bquando\b/.test(limpo(mensagens.join("\n"))) && !saiuDoAssunto(mensagens);

export const pediuParaAvisar = (mensagens: string[]) =>
  /\b(?:pode|consegue|poderia)\b[^.!?\n]*\b(?:avis\w+|dizer|falar|passar|informar)\b|\b(?:avisa|avise|diz|diga|fala|fale) (?:a |o |pra |para |com )?(?:ela|ele|\p{L}+ que)\b/u.test(limpo(mensagens.join("\n"))) &&
  !saiuDoAssunto(mensagens) &&
  !/\b(?:aviso assim que|assim que (?:alguem|o time|a equipe)|te retorno)\b/.test(limpo(mensagens.join("\n")));

const PEDE_ALGUEM_A_ELES = [
  /\b(?:consegue|pode|poderia|tem como|da pra|da para)\b[^.!?\n]{0,20}\b(?:passar|transferir|encaminhar|direcionar)\b[^.!?\n]{0,20}\b(?:alguem|pessoa|atendente|humano|responsavel|quem)\b/,
  /\b(?:consegue|pode|poderia)(?: me)? chamar (?:alguem|uma pessoa|um atendente|o responsavel|a responsavel|quem)\b/,
  /\b(?:posso|consigo|queria|gostaria de) falar com (?:alguem|uma pessoa|um atendente|quem cuida|o responsavel|a responsavel)\b/,
  /\btem alguem\b[^.!?\n]*\?/,
];
/** Our reply asks the contact to put a person on. "Vou chamar alguém do time" is ours and is not this. */
export const pedeUmaPessoaAEles = (mensagens: string[]) => PEDE_ALGUEM_A_ELES.some((re) => re.test(limpo(mensagens.join("\n"))));

export const dizSobreOQue = (mensagens: string[]) =>
  /\bsobre\b|\ba respeito\b|\bassunto\b|\bquem (?:cuida|responde|e responsavel) (?:d|pel)|\bpor causa d|\b(?:para|pra) (?:falar|tratar) d/.test(limpo(mensagens.join("\n")));

const VOLTA_DA_EQUIPE = /\b(?:(?:a |nossa )equipe|a nossa equipe|(?:o |nosso )time|o nosso time) (?:volta|retorna|responde)\b/;
/** Without the sentence about when OUR team is back; the messages untouched when nothing would be left. */
export function semVoltaDoTime(mensagens: string[]): string[] {
  const restam = mensagens
    .map((m) => (VOLTA_DA_EQUIPE.test(limpo(m)) && !TEM_URL.test(m) ? frases(m).filter((f) => !VOLTA_DA_EQUIPE.test(limpo(f))).join("").trim() : m))
    .filter(Boolean);
  return restam.length > 0 ? restam : mensagens;
}
