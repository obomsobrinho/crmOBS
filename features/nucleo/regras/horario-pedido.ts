// The day and time a customer named in a batch (spec 8.1, 10.1, D19; owner decision of 2026-12-16 on C06).
// Day AND an exact time ("segunda às 13h", "amanhã umas 14h"): the core books it by code. Day only: it offers
// the periods that have free slots, or the slots of the period named. Anything else (a range, two times, a
// negation, a time with no day in the same message) is `nenhum` and the model decides as before. Relative
// words count from the WRITTEN time of the message (`datas-relativas.ts`), never from the clock of the run.
// Pure: no clock, no I/O.
import type { PeriodoDaAgenda } from "../../../lib/agenda";
import { diaIsoSP, inicioDoDiaSP, somarDias } from "../../../lib/fuso";
import { dataDaMensagem } from "./datas-relativas";
import { emRelogio, falado, semEnfeite } from "./falado";

export type MensagemEscrita = { texto: string; em: number | null };

export type HorarioPedido =
  | { tipo: "dia_e_hora"; dia: string; inicio: number }
  | { tipo: "so_dia"; dia: string; periodo?: PeriodoDaAgenda }
  /** The weekday and the date written together are not the same day: `dia` is the date, `outro` the weekday. */
  | { tipo: "nao_bate"; dia: string; outro: string }
  | { tipo: "nenhum" };

const NENHUM: HorarioPedido = { tipo: "nenhum" };
/** A longer text is a system message or a forward, not a request ("Este é um lembrete ..."). */
const TAMANHO_MAXIMO = 160;
/** "quem está marcado amanhã às 11h?" asks about someone, it books nothing. */
const NAO_E_PEDIDO = /lembrete|aguardo a confirmacao|confirmacao do horario|servico:|\bquem\b/;
const NEGACAO = /(?<![a-z])(nao|nunca|jamais)(?![a-z])/;
const FAIXA_ANTES = /(depois|antes|apos|ate|partir|entre)(?![a-z])/;
const FAIXA_DEPOIS = /^\s*(em diante|ou (mais|depois|antes|\d))/;
/** "sexta das 9 às 11": any time in between, none of the two. */
const DE_ATE = /\bd(?:as|e) \d{1,2}(?::\d{2}|\s*(?:h|hs|hrs?|horas?)\s*(?:\d{2})?)?\s+(?:ate )?(?:as|a) \d/;
/** Named, but not asked yet: "sexta às 9h, depois eu confirmo". */
const AINDA_VAI_VER = /\btalvez\b|\bte (?:aviso|falo|retorno|confirmo)\b|\bdepois (?:eu )?(?:aviso|falo|retorno|confirmo)\b/;

/** "daqui a 2 horas", "demora uma hora?": how long, never a clock time. */
const DURACAO = /\b(?:daqui (?:a|umas?)|dur\w+|demor\w+)\s+(?:umas? )?(?:\d{1,2}|uma)\s*(?:h|hs|hrs?|horas?)\b/g;

type Horas = { tipo: "nenhuma" } | { tipo: "faixa" } | { tipo: "ambigua" } | { tipo: "uma"; minutos: number };

/** The clock time(s) written in a message: "14h", "14:30", "14h30", "14 horas", "às 14", "3 da tarde". */
export function horasDoTexto(texto: string): Horas {
  // Dates and day numbers hold numbers that are not a time ("dia 10", "21/12").
  const t = emRelogio(
    falado(texto)
      .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ")
      .replace(/(?<!\bbo[am] )\bdia \d{1,2}\b/g, " "),
  ).replace(DURACAO, " ");
  if (DE_ATE.test(t)) return { tipo: "faixa" };
  const achados: { minutos: number; inicio: number; fim: number }[] = [];
  const comHora = /(?<![\d:/])(\d{1,2})(?:\s*(?:h|hs|hrs?|horas?)(?![a-z])\s*(\d{2})?|:(\d{2}))/g;
  const semHora = /(?<![a-z])(?:as|pras|umas?|pelas?|volta das?)\s+(\d{1,2})(?![\d:/]|\s*(?:h|hs|hrs?|horas?|de|dias?|pessoas?|reais|mil)(?![a-z]))/g;
  for (const re of [comHora, semHora]) {
    for (const m of t.matchAll(re)) {
      const h = Number(m[1]);
      const min = Number(m[2] ?? m[3] ?? 0);
      if (h > 23 || min > 59) continue;
      achados.push({ minutos: h * 60 + min, inicio: m.index ?? 0, fim: (m.index ?? 0) + m[0].length });
    }
  }
  if (achados.length === 0) return { tipo: "nenhuma" };
  if (achados.some((a) => FAIXA_ANTES.test(t.slice(Math.max(0, a.inicio - 30), a.inicio)) || FAIXA_DEPOIS.test(t.slice(a.fim, a.fim + 14)))) {
    return { tipo: "faixa" };
  }
  const distintos = new Set(achados.map((a) => a.minutos));
  return distintos.size === 1 ? { tipo: "uma", minutos: achados[0].minutos } : { tipo: "ambigua" };
}

const ORDEM_DOS_DIAS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const diaDaSemana = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();
const diaVale = (dia: string) => !Number.isNaN(Date.parse(`${dia}T12:00:00Z`)) && new Date(`${dia}T12:00:00Z`).toISOString().slice(0, 10) === dia;
const SEMANA = "(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira)?";
const DATA = String.raw`(dia \d{1,2}|\d{1,2}\/\d{1,2})(?!\d)`;
/** What may stand between the two: "quinta, no dia 26", "dia 26 que é quinta". */
const LIGA = String.raw`[\s,(]*(?:(?:no|na|numa|agora|mesmo|ne|que vem|que (?:e|eh|cai)(?: (?:no|na|numa))?)[\s,]+)*`;
/** The hour may be said between the two: "dia 26 às 14h, que é quinta né". */
const HORA_NO_MEIO = String.raw`(?:[\s,]*(?:as\s+)?\d{1,2}(?::\d{2}|\s*(?:h|hs|hrs?|horas?)(?![a-z])\s*(?:\d{2})?))?`;
const SEMANA_E_DATA = new RegExp(String.raw`(?<![a-z])${SEMANA}${HORA_NO_MEIO}${LIGA}${DATA}`);
const DATA_E_SEMANA = new RegExp(String.raw`(?<![a-z\d])${DATA}${HORA_NO_MEIO}${LIGA}${SEMANA}(?![a-z])`);

/** "qui 26/02" when the 26th is a Friday: the person made a mistake somewhere, only they know where. */
function semanaNaoBate(t: string, em: number): HorarioPedido | null {
  t = emRelogio(t);
  const m = t.match(SEMANA_E_DATA);
  const inverso = m ? null : t.match(DATA_E_SEMANA);
  const [semana, escrita] = m ? [m[1], m[2]] : inverso ? [inverso[2], inverso[1]] : [];
  const data = escrita ? dataDaMensagem(escrita, em) : null;
  if (!semana || data?.tipo !== "dia" || !diaVale(data.dia) || diaDaSemana(data.dia) === ORDEM_DOS_DIAS.indexOf(semana)) return null;
  const hoje = diaIsoSP(em);
  const outro = [-1, 1, -2, 2, -3, 3].map((n) => somarDias(data.dia, n)).find((d) => d >= hoje && diaDaSemana(d) === ORDEM_DOS_DIAS.indexOf(semana));
  return outro ? { tipo: "nao_bate", dia: data.dia, outro } : null;
}

/** A longer answer brings more than the hour ("saio do médico 9:30 e ..."). */
const TAMANHO_DA_ESCOLHA = 40;
const SIM_ANTES = /^(?:(?:fechad[oa]|fechou|beleza|blz|ok|isso|sim|bora|show|top|perfeito|opa|certo|entao)\b[\s,.!]*)+/;

/** One short message that is only a choice of hour ("pode ser 9:30 então"), in minutes of the day; else null. */
export function horaSozinha(mensagens: MensagemEscrita[]): number | null {
  if (mensagens.length !== 1) return null;
  const dita = semEnfeite(semEnfeite(falado(mensagens[0].texto)).replace(SIM_ANTES, ""));
  // Only with the period said: "as duas" alone may be both of the times offered.
  const t = /\bd[ae] (?:manha|tarde|noite)\b/.test(dita) ? emRelogio(dita) : dita;
  // Without the accent, "as duas" may be both of the times we offered.
  if (/\bas (?:duas|tres)$/.test(t) && !/às (?:duas|tr[êe]s)/i.test(mensagens[0].texto)) return null;
  const horas = horasDoTexto(t);
  if (t.length > TAMANHO_DA_ESCOLHA || NEGACAO.test(t) || horas.tipo !== "uma") return null;
  return /^(?:pode ser|entao|as|fica|prefiro|quero|marca|vou de|serve|\d)/.test(t) ? horas.minutos : null;
}

/** "quarta não posso": the day this clause names is out. A clause that is only "não" corrects the one before. */
const IMPEDIDA = /\bnao\b.*\b(?:poss\w*|consig\w*|consegu\w*|poder|da|dar|vou|vai|rola|tenho como)\b|\bnao\s*$/;

/** The text without the clauses that only say which day is out ("opa, quarta não posso, quinta 9h"). */
function semImpedimento(t: string): { texto: string; cortou: boolean } {
  const partes = (t.match(/[^,.;!?\n]+[,.;!?\n]*/g) ?? []).map((p) => p.trim()).filter(Boolean);
  // A question is never a refusal ("não dá antes?").
  const ficam = partes.filter((p) => p.endsWith("?") || !IMPEDIDA.test(p.replace(/[,.;!]+$/, "")));
  return ficam.length > 0 && ficam.length < partes.length ? { texto: ficam.join(" "), cortou: true } : { texto: t, cortou: false };
}

/** What a clause about TODAY says when it asks for a slot; "hoje é tudo no caderno" says how things are nowadays. */
const PEDE_HOJE = /\b(?:tem|teria|da|daria|rola|pode|podia|posso|poderia|consig\w*|consegu\w*|marc\w*|agend\w*|horarios?|vagas?|encaix\w*|livres?|disponiv\w*|quero|queria|gostaria|preciso|precisava|vou|passo|passar|urgen\w*|atendid[oa]|atende\w*|serve|prefiro|melhor)\b/;
const E_COSTUME = /\bem dia\b|\b(?:tudo|sempre|ainda|us\w+|vend\w+|control\w+|anot\w+|caderno|papel|planilha|manual\w*|sistema|site|instagram|clientes?)\b/;
/** Letters left in a clause that is only the day ("hoje mesmo", "pra hoje então"). */
const SO_O_DIA = 12;

/** "hoje" as "nowadays" is no day: the word goes, the rest of the clause stays. An hour or a period keeps it a day. */
function semCostume(t: string): string {
  return t.replace(/[^,.;!?\n]*\bhoje\b[^,.;!?\n]*/g, (parte) => {
    if (horasDoTexto(parte).tipo !== "nenhuma" || /\b(?:manha|tarde|noite)\b/.test(parte)) return parte;
    const resto = semEnfeite(parte.replace(/\bhoje\b/g, " ").replace(/\s+/g, " "));
    return resto.length <= SO_O_DIA || (PEDE_HOJE.test(resto) && !E_COSTUME.test(resto)) ? parte : parte.replace(/\bhoje\b/g, " ");
  });
}

/** "quinta no mesmo horário": the hour was said before, never "no mesmo horário que a minha irmã". */
const MESMA_HORA = /\bmesm[oa] (?:horario|hora|horinha)\b(?!\s+(?:que|d[aeo]s? (?:minhas?|meus?|outr[oa]|el[ea]s?))\b)/;
export const pediuMesmaHora = (texto: string) => MESMA_HORA.test(falado(texto));

/**
 * What the batch asks for, read from the newest message that names a day. `agora` is used only for a message with
 * no written time. `mesmaHora` (minutes of the day) is what "no mesmo horário" means when the batch itself does
 * not say: the hour of the appointment being moved, or the one named earlier; null = unknown and the model asks.
 */
export function horarioPedido(mensagens: MensagemEscrita[], agora: number, mesmaHora: number | null = null): HorarioPedido {
  const lidas = mensagens.map((m) => {
    const t = semCostume(falado(m.texto));
    return t.length > TAMANHO_MAXIMO || NAO_E_PEDIDO.test(t) ? null : { ...semImpedimento(t), inteiro: t, em: m.em };
  });
  for (let i = lidas.length - 1; i >= 0; i--) {
    const m = lidas[i];
    if (!m) continue;
    const errada = semanaNaoBate(m.texto, m.em ?? agora);
    if (errada) return errada;
    const d = dataDaMensagem(m.texto, m.em ?? agora);
    // Days this reading cannot settle never fall back to an older message.
    if (d.tipo === "pergunte" || d.tipo === "semana") return NENHUM;
    if (d.tipo !== "dia" || !diaVale(d.dia)) {
      // "opa, quinta não posso": the older message is no longer what they want.
      if (m.cortou) return NENHUM;
      continue;
    }
    const horas = horasDoTexto(m.texto);
    if (NEGACAO.test(m.texto) || AINDA_VAI_VER.test(m.texto) || horas.tipo === "faixa" || horas.tipo === "ambigua") return NENHUM;
    if (horas.tipo === "uma") return { tipo: "dia_e_hora", dia: d.dia, inicio: inicioDoDiaSP(d.dia) + horas.minutos * 60_000 };
    if (horas.tipo === "nenhuma" && MESMA_HORA.test(m.texto)) {
      const ditas = lidas.slice(0, i + 1).flatMap((x) => (x ? [horasDoTexto(x.inteiro)] : [])).findLast((h) => h.tipo !== "nenhuma");
      const minutos = !ditas ? mesmaHora : ditas.tipo === "uma" ? ditas.minutos : null;
      return minutos === null ? NENHUM : { tipo: "dia_e_hora", dia: d.dia, inicio: inicioDoDiaSP(d.dia) + minutos * 60_000 };
    }
    // A later message that names a time makes the day-only reading wrong: the model reads both.
    const depois = lidas.slice(i + 1).some((x) => x && horasDoTexto(x.texto).tipo !== "nenhuma");
    return depois ? NENHUM : { tipo: "so_dia", dia: d.dia, ...(d.periodo ? { periodo: d.periodo } : {}) };
  }
  return NENHUM;
}

const MAIS_CEDO = /\b(?:horario|dia|data|vaga) mais (?:cedo|proxim[oa])\b|\bmais (?:cedo|rapido) (?:possivel|que)\b|\bprimeir[oa] (?:horario|dia|vaga|data)\b|\bquanto antes\b|\bproxim[oa] (?:horario|vaga) (?:livre|disponivel)\b/;
const QUALQUER_DIA = /\bqualquer (?:dia|horario|hora)\b|\btanto faz (?:o )?(?:dia|horario)\b/;
const ESSA_SEMANA = /\b(?:n?essa|n?esta|dessa|desta) semana\b/;
const QUER_VAGA = /\b(?:vagas?|horarios?|marcar|agendar|encaix\w+|disponib\w+|disponivel|livres?|alguma coisa)\b/;
const DEPOIS_EU_FALO = /\b(?:te|eu) (?:aviso|confirmo|falo|retorno)\b/;

/** Days open to choice: from `de` to `ate` (null = no end), any period or only the one named. */
export type PedidoAberto = { de: string; ate: string | null; periodo: PeriodoDaAgenda | "" };

/** "qualquer dia dessa semana", "o mais cedo que tiver", "semana que vem, de manhã": asking the day again says nothing new. */
export function pedidoAberto(mensagens: MensagemEscrita[], agora: number): PedidoAberto | null {
  const t = falado(mensagens.map((m) => m.texto).join("\n"));
  if (t.length > TAMANHO_MAXIMO || NAO_E_PEDIDO.test(t) || NEGACAO.test(t) || DEPOIS_EU_FALO.test(t) || horasDoTexto(t).tipo !== "nenhuma") return null;
  const em = mensagens.at(-1)?.em ?? agora;
  const hoje = diaIsoSP(em);
  const periodo: PeriodoDaAgenda | "" = /(?<!a)manha\b/.test(t) ? "manha" : /\b(?:de|a|na|da) tarde\b/.test(t) ? "tarde" : /\b(?:de|a|na|da) noite\b/.test(t) ? "noite" : "";
  const d = dataDaMensagem(t, em);
  if (d.tipo === "semana") return periodo || QUALQUER_DIA.test(t) || QUER_VAGA.test(t) ? { de: d.de, ate: d.ate, periodo } : null;
  if (d.tipo !== "nada") return null;
  if (ESSA_SEMANA.test(t)) return QUALQUER_DIA.test(t) || QUER_VAGA.test(t) ? { de: hoje, ate: somarDias(hoje, (7 - diaDaSemana(hoje)) % 7), periodo } : null;
  return MAIS_CEDO.test(t) || (QUALQUER_DIA.test(t) && QUER_VAGA.test(t)) ? { de: hoje, ate: null, periodo } : null;
}

/** "é urgente, preciso ser atendida hoje": the next free day is no answer. */
export const pediuUrgencia = (mensagens: MensagemEscrita[]) => {
  const t = falado(mensagens.map((m) => m.texto).join("\n"));
  return /\burgen(?:te|cia)\b|\bpelo amor\b|\bprazo\b[^.!?\n]{0,20}\b(?:hoje|agora)\b/.test(t) && !/\bnao (?:e|eh|tem|tenho) (?:nada )?(?:urgen|pressa)/.test(t);
};
