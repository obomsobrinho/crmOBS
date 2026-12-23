// How people write on WhatsApp, turned into the words the date and time readers know: "hj" is "hoje", "qui" is
// "quinta", "3 da tarde" is "15:00" (attendance test of 2026-12-22, rows 7, 22 and 77). Pure: no clock, no I/O.
// Only the core uses it; the current engine keeps its own readers (`lib/agenda.ts`).

export const limpo = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const ABREVIACOES: [RegExp, string][] = [
  [/\bhj\b/g, "hoje"],
  [/\b(?:amanh|amnha|amnh|amanhaa+)\b/g, "amanha"],
  [/\bseg\b(?!\w)/g, "segunda"],
  [/\bqua\b/g, "quarta"],
  [/\bqui\b/g, "quinta"],
  [/\bsex\b/g, "sexta"],
  [/\bsab\b/g, "sabado"],
  [/\bq\b/g, "que"],
  // "n posso quinta" is a refusal; "apto n 12" is a number.
  [/\bn\b(?!\s*[\dº°.])/g, "nao"],
  [/\bdps\b/g, "depois"],
  [/\bmsm\b/g, "mesmo"],
  [/\b(?:qlqr|qlq|qualquer um)\b/g, "qualquer"],
  // "a segunda opção" is a place in the list, never Monday.
  [/\bprimeira (?=opcao|alternativa|hora\b)/g, "1a "],
  [/\bsegunda (?=opcao|alternativa|hora\b)/g, "2a "],
  [/\bterceira (?=opcao|alternativa|hora\b)/g, "3a "],
  // "já é a quarta mensagem", "pela segunda vez": a count, never a weekday.
  [/\b(segunda|terceira|quarta|quinta|sexta) (?=(?:mensagem|vez|tentativa|ligacao|via|parcela|pessoa|semana|sessao)\b)/g, "outra "],
  // "amanhã cedo" is the morning; "o mais cedo" is not a period.
  [/(?<!\bmais |\bmuito |\btao )\bced(?:o|inho)\b/g, "de manha"],
];

const ate19 = { tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
const NUMEROS: Record<string, number> = { "vinte e uma": 21, "vinte e duas": 22, "vinte e tres": 23, uma: 1, duas: 2, ...ate19, vinte: 20 };
const nomesDe = (n: Record<string, number>) => Object.keys(n).join("|");

/** The days of the month by name, the longer names first: "vinte e seis" before "vinte". */
const DIAS_DO_MES: Record<string, number> = {
  ...Object.fromEntries(Object.entries({ um: 1, dois: 2, ...ate19 }).filter(([, n]) => n < 10).map(([nome, n]) => [`vinte e ${nome}`, 20 + n])),
  "trinta e um": 31, trinta: 30, vinte: 20, primeiro: 1, um: 1, dois: 2, ...ate19,
};
const MESES = "janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro";
const DIA_POR_EXTENSO = new RegExp(String.raw`(?<!\bbo[am] )\bdia (${nomesDe(DIAS_DO_MES)})\b|\b(${nomesDe(DIAS_DO_MES)})(?= de (?:${MESES})\b)`, "g");

/** Lower case, no accents, the usual abbreviations and the day of the month written out ("dia vinte e seis" is "dia 26"). */
export const falado = (texto: string) =>
  ABREVIACOES.reduce((t, [re, por]) => t.replace(re, por), limpo(texto)).replace(DIA_POR_EXTENSO, (_, d?: string, m?: string) => (d ? `dia ${DIAS_DO_MES[d]}` : String(DIAS_DO_MES[m!])));

const POR_EXTENSO = new RegExp(String.raw`\b(${nomesDe(NUMEROS)})(?=\s+(?:horas?\b|e meia\b|(?:da|de) (?:manha|tarde|noite)\b))`, "g");
const MARCA = String.raw`(?:h|hs|hrs?|horas?)`;
/** What comes before an hour: "às onze", "pras dez", "lá pelas nove". */
const ANTES_DA_HORA = String.raw`(?:as|pras|das|umas|pelas)`;
const MINUTOS: Record<string, number> = { "quarenta e cinco": 45, "vinte e cinco": 25, "cinquenta e cinco": 55, "trinta e cinco": 35, cinco: 5, dez: 10, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50 };
const HORA_E_MINUTOS = new RegExp(String.raw`\b(${ANTES_DA_HORA}\s+)?(${nomesDe(NUMEROS)}|\d{1,2})(\s*${MARCA})?\s+e\s+(${nomesDe(MINUTOS)}|\d{2})\b(\s+minutos?\b)?(?!\s*${MARCA}\b)`, "g");
/** "quinze pras onze" is 10:45; "das quinze pras dezesseis" is a change of hour. */
const FALTAM = new RegExp(String.raw`(?<!\b(?:as|das|de) )\b(cinco|dez|quinze|vinte) (?:pras?|para as?|pra as?) (${nomesDe(NUMEROS)}|\d{1,2})\b(?:\s*${MARCA}\b)?`, "g");
/** The hour alone after "às". A plural noun after it is a count: "as duas opções", "umas três pessoas". */
const SO_A_HORA = new RegExp(String.raw`\b(${ANTES_DA_HORA})\s+(${nomesDe(NUMEROS)})\b(?!\s+(?:mil\b|(?!(?:horas|voces|vcs|mas|mais|as|pras|das|nos|depois)\b)\w+s\b))`, "g");
const numeroDe = (t: string) => NUMEROS[t] ?? Number(t);
const doisDigitos = (n: number) => String(n).padStart(2, "0");

/** Spoken clock times in clock form, over an already clean text: "3 da tarde" is "15:00", "14 e meia" is "14:30". */
export function emRelogio(t: string): string {
  return t
    .replace(/\bmeio[ -]dia e meia\b/g, "12:30")
    .replace(/\bmeio[ -]dia\b/g, "12:00")
    .replace(FALTAM, (_, min: string, h: string) => `${(numeroDe(h) + 23) % 24}:${60 - MINUTOS[min]}`)
    .replace(HORA_E_MINUTOS, (tudo, antes: string | undefined, h: string, marca: string | undefined, min: string, minutos: string | undefined) => {
      const m = MINUTOS[min] ?? Number(min);
      // "dez e quinze" alone may be anything: it takes "às", "horas" or "minutos".
      return (antes || marca || minutos) && numeroDe(h) <= 23 && m <= 59 ? `${antes ?? ""}${numeroDe(h)}:${doisDigitos(m)}` : tudo;
    })
    .replace(POR_EXTENSO, (_, n: string) => String(NUMEROS[n]))
    .replace(SO_A_HORA, (_, antes: string, h: string) => `${antes} ${NUMEROS[h]}:00`)
    .replace(new RegExp(String.raw`(?<![\d:/])(\d{1,2})\s*${MARCA}?\s+e\s+meia\b`, "g"), "$1:30")
    .replace(
      // With no "h" only "da" counts: "terça 10 de manhã" may be the 10th.
      new RegExp(String.raw`(?<![\d:/]|\bdia )(\d{1,2})(?::(\d{2})\s+d[ae]|\s*${MARCA}\s*(\d{2})?\s+d[ae]|\s+da)\s+(manha|tarde|noite)\b`, "g"),
      (tudo, h: string, m1: string | undefined, m2: string | undefined, periodo: string) => {
        const n = Number(h);
        if (n > 23) return tudo;
        const hora = periodo !== "manha" && n >= 1 && n < 12 ? n + 12 : n;
        return `${hora}:${m1 ?? m2 ?? "00"}`;
      },
    );
}

const COMECO = /^(?:(?:oi+|ola|opa|bom dia|boa tarde|boa noite|tudo bem|tudo bom|ah+|ai|e|eh|entao|tipo(?: assim)?|olha|bom|ta|hum+|ne|meu caro|minha cara|car[oa]|querid[oa]|amig[oa]|moc[oa]|(?:muito |muitissimo )?obrigad[oa](?: (?:pelo|pela|por) [a-z]+)?|valeu)(?![a-z])[\s,.!?]*)+/;
const FIM = /(?:[\s,.!]*(?<![a-z])(?:por favor|por gentileza|pfvr?|pf|se possivel|se puder|ne|sabe|ta|viu|hein|(?:muito )?obrigad[oa]))+[\s.!?]*$/;
/** What is said around an answer ("Bom dia, muito obrigada. ... por gentileza", "tipo ... né"), taken away from a clean text. */
export const semEnfeite = (t: string) => t.trim().replace(COMECO, "").replace(FIM, "").trim();

/** What may come after an hour said with no "h": "quinze fica bom", "3 pra mim". A noun makes it a count: "uma conversa", "3 lojas". */
const DEPOIS_DA_HORA = String.raw`(?=\s*(?:$|[^\sa-z\d/]|(?:em ponto|mesmo|entao|ta|fica|ficou|pode|serve|da|do|seria|e|eh|ok|blz|beleza|por|pra|para|ne|tambem|melhor|sim|ou|no|na|nao)\b))`;
/** The hour said with no clock mark, as a word or a number ("lá pelas quinze", "pode ser 3"), 12-hour form included. */
export function horaSolta(t: string, hora: number): boolean {
  const nomes = Object.entries(NUMEROS).flatMap(([nome, n]) => (n === hora || n === hora - 12 ? [nome === "uma" ? String.raw`(?<!\b(?:mais|nem|so|cada) )uma` : nome] : []));
  const numero = `(?:${[...nomes, `0?${hora}`, `0?${hora % 12 || 12}`].join("|")})`;
  return new RegExp(String.raw`(?<![\w/:])${numero}${DEPOIS_DA_HORA}`).test(t) || new RegExp(String.raw`\b${ANTES_DA_HORA} ${numero}(?![\w/:])`).test(t);
}
