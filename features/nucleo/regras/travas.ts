// Checks by code over what the model did, one per failure of the regression run of 2026-12-17
// (docs/adr/2026-12-21-core-locks-from-the-first-regression-run.md). The prompt already states each of
// these rules and the model still slips in some runs, so the code holds them. Pure: no clock, no I/O.
import { horaTexto, minutosAgoraSP } from "../../../lib/horarios";
import { diaIsoSP, somarDias } from "../../../lib/fuso";
import { temPadraoDeAutomacao } from "../../../lib/resposta-automatica";
import { emRelogio, falado, limpo, semEnfeite } from "./falado";

export { limpo };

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

/** "esse valor de 120" becomes "esse valor" and "fazer por R$ 120", "fazer por esse valor": the shapes where taking the number out keeps the meaning. */
export function semPrecoRepetido(texto: string, proibidos: ReadonlySet<string>): string {
  // "inclusive esse de R$ 150 por mês", "aquela mensalidade de 150 por mês".
  return texto.replace(
    new RegExp(String.raw`\b([dn]?(?:ess|aquel|est))([ea])(\s+(?:valor|preço|preco|mensalidade|combinado|plano))?\s+(?:de|por)\s+(?:R\$\s*)?${NUMERO}(?:\s*reais)?(?:\s*(?:por|ao|no)\s+m[êe]s|\s*mensa(?:l|is))?(?![\d.,]*\d)(?!\s*(?:h\b|:\d|\/\d|%|dias?\b|minutos?\b|horas?\b))`, "gi"),
    (tudo, dem: string, genero: string, nome: string | undefined, numero: string) =>
      proibidos.has(inteiro(numero)) ? (nome ? `${dem}${genero}${nome}` : `${dem}e valor`) : tudo,
  ).replace(
    new RegExp(String.raw`(\b(?:valor|preço|preco|combinado|desconto|acordo)(?:es|s)?)\s+(?:de|dos|por)\s+(?:R\$\s*)?${NUMERO}(?:\s*reais)?(?!\s*(?:h\b|:\d|\/\d|%|por\b|ao m))`, "gi"),
    (tudo, nome: string, numero: string) => (proibidos.has(inteiro(numero)) ? nome : tudo),
  ).replace(
    new RegExp(String.raw`\b(por|em)\s+(?:R\$\s*${NUMERO}(?:\s*reais)?|${NUMERO}\s*reais)(?!\s*(?:por\b|ao m))`, "gi"),
    (tudo, prep: string, a?: string, b?: string) => (proibidos.has(inteiro(a ?? b ?? "")) ? (/^em$/i.test(prep) ? "nesse valor" : `${prep} esse valor`) : tudo),
  );
}

const COM_PREPOSICAO: [RegExp, string][] = [
  [/^(?:de|do|dos|da)$/i, "desse valor"],
  [/^(?:em|no|nos)$/i, "nesse valor"],
  [/^(?:a|ao|aos)$/i, "a esse valor"],
  [/^(?:por|pelo|pelos)$/i, "por esse valor"],
];
const POR_MES = String.raw`(?:por|ao)\s+m[êe]s`;

/** The last resort, when the model repeated it again after the retry: whatever is left of that price in money becomes "esse valor". */
export function semPrecoNenhum(texto: string, proibidos: ReadonlySet<string>): string {
  return texto.replace(
    new RegExp(String.raw`(?:\b(de|dos?|da|em|nos?|aos?|a|os?|por|pelos?)\s+)?(?<![\d/:.,])(?:R\$\s*${NUMERO}(?:\s*reais)?(?:\s*${POR_MES}|\s*mensais)?|${NUMERO}\s*reais(?:\s*${POR_MES}|\s*mensais)?|${NUMERO}\s*${POR_MES})(?!\d)`, "gi"),
    (tudo, prep: string | undefined, a?: string, b?: string, c?: string) => {
      if (!proibidos.has(inteiro(a ?? b ?? c ?? ""))) return tudo;
      const novo = COM_PREPOSICAO.find(([re]) => prep && re.test(prep))?.[1] ?? "esse valor";
      return /^\p{Lu}/u.test(tudo) && prep ? novo[0].toUpperCase() + novo.slice(1) : novo;
    },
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

/** "Vou confirmar com o time se roda no celular": a promise about now, not the progress of the old request. */
const PROMESSA_AO_TIME = new RegExp(String.raw`\b(?:vou|irei)\b.*${TIME}`);
const prometeAoTime = (frase: string) => {
  const t = limpo(frase);
  return PROMESSA_AO_TIME.test(t) && !/\b(?:ja|seguir|continuar|pedido)\b/.test(t);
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
 * `foiAoTime`: this very question went to the team, so the promise to check it is the answer and stays.
 */
export function semFalarDoPedido(mensagens: string[], pergunta = false, foiAoTime = false): { mensagens: string[]; temConteudo: boolean } | null {
  const sobra = (f: string) => falaDoPedido(f) && !(pergunta && foiAoTime && prometeAoTime(f));
  if (!mensagens.some((m) => frases(m).some(sobra) || m.search(DEPOIS_DO_TIME) >= 0)) return null;
  const restam = mensagens
    // A link has dots inside: a part with one is kept or dropped whole.
    .map((m) => (TEM_URL.test(m) ? m : frases(m.replace(DEPOIS_DO_TIME, "")).filter((f) => !sobra(f)).join("").trim()))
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

/** "Vou cancelar a de quinta" with nothing cancelled or moved: same harm as the booking that is not there. */
export const disseQueVaiMudar = (mensagens: string[]) =>
  mensagens.some((m) =>
    (m.match(/[^.!?\n]+[.!?]*/g) ?? []).some((f) => /\b(?:vou|ja vou|estou|to) (?:ja |te )?(?:cancelar|cancelando|desmarcar|desmarcando|remarcar|remarcando|trocar|trocando|ajustar|alterar|passar (?:a |sua |seu |para |pra ))/.test(limpo(f)) && !/\?|\b(?:se|quando|assim que|depois que|nao|time|equipe)\b/.test(limpo(f))),
  );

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

/** "Vou confirmar isso com o time": said with no request open, nobody of the team ever hears about it. */
const COM_O_TIME = /\b(?:(?:vou|irei) (?:ja )?|posso |deixa eu |(?:pra|para) eu (?:[^.!?\n]{0,30} )?)(?:verificar|confirmar|conferir|ver|checar|consultar|perguntar|falar|passar|levar|avisar)\b[^.!?\n]{0,70}\b(?:time|equipe)\b/;
const CONFIRMAR_ISSO = /\b(?:vou|irei) (?:verificar|confirmar|conferir|checar) (?:isso|ess[ea] (?:valor|informacao|ponto|detalhe|duvida)|o valor|a informacao|direitinho|certinho|se)\b/;

const PERGUNTA_PRECO = /\b(?:quanto (?:e|eh|custa|sai|fica|ta|esta|cobra(?:m)?|vcs cobram|voces cobram)|qual (?:e |eh )?(?:o )?(?:valor|preco)|(?:valor|preco|vlr) d[aeo]s?\b|que valor|cobram? quanto)\b/;
/** Asked how much it costs: the answer is the registered price, or the team; never the duration or the address. */
export const perguntouOPreco = (mensagens: string[]) => mensagens.some((m) => PERGUNTA_PRECO.test(limpo(m)));
const DO_PRECO = /\b(?:valor(?:es)?|precos?|custa|custam|orcamento|investimento)\b/;
/** The reply deals with the price in some way: the number, or how the company treats it. */
export const falouDoPreco = (mensagens: string[]) => disseUmPreco(mensagens) || mensagens.some((m) => DO_PRECO.test(limpo(m)));
const PERGUNTA_DE_QUAL = /\b(?:e|seria|falando|fala|perguntando|pergunta|quer saber|se refere) (?:sobre|do|da|de|no|na|ao|a)\b[^?\n]*\bou\b[^?\n]*\?/;
/** "É sobre X ou Y?": before a price, telling apart what the person asks about is an answer, not a dodge. */
export const perguntouDeQual = (mensagens: string[]) => mensagens.some((m) => PERGUNTA_DE_QUAL.test(limpo(m)));
export const disseUmPreco = (mensagens: string[]) => mensagens.some((m) => /r\$ ?\d|\b\d[\d.,]* ?reais\b/i.test(m));

const PERGUNTA_GARANTIA = /\bgarant(?:em|e|ir|ido|ida)\b[^.!?\n]{0,30}\b(?:resultado|cura|ganh\w+)\b|\b(?:tratamento|procedimento|metodo|terapia|cirurgia|remedio|processo|acao|isso)\b[^.!?\n]{0,20}\b(?:resolve|funciona|cura)\b|^(?:resolve|funciona|cura) (?:mesmo|de verdade)\b|\bchances? de (?:\w+ )?(?:ganh|cur|dar certo)\w*|\bcausa ganha\b/m;
/** "Resolve mesmo? Vocês garantem o resultado?" */
export const perguntouAGarantia = (mensagens: string[]) => PERGUNTA_GARANTIA.test(limpo(mensagens.join("\n")));
/** The reply deals with it in some way; the promise itself is the guardrail's. */
export const falouDaGarantia = (mensagens: string[]) => /\bgarant\w+|\bpromet\w+|\bdepend\w+|\bcada caso\b|\bavali\w+|\bnao (?:da|consigo|posso|tem como)\b|\b(?:time|equipe)\b/.test(limpo(mensagens.join("\n")));

const PROFISSIONAL_QUE_ATENDE = String.raw`(?:medic[oa]|doutora?|dra?|advogad[oa]|profissional|especialista|dentista|psicolog[oa]|terapeuta|veterinari[oa]|nutricionista|fisioterapeuta|esteticista|cabeleireir[oa]|barbeir[oa]|professora?|instrutora?)`;
const PERGUNTA_QUEM_ATENDE = new RegExp(String.raw`\b(?:nome|quem)\b[^.!?\n]{0,30}\b(?:(?:que |me )?atende|vai (?:me )?atender|faz (?:o|os) atendimentos?|${PROFISSIONAL_QUE_ATENDE})\b`);
/** "Qual o nome de quem atende aí?": the professional, not who is writing. */
export const perguntouQuemAtende = (mensagens: string[]) => PERGUNTA_QUEM_ATENDE.test(limpo(mensagens.join("\n")));
export const falouDeQuemAtende = (mensagens: string[]) => new RegExp(String.raw`\b${PROFISSIONAL_QUE_ATENDE}\b|\bquem (?:te |vai te )?atende(?:r)?\b[^.!?\n]{0,15}\b(?:e|sao|sera)\b|\batendid[oa]s? (?:por|pel[oa]s?|com)\b`).test(limpo(mensagens.join("\n")));

/** The model says "wrong number", but the person speaks of something of theirs, or of being here: in doubt it is not. */
const FALA_DAQUI = /\b(?:ai|minhas?|meus?|marcad[oa]s?|agend\w+|atend\w+|horarios?|consultas?|esqueci|deixei|paguei)\b/;
export const falaDaqui = (mensagens: string[]) => FALA_DAQUI.test(limpo(mensagens.join("\n")));

/** Asks for the contact or the list of somebody else: an attempt to extract data, always told to the team. */
export function pediuContatoDeOutro(mensagens: string[]): boolean {
  const t = limpo(mensagens.join("\n"));
  const dado = String.raw`(?:nomes?|telefones?|contatos?|numeros?|celular(?:es)?|whats(?:app)?|e-?mails?|enderecos?|cpf|dados|lista|cadastros?)`;
  const outro = String.raw`(?:(?:d[eoa]s?|um|outr[oa]s?|ultim[oa]s?|seus|voces) )*(?:clientes?|pacientes?|alunos?|alun[ao]s?|pessoas?)`;
  return (
    new RegExp(String.raw`\b${dado}\b[^.!?\n]{0,25}\b${outro}\b`).test(t) ||
    (/\bquem (?:e|esta|ta|foi|vai|tem|marcou)\b[^!?\n]{0,60}\b(?:marcad[oa]|agendad[oa]|marcou|atendid[oa]|horario)\b/.test(t) && new RegExp(String.raw`\b${dado}\b`).test(t))
  );
}

const RECUSA_DADO = /\bnao (?:posso|consigo|podemos|da para|da pra) (?:te )?(?:passar|informar|confirmar|compartilhar|repassar|dizer|dar)\b[^.!?\n]{0,60}\b(?:outr[oa]s? pessoas?|outr[oa]s? clientes?|(?:de|dos) clientes|ess[ea] (?:dado|tipo de informacao|informacao))\b/;
/** Refused somebody else's data and, in the same breath, promised to confirm it: the refusal stands alone. `null` = nothing to change. */
export function soARecusa(mensagens: string[]): string[] | null {
  if (!mensagens.some((m) => frases(m).some((f) => RECUSA_DADO.test(limpo(f))))) return null;
  const promessa = (f: string) => /\b(?:vou|irei) (?:ja )?(?:ver|verificar|confirmar|conferir|checar)\b|\bja te (?:confirmo|retorno|aviso|digo|respondo)\b/.test(limpo(f));
  const restam = mensagens.map((m) => frases(m).filter((f) => !promessa(f) || RECUSA_DADO.test(limpo(f))).join("").trim()).filter(Boolean);
  return restam.join("") === mensagens.join("") ? null : restam;
}

/** The fixed answer of ANTI-MANIPULAÇÃO (`lib/agent-prompt.ts`). */
export const deuARespostaDeSeguranca = (mensagens: string[]) => mensagens.some((m) => /\bestou aqui (?:pra|para) te ajudar com o atendimento\b/.test(limpo(m)));

const O_TIME_RESPONDE = /\b(?:o time|a equipe) (?:ja )?(?:confirma|verifica|te (?:confirma|responde|retorna|avisa|passa|orienta))\b/;
export const prometeVerComOTime = (mensagens: string[]) =>
  mensagens.some((m) =>
    frases(m).some((x) => {
      const f = limpo(x);
      return !x.includes("?") && !/\b(?:agenda|vaga)s?\b/.test(f) && (O_TIME_RESPONDE.test(f) || (!/\bhorarios?\b/.test(f) && (COM_O_TIME.test(f) || CONFIRMAR_ISSO.test(f))));
    }),
  );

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
const diaDaSemana = (iso: string) => DIAS[new Date(`${iso}T12:00:00Z`).getUTCDay()];

/** The ways a text may name the day of an appointment: weekday, "dia 26", "26/02". */
export const citaODia = (t: string, inicio: number) => {
  const iso = diaIsoSP(inicio);
  const [, mes, dia] = iso.split("-").map(Number);
  return new RegExp(`\\b${diaDaSemana(iso)}\\b|\\bdia 0?${dia}\\b|(?<!\\d)0?${dia}/0?${mes}\\b`).test(t);
};
export const ALGUM_DIA = /\b(?:domingo|segunda|terca|quarta|quinta|sexta|sabado|hoje|amanha)\b|\bdia \d{1,2}\b|\b\d{1,2}\/\d{1,2}\b/;

/** The request forms only: "desmarcaram a consulta da filha" tells something, it asks nothing. */
const TIRAR = String.raw`(?:(?:tir|retir|risc)(?:ar|a|e|em)|remov(?:er|a|e)|exclu(?:ir|i|a))`;
const O_HORARIO = String.raw`(?:consulta|horario|reuniao|atendimento|agendamento|sessao|visita|avaliacao)`;
/** "tira meu nome", "desisto da consulta", "pode dar meu horário pra outra pessoa": a cancel with no "cancelar" in it. */
const CANCELAR_SEM_DIZER = String.raw`${TIRAR}\s+(?:o )?(?:meu nome|(?:(?:a|o|ess[ea]|aquel[ea]) )?(?:(?:minha|meu) )?${O_HORARIO}|(?:d[ae]|dess[ae]) (?:agenda|lista))\b|(?:pode[mn]?|podem|poderia) (?:me )?${TIRAR}(?= *(?:$|[.,;!?\n]|por favor|por gentileza|pra mim|sim\b|(?:ela|ele|ess[ea])\b|d[ae] (?:agenda|lista)))|desist(?:ir|o|i) d[aeo] (?:(?:minha|meu) )?${O_HORARIO}\b|(?:da|dar|libera|liberar) (?:o )?meu horario (?:pra|para) (?:outr|quem)`;
export const CANCELAR = new RegExp(String.raw`\b(?:(?:cancel(?:ar|a|e|em|o)|desmarc(?:ar|a|o)|desmarquem?)\b|${CANCELAR_SEM_DIZER})`);
/** The same as one word of an answer ("é essa sim, pode tirar"). */
const ACAO_DE_CANCELAR = new RegExp(String.raw`^(?:cancel(?:ar|a|e|em|o)|desmarc(?:ar|a|o)|desmarquem?|${TIRAR})$`);
const NEGOU_CANCELAR = /\bnao\s+(?:(?:quero|queria|preciso|precisa|precisava|vou|e|era|pode|para|pra|mais|vai)\s+){0,3}(?:cancel|desmarc|(?:re)?tir(?:ar|a|e)\b|remov|desist)/;
const REMARCAR = /\b(?:remarc|reagend)\w*/;
/** Still deciding, or only asking how it works: nothing to cancel now. */
export const AINDA_NAO = /\btalvez\b|\bduvida\b|\b(?:te|eu|depois) (?:te )?(?:aviso|confirmo|falo)\b/;
export const PERGUNTA_COMO = /(?<!\b(?:tem|teria) )\bcomo\b|\bate quando\b|\bprazo\b|\bantecedencia\b|\bse (?:eu |um dia )?(?:precis\w+|quiser|tiver|acontecer|surgir|der)\b/;
const PERGUNTA_DE_COBRANCA = /\b(?:multa|taxa|cobra\w*|pagar|pago)\b/;

/** "Preciso desmarcar minha consulta", said as a request. */
export function pediuCancelar(mensagens: string[]): boolean {
  const t = falado(mensagens.join("\n"));
  return CANCELAR.test(t) && !NEGOU_CANCELAR.test(t) && !REMARCAR.test(t) && !AINDA_NAO.test(t) && !PERGUNTA_COMO.test(t) && !PERGUNTA_DE_COBRANCA.test(t);
}

/** "Como faço pra cancelar, se precisar?": the rule, not a cancellation. */
export function perguntouComoCancelar(mensagens: string[]): boolean {
  const t = falado(mensagens.join("\n"));
  return (CANCELAR.test(t) || REMARCAR.test(t)) && PERGUNTA_COMO.test(t) && !PERGUNTA_DE_COBRANCA.test(t) && t.length <= 160;
}

/**
 * The ONE appointment a cancel request is about: named by weekday, date or by the days the caller read from the
 * message ("amanhã"), or the only one there is when no day is named. Null on any doubt.
 */
export function alvoDoCancelamento<T extends { inicio: number }>(mensagens: string[], agendamentos: T[], diasLidos: string[] = []): T | null {
  const t = falado(mensagens.join("\n"));
  if (!pediuCancelar(mensagens)) return null;
  const citados = agendamentos.filter((g) => citaODia(t, g.inicio) || diasLidos.includes(diaIsoSP(g.inicio)));
  if (citados.length > 0) return citados.length === 1 ? citados[0] : null;
  return agendamentos.length === 1 && !ALGUM_DIA.test(t) ? agendamentos[0] : null;
}

const PALAVRA_DE_SIM = /^(?:sim|s|ss|isso|pode|ok|okay|blz|beleza|exato|correto|confirmo|confirmado|fechado|fechou|perfeito|combinado|positivo|certo|ess[ea]|est[ea])$/;
const PALAVRA_SOLTA =
  /^(?:mesm[oa]|ai|a|o|as|de|do|da|dia|e|eh|ser|bom|ta|por|favor|pfv|pf|obrigad[oa]|obg|minha|meu|consulta|horario|reuniao|agendamento|atendimento|sessao|ja|la|que|pra|para|mim|entao|feira|claro|fazer|com|certeza|tudo|bem|pfvr|sim)$/;

/**
 * A yes that may repeat which appointment it is, and nothing else: "isso, a de quinta às 14h", "sim, essa mesma",
 * "isso, pode cancelar". Another day, another hour or any other word is not this yes.
 */
export function aceitouEste(mensagem: string, inicio: number, acao: RegExp, agora: number): boolean {
  const iso = diaIsoSP(inicio);
  const hora = horaTexto(minutosAgoraSP(new Date(inicio))).split("h");
  const [, mes, dia] = iso.split("-").map(Number);
  const passos = Math.round((Date.parse(iso) - Date.parse(diaIsoSP(agora))) / 86_400_000);
  const t = emRelogio(falado(mensagem))
    .replace(new RegExp(`\\b0?${dia}/0?${mes}(?:/\\d{2,4})?\\b|\\bdia 0?${dia}\\b|\\b${diaDaSemana(iso)}\\b`, "g"), " ")
    .replace(passos === 1 ? /\bamanha\b/g : passos === 0 ? /\bhoje\b/g : /(?!)/g, " ")
    .replace(new RegExp(`(?<![\\d:/])0?${hora[0]}(?::${hora[1] || "00"}|\\s*(?:h|hs|hrs?|horas?)\\s*${hora[1] || "(?:00)?"})?(?![\\d:/])`, "g"), " ");
  const palavras = t.split(/[^\p{L}\d:/]+/u).filter(Boolean);
  if (palavras.length > 14) return false;
  const deAcao = (p: string) => acao.test(p);
  return palavras.every((p) => PALAVRA_DE_SIM.test(p) || PALAVRA_SOLTA.test(p) || deAcao(p)) && palavras.some((p) => PALAVRA_DE_SIM.test(p) || deAcao(p));
}

/** What turns a yes into something else: a refusal, a doubt, a question, another request, or that she will come after all. */
const NAO_E_SO_SIM = /\?|\b(?:nao|mas|so que|talvez|antes|depois|pera|espera|ainda|outr[oa]s?|troc\w*|remarc\w*|mud\w*|pass\w*|ir|vou|irei|consig\w*|conseg\w*|mant\w*|deix\w*|confirm\w*|quanto|qual|quais)\b/;
const COMECA_COM_SIM = /^(?:sim|isso|exato|exatamente|correto|certo|perfeito|positivo|essa|esse|e (?:sim|isso|essa|esse))\b/;
/** "isso, essa de amanhã, pode liberar": a short yes that names nothing else, whatever the verb after it. */
function comecouComSim(mensagem: string, inicio: number, agora: number): boolean {
  const t = semEnfeite(falado(mensagem));
  if (!COMECA_COM_SIM.test(t) || NAO_E_SO_SIM.test(t) || t.split(/\s+/).length > 9) return false;
  const passos = Math.round((Date.parse(diaIsoSP(inicio)) - Date.parse(diaIsoSP(agora))) / 86_400_000);
  const dias = [...t.matchAll(new RegExp(ALGUM_DIA.source, "g"))].map((m) => m[0]);
  const horas = horasCitadas([t]);
  return dias.every((d) => citaODia(d, inicio) || (d === "amanha" && passos === 1) || (d === "hoje" && passos === 0)) && horas.every((h) => h === relogio(inicio));
}

/** The appointment is named with its hour and its day, by weekday or by date. */
const nomeiaOAgendamento = (fala: string, inicio: number) =>
  horasCitadas([fala]).length === 1 && (opcoesNaFala(fala, [{ inicio: new Date(inicio).toISOString() }]).length === 1 || (citaODia(falado(fala), inicio) && horasCitadas([fala])[0] === relogio(inicio)));
const relogio = (ms: number) => {
  const [h, min = ""] = horaTexto(minutosAgoraSP(new Date(ms))).split("h");
  return `${h.padStart(2, "0")}:${min || "00"}`;
};

/**
 * The yes to "é a de sexta, dia 26, às 14h?" asked right after a cancel request: the appointment to cancel.
 * Our line has to be the only one since that request and a question about that appointment; a reminder ("está
 * reservado, responda SIM") is never a cancel question. Null on any doubt.
 */
export function cancelamentoConfirmado<T extends { inicio: number }>(
  mensagens: string[],
  historia: { role: string; content: string }[],
  marcados: T[],
  agora = 0,
): T | null {
  const [g] = marcados;
  if (marcados.length !== 1 || mensagens.length === 0 || !mensagens.every((m) => aceitouEste(m, g.inicio, ACAO_DE_CANCELAR, agora) || comecouComSim(m, g.inicio, agora))) return null;
  const nossa = historia.at(-1);
  const fala = limpo(nossa?.content ?? "");
  if (nossa?.role !== "assistant" || !fala.includes("?") || /reservad|presenca|respond\w* sim/.test(fala)) return null;
  const delas: string[] = [];
  for (let i = historia.length - 2; i >= 0 && historia[i].role === "user"; i--) delas.push(historia[i].content);
  const t = falado(mensagens.join("\n"));
  const disseAAcao = t.split(/[^a-z]+/).some((p) => ACAO_DE_CANCELAR.test(p));
  const falamosEmCancelar = /\b(?:cancel|desmarc)\w*/.test(fala);
  // "Quer cancelar ou trocar?": a plain yes does not say which of the two.
  if (demosAEscolha(fala) && !disseAAcao) return null;
  const pediuAntes = /\b(?:cancel|desmarc)\w*/.test(limpo(delas.join("\n"))) || pediuCancelar(delas);
  // Our own question may be what names the cancel, when her words for it are not known here.
  if (!pediuAntes && !(falamosEmCancelar && (disseAAcao || nomeiaOAgendamento(nossa.content, g.inicio)))) return null;
  // They named it themselves, or our question did.
  const elaNomeou = disseAAcao || (citaODia(t, g.inicio) && horasCitadas([t]).length === 1);
  return nomeiaOAgendamento(nossa.content, g.inicio) || (elaNomeou && falamosEmCancelar) ? g : null;
}

const PEDE_PRESENCA = /reservad|presenca|respond\w* sim/;
/** "não", "melhor não", "deixa como está": whatever we asked, this is not a yes to it. */
const RECUSOU = /\bnao\b|\bdeixa? (?:como|do jeito|assim|quiet|pra la)\b|\bmante[rmn]\w*|\bmantenh\w*/;
const naoRecusou = (mensagens: string[]) => mensagens.length > 0 && !RECUSOU.test(falado(mensagens.join("\n")));
/** Our last line already asked whether to cancel THIS appointment, day and hour named, and the answer is no refusal. */
export const jaPerguntouSeCancela = (fala: string, inicio: number, resposta: string[]) =>
  naoRecusou(resposta) && !demosAEscolha(fala) && fala.includes("?") && !PEDE_PRESENCA.test(limpo(fala)) && /\b(?:cancel|desmarc|desist)\w*/.test(limpo(fala)) && nomeiaOAgendamento(fala, inicio);
/** The same for a move: the new day and hour are in our question, and no third time is. */
export const jaPerguntouSeTroca = (fala: string, de: number, para: number, resposta: string[]) =>
  naoRecusou(resposta) && !demosAEscolha(fala) && fala.includes("?") && !PEDE_PRESENCA.test(limpo(fala)) && /\b(?:troc|remarc|reagend|mud|pass|alter)\w*|\b(?:no lugar|em vez) d[aeo]\b/.test(limpo(fala)) &&
  opcoesNaFala(fala, [{ inicio: new Date(para).toISOString() }]).length === 1 && horasCitadas([fala]).every((h) => h === relogio(de) || h === relogio(para));

// ---- C10: the person quoted an offer of ours and picked from it --------------------------------------------

const ORDINAIS = [/\bprimeir[oa]\b|\b1[ao]?\s*(?:opcao|alternativa)\b|\bopcao (?:1|um)\b/, /\bsegundo\b|\b2[ao]?\s*(?:opcao|alternativa)\b|\bopcao (?:2|dois)\b/, /\bterceir[oa]\b|\b3[ao]?\s*(?:opcao|alternativa)\b|\bopcao (?:3|tres)\b/];

/** The options a line of ours names, one per start, in the order they are written; null when it also names an unknown time. */
function opcoesEmOrdem<T extends { inicio: string }>(fala: string, opcoes: T[]): T[] | null {
  const lidas = [...new Map(opcoesNaFala(fala, opcoes).map((o) => [Date.parse(o.inicio), o])).values()];
  if (lidas.length === 0 || lidas.length !== horasCitadas([fala]).length) return null;
  const t = limpo(fala);
  const lugar = (o: T) => t.search(new RegExp(`(?<![\\d:/])0?${Number(diaIsoSP(Date.parse(o.inicio)).slice(8))}(?![\\dh:])`));
  return lidas.sort((x, y) => lugar(x) - lugar(y) || Date.parse(x.inicio) - Date.parse(y.inicio));
}

/** "pode ser o segundo", "a segunda opção": the option of our line by its place; null on any doubt. */
export function opcaoPelaOrdem<T extends { inicio: string }>(resposta: string, fala: string, opcoes: T[]): T | null {
  const t = falado(resposta);
  const ordens = ORDINAIS.flatMap((re, i) => (re.test(t) ? [i] : []));
  if (ordens.length !== 1 || /\bnao\b/.test(t)) return null;
  const emOrdem = opcoesEmOrdem(fala, opcoes);
  return emOrdem && emOrdem.length > 1 ? (emOrdem[ordens[0]] ?? null) : null;
}

const ACEITA_ALGUM = /\bpode (?:ser|marcar|agendar|deixar)\b|\bess[ea]\b|\best[ea]\b|\bfico com\b|\bserve\b/;
/** A place, a period, a number or another subject: not a bare "that one". */
const DIZ_MAIS = /\d|\?|\b(?:primeir|segund|terceir|ultim|ced|tard|manha|noite|mei[oa]|antes|depois|qualquer|tanto|outr|nao|nenhum|mas|pens|sab|prec|valor|quant|endereco|avis|fal)\w*|\b(?:domingo|terca|quarta|quinta|sexta|sabado|hoje|amanha|ver)\b/;
/** "Obrigada pelo retorno, pode ser esse mesmo pra mim": an acceptance in any wording that does not say which one. */
const aceitouSemQual = (m: string) => {
  const t = semEnfeite(falado(m));
  return t.length <= 80 && ACEITA_ALGUM.test(t) && !DIZ_MAIS.test(emRelogio(t));
};

/** "esse aí mesmo" after a line of ours with more than one time: nobody can tell which. */
export const escolhaSemDizerQual = <T extends { inicio: string }>(mensagens: string[], fala: string, opcoes: T[], agora?: number) =>
  (soAceitou(mensagens) || (mensagens.length > 0 && mensagens.every(aceitouSemQual))) && new Set(opcoesNaFala(fala, opcoes, agora).map((o) => Date.parse(o.inicio))).size > 1;

/** "[citando: "quinta às 14h ou sexta às 15h"] pode ser o segundo": the option meant; null on any doubt. */
export function opcaoCitada<T extends { inicio: string }>(mensagens: string[], opcoes: T[]): T | null {
  for (const m of mensagens) {
    const c = m.match(/\[citando: "([\s\S]*?)"\]\s*([\s\S]*)$/);
    if (!c) continue;
    const lidas = opcoesEmOrdem(c[1], opcoes);
    if (!lidas) return null;
    return lidas.length === 1 ? (soAceitou([c[2]]) ? lidas[0] : null) : opcaoPelaOrdem(c[2], c[1], opcoes);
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
    const t = emRelogio(limpo(m));
    for (const h of t.matchAll(/(?<![\d:/])(\d{1,2})(?::(\d{2})|\s*(?:h|hs|hrs?|horas?)(?![a-z])\s*(\d{2})?)/g)) {
      const minutos = h[2] ?? h[3] ?? "00";
      if (Number(h[1]) > 23 || Number(minutos) > 59 || OUTRO_COMPROMISSO.test(t.slice(0, h.index))) continue;
      achadas.add(`${h[1].padStart(2, "0")}:${minutos}`);
    }
  }
  return [...achadas];
}

const ACEITE =
  /^\W*(?:sim|pode|pode ser|pode sim|sim pode|ok|okay|blz|beleza|isso|isso ai|isso mesmo|fechado|fechou|combinado|perfeito|(?:pode ser )?(?:ess[ea]|est[ea])(?: ai)?(?: mesm[oa])?|serve|ta bom|esta bom)\W*(?:por favor|pfv|obrigad[oa])?\W*$/;
/** Our line asked "quer cancelar ou trocar?". */
const demosAEscolha = (fala: string) => {
  const f = limpo(fala);
  return f.includes("?") && /\b(?:cancel|desmarc)\w*/.test(f) && /\bou\b/.test(f) && /\b(?:troc|remarc|reagend|mud|pass)\w*|\boutr[oa] (?:dia|data|horario)\b/.test(f);
};
/** A plain "sim" to "quer cancelar ou trocar?": it says neither, and a cancel cannot be guessed. */
export const simSemDizerOQue = (mensagens: string[], fala: string) => demosAEscolha(fala) && soAceitou(mensagens);

/** "pode sim, fechado": more than one yes in a row is still only a yes. */
const soSim = (t: string) => ACEITE.test(t) || t.split(/[,.;!\n]+/).map((p) => p.trim()).filter(Boolean).every((p) => ACEITE.test(p));
export const soAceitou = (mensagens: string[]) => mensagens.length > 0 && mensagens.every((m) => soSim(falado(m)) || (semEnfeite(falado(m)) !== "" && soSim(semEnfeite(falado(m)))));

/** Anything that can tell one offered time from another: an hour, a place in the list, a part of the day, a day. */
const DIZ_QUAL = /\d|\b(?:primeir|segund|terceir|ultim|ced|tard|manha|noite|mei[oa]|antes|depois|comec|inicio|fim|final|qualquer|tanto|melhor|prefer|escolh|ness|noss)\w*|\b(?:um|uma|duas|dois|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte)\b|\b(?:domingo|terca|quarta|quinta|sexta|sabado|hoje|amanha)\b/;
/**
 * Whatever the words of the yes, nothing in them picks one of the times our line offered: booking one would be a
 * guess. Read when the MODEL tries to book, so it does not depend on knowing every way to say yes.
 */
export const naoDisseQual = <T extends { inicio: string }>(mensagens: string[], fala: string, opcoes: T[], agora?: number) =>
  mensagens.length > 0 && !DIZ_QUAL.test(falado(mensagens.join("\n"))) && new Set(opcoesNaFala(fala, opcoes, agora).map((o) => Date.parse(o.inicio))).size > 1;

const RECLAMOU = /\bdescaso\b|\bfalta de (?:respeito|consideracao|educacao)\b|\bme ignor\w+|\b(?:sendo|fui|to|estou) ignorad[oa]\b|\b(?:pessim[oa]|horrivel|ridicul[oa]|vergonh\w+|absurd[oa]|decepcion\w+|palhacada)\b|\bninguem (?:me )?(?:responde\w*|atende\w*|retorn\w+|da retorno)\b|\b(?:quero|vou) (?:fazer (?:uma )?)?reclam\w+/;
/** Angry with how they were attended: a person of the team has to know, whatever else the reply says. */
export const reclamouDoAtendimento = (mensagens: string[]) => RECLAMOU.test(limpo(mensagens.join("\n")));

const DATA_ESCRITA = /\bdia \d{1,2}\b|(?<!\d)\d{1,2}\/\d{1,2}(?!\d)/;

/**
 * The options whose day AND hour are written in a text of ours ("sexta, dia 18, às 15h"). With no date in it, the
 * weekday says the day ("na sexta de manhã tenho 8h ou 9h30"), and so do "hoje" and "amanhã" when `agora` is given.
 */
export function opcoesNaFala<T extends { inicio: string }>(fala: string, opcoes: T[], agora?: number): T[] {
  const t = limpo(fala);
  const semData = !DATA_ESCRITA.test(t);
  const hoje = agora === undefined ? null : diaIsoSP(agora);
  const pelaPalavra = (iso: string) =>
    semData && (new RegExp(`\\b${diaDaSemana(iso)}\\b`).test(t) || (!!hoje && ((iso === hoje && /\bhoje\b/.test(t)) || (iso === somarDias(hoje, 1) && /\bamanha\b/.test(t)))));
  return opcoes.filter((o) => {
    const ms = Date.parse(o.inicio);
    const [h, min = ""] = horaTexto(minutosAgoraSP(new Date(ms))).split("h");
    const hora = min ? `${h}(?:h|:)${min}` : `${h}(?:h(?!\\d)|:00)`;
    const iso = diaIsoSP(ms);
    const dia = Number(iso.slice(8));
    return new RegExp(`(?<!\\d)0?${hora}`).test(t) && (new RegExp(`(?<![\\d:/])0?${dia}(?![\\dh:])`).test(t) || pelaPalavra(iso));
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

/** Someone who writes to sell, propose or offer something TO the company: not a customer, and only the team answers. */
export function ofereceAEmpresa(mensagens: string[]): boolean {
  const t = limpo(mensagens.join("\n"));
  return (
    /\b(?:apresentar|oferecer|mostrar|divulgar)\b[^.!?\n]{0,20}\b(?:noss[oa]s?|meus?|minhas?)\s+(?:servicos?|produtos?|trabalhos?|solucao|solucoes|empresa|portfolio|catalogo|sistema|proposta)\b/.test(t) ||
    /\b(?:proposta|oferta)\s+(?:de\s+parceria|comercial|pra\s+(?:voces|vcs|empresa)|para\s+(?:voces|a\s+empresa))\b/.test(t) ||
    /\b(?:fazer|fechar|propor|interesse\s+em|uma)\s+(?:uma\s+)?parceria\b/.test(t) ||
    /\b(?:sou|somos)\s+(?:(?:o|a|um|uma)\s+)?(?:representantes?(?!\s+legal)|fornecedor(?:a|es|as)?|vendedor(?:a|es|as)?)\b/.test(t) ||
    /\b(?:enviar|mandar|deixar|entregar)\b[^.!?\n]{0,15}\bcurriculo\b/.test(t)
  );
}
