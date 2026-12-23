// Moving an appointment that exists (attendance test of 2026-12-22, rows 9, 72 and 75): which one, to when, and
// whether the person already asked for it in an earlier message. Pure: no clock, no I/O. Any doubt is null and
// the model decides as before.
import { diaDaSaida } from "../../../lib/agenda";
import { diaIsoSP, inicioDoDiaSP } from "../../../lib/fuso";
import { emRelogio, falado } from "./falado";
import { horarioPedido, horasDoTexto, pediuMesmaHora, type HorarioPedido, type MensagemEscrita } from "./horario-pedido";
import { AINDA_NAO, ALGUM_DIA, alvoDoCancelamento, CANCELAR, citaODia, PERGUNTA_COMO } from "./travas";

type Marcado = { id: number; inicio: number };
const minutosDoDia = (ms: number) => Math.round((ms - inicioDoDiaSP(diaIsoSP(ms))) / 60_000);

const OBJETO = String.raw`(?:consulta|horario|reuniao|atendimento|agendamento|sessao|visita|avaliacao|retorno|exame|data)`;
const PARA_QUANDO = String.raw`(?:pra|para)\s+(?:a |o |as )?(?:domingo|segunda|terca|quarta|quinta|sexta|sabado|hoje|amanha|dia \d|\d{1,2}\/\d|\d{1,2}\s*h|outr[oa] (?:dia|data|horario)|semana que vem|proxima)`;
const DIA_NOVO = String.raw`(?:pra|para|na|no)\s+(?:a |o )?(?:domingo|segunda|terca|quarta|quinta|sexta|sabado|dia \d|\d{1,2}\/\d)`;
const VERBO = String.raw`(?:troc(?:ar|a|o)|troque|mud(?:ar|a|e|o)|pass(?:ar|a|e)|transfer(?:ir|e)|transfira)`;
/** Everyday words for the same thing: a move only next to the new day ("joga minha consulta pra sexta"). */
const VERBO_SOLTO = String.raw`(?:jog(?:ar|a|ue)|bot(?:ar|a|e)|coloc(?:ar|a)|coloque|pux(?:ar|a|e)|empurr(?:ar|a|e))`;
const O_QUE_MUDA = String.raw`(?:me|ela|ele|isso|(?:(?:a|o|ess[ea]) )?(?:(?:minha|meu) )?(?:${OBJETO}|nome))\b[^.!?\n]{0,30}`;
/** Move words. "passar" alone is not one ("vou passar aí 9:30"): it needs the appointment or the new day. */
export const TROCAR = new RegExp(
  String.raw`\b(?:remarc(?:ar|a|o)|remarque|reagend(?:ar|a|e|o)|adiar|adia|antecip(?:ar|a|e|o))\b|\b${VERBO}\b[^.!?\n]{0,60}\b${OBJETO}\b|\b${VERBO}\b[^.!?\n]{0,40}\b${PARA_QUANDO}|\b${VERBO_SOLTO}\s+(?:${O_QUE_MUDA})?\b${DIA_NOVO}`,
);
/** The same words alone, as an answer ("sim, pode trocar"). */
export const ACAO_DE_TROCA = /^(?:troc(?:ar|a|o)|troque|mud(?:ar|a|e)|pass(?:ar|a|e)|remarc(?:ar|a)|remarque|reagend(?:ar|a|e)|transferir|transfere|jog(?:ar|a|ue)|bot(?:ar|a|e)|coloc(?:ar|a)|coloque|pux(?:ar|a|e)|empurr(?:ar|a|e))$/;
const NEGOU_TROCAR = /\bnao\s+(?:(?:quero|queria|preciso|precisa|vou|e|era|pode|para|pra|mais|vai)\s+){0,3}(?:remarc|reagend|troc|mud|adi|passar)/;
const IMPEDIDO = /\bimprevisto\b|\bnao\b[^.!?\n]{0,20}\b(?:poss\w*|consig\w*|consegu\w*|poder|da|dar)\b/;
/** One more appointment, not a move ("marca outra, além da de quinta"). */
const MAIS_UMA = /\bmais uma?\b|\boutra (?:consulta|reuniao|sessao|visita)\b|\balem d[aeo]\b|\bmarca outr[ao]\b|\btambem\b/;
/** "mais uma na sexta às 9h, mantendo a de quinta": the messages without the mention of what she already has. */
export const semOQueJaTem = (mensagens: MensagemEscrita[], agendamentos: Marcado[], agora: number): MensagemEscrita[] =>
  mensagens.map((m) => ({ ...m, texto: agendamentos.reduce((t, g) => semOrigem(t, g.inicio, diaIsoSP(m.em ?? agora)), emRelogio(falado(m.texto))) }));
export const querMaisUma = (textos: string[]) => MAIS_UMA.test(falado(textos.join("\n")));
/** "quero encaixar mais uma sexta às 9h", with nothing said against the one she has. */
export const pediuMaisUma = (textos: string[]) => {
  const t = falado(textos.join("\n"));
  return /\bmais uma?\b|\boutra (?:consulta|reuniao|sessao|visita)\b|\balem d[aeo]\b/.test(t) && !IMPEDIDO.test(t) && !TROCAR.test(t) && !CANCELAR.test(t);
};
const TAMANHO_MAXIMO = 240;

/** The message without the first mention of the appointment's own day (and hour): what is left is the new time. */
export function semOrigem(t: string, inicio: number, hojeIso: string): string {
  const iso = diaIsoSP(inicio);
  const [, mes, dia] = iso.split("-").map(Number);
  const semana = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"][new Date(`${iso}T12:00:00Z`).getUTCDay()];
  const passos = Math.round((Date.parse(iso) - Date.parse(hojeIso)) / 86_400_000);
  const relativo = passos === 0 ? "|hoje" : passos === 1 ? "|amanha" : "";
  const h = Math.round((inicio - inicioDoDiaSP(iso)) / 60_000);
  const min = String(h % 60).padStart(2, "0");
  const hora = String.raw`(?:(?:as|a|das)\s+)?0?${Math.floor(h / 60)}(?::${min}|\s*(?:h|hs|hrs?|horas?)\s*${h % 60 === 0 ? "(?:00)?" : min})`;
  const nome = String.raw`(?:${semana}(?:-feira)?${relativo}|dia 0?${dia}|0?${dia}\/0?${mes})`;
  // A day right after "pra" is where the appointment goes, never where it comes from.
  const origem = new RegExp(String.raw`(?<!\b(?:pra|para) (?:a |o )?)(?:\b(?:de|da|do|dessa|desta|a de)\s+)?\b${nome}(?!\d)(?:\s*,?\s*(?:dia 0?${dia}|0?${dia}\/0?${mes}))?(?:\s*,?\s*${hora})?`);
  const semDia = t.replace(origem, " ");
  // "das 15h pras 16h": the hour it has today, with no day named.
  return semDia === t ? t.replace(new RegExp(String.raw`\b(?:das?|de)\s+${hora.replace("(?:(?:as|a|das)\\s+)?", "")}`), " ") : semDia;
}

export type Troca<T extends Marcado> = { alvo: T; pedido: HorarioPedido };

/**
 * The appointment the person wants to move and the new time they named. It takes a move word, or the
 * appointment's day being out and another one being asked ("imprevisto quinta, consigo ir sexta?", "segunda tenho
 * que buscar peça, pode ser terça no mesmo horário?").
 */
export function trocaPedida<T extends Marcado>(mensagens: MensagemEscrita[], agendamentos: T[], agora: number): Troca<T> | null {
  const t = emRelogio(falado(mensagens.map((m) => m.texto).join(". ")));
  if (agendamentos.length === 0 || t.length > TAMANHO_MAXIMO) return null;
  if (NEGOU_TROCAR.test(t) || AINDA_NAO.test(t) || PERGUNTA_COMO.test(t) || MAIS_UMA.test(t)) return null;
  const explicita = TROCAR.test(t);
  if (!explicita && !IMPEDIDO.test(t) && !pediuMesmaHora(t)) return null;
  const em = mensagens.at(-1)?.em ?? agora;
  const hoje = diaIsoSP(em);
  const cita = (g: T) => citaODia(t, g.inicio) || semOrigem(t, g.inicio, hoje) !== t;
  const citados = agendamentos.filter(cita);
  const alvo = agendamentos.length === 1 ? agendamentos[0] : citados.length === 1 ? citados[0] : null;
  if (!alvo || (!explicita && !cita(alvo))) return null;
  const resto = semOrigem(t, alvo.inicio, hoje);
  let pedido = horarioPedido([{ texto: resto, em }], agora, minutosDoDia(alvo.inicio));
  if (pedido.tipo === "nenhum" && explicita && !ALGUM_DIA.test(resto)) {
    // "muda a de quinta das 14h pras 16h": same day, another hour.
    const horas = horasDoTexto(resto);
    const dia = diaIsoSP(alvo.inicio);
    if (horas.tipo === "uma") pedido = { tipo: "dia_e_hora", dia, inicio: inicioDoDiaSP(dia) + horas.minutos * 60_000 };
  }
  if (pedido.tipo === "dia_e_hora" && pedido.inicio === alvo.inicio) pedido = { tipo: "nenhum" };
  if (!explicita && pedido.tipo === "nenhum") return null;
  return { alvo, pedido };
}

const NAO_VEM = /\bnao\s+(?:\w+\s+){0,2}?(?:consigo|consiga|conseguir|conseguiria|posso|poderei|poder|vou|irei|da|dar)\b/;
const IR = /\b(?:ir|comparecer|estar ai)\b(?:\s+mais)?(?:\s+(?:n|a)?[ao]?\s*(?:minha |meu |ess[ae] |ness[ae] )?(?:consulta|horario|reuniao|atendimento|agendamento|sessao|visita|retorno|exame|dia))?\s*(?:$|[.,;!\n])/;
/** On the day itself: "desmarcaram o outro compromisso, não fui na cidade" (C07). */
const NAO_FOI = /\bnao (?:fui|vou mais|estou indo|to indo|sai de casa)\b/;

/**
 * "acho que não vou conseguir ir na quinta": the appointment she says she will miss, with neither a cancel nor a
 * new time asked. Null on any doubt ("talvez", "te aviso", another day, another hour).
 */
export function disseQueNaoVem<T extends Marcado>(mensagens: MensagemEscrita[], agendamentos: T[], agora: number): T | null {
  const t = emRelogio(falado(mensagens.map((m) => m.texto).join(". ")));
  const hoje = diaIsoSP(mensagens.at(-1)?.em ?? agora);
  const naoFoi = NAO_FOI.test(t) && agendamentos.length === 1 && diaIsoSP(agendamentos[0].inicio) === hoje;
  if (agendamentos.length === 0 || t.length > TAMANHO_MAXIMO || !(naoFoi || NAO_VEM.test(t))) return null;
  if (CANCELAR.test(t) || TROCAR.test(t) || AINDA_NAO.test(t) || PERGUNTA_COMO.test(t) || MAIS_UMA.test(t) || /\batras\w*/.test(t)) return null;
  const citados = agendamentos.filter((g) => citaODia(t, g.inicio) || semOrigem(t, g.inicio, hoje) !== t);
  const alvo = citados.length === 1 ? citados[0] : citados.length === 0 && agendamentos.length === 1 && (naoFoi || IR.test(t)) ? agendamentos[0] : null;
  if (!alvo) return null;
  const resto = semOrigem(t, alvo.inicio, hoje);
  return ALGUM_DIA.test(resto) || horasDoTexto(resto).tipo !== "nenhuma" ? null : alvo;
}

const FEITO = /\b(?:cancelei|cancelad[oa]|desmarquei|desmarcad[oa]|remarquei|remarcad[oa]|troquei|trocad[oa]|reagendad[oa])\b|\bhorario agendado\b/;
const DESISTIU = /\bdeixa (?:pra la|assim|quieto|como esta)\b|\bmant(?:em|enha|er)\b|\besquece\b|\bnao precisa\b|\b(?:vou|consigo|vou conseguir|consegui)(?: ir)? sim\b/;
/** How many lines back a change still counts as the subject. */
const LINHAS = 10;

const frases = (t: string) => t.match(/[^.!?\n]+[.!?]*/g) ?? [];
/** A line of ours that says the change was made. */
export const disseQueMudou = (fala: string) => frases(falado(fala)).some((f) => FEITO.test(f) && !f.includes("?") && !/\bnao\b/.test(f));

const FICOU = /\b(?:ficou|passou|foi)\s+(?:(?:marcad|agendad|confirmad|remarcad)[oa]\s+)?(?:pra|para)\s+(?:a |o )?(?:domingo|segunda|terca|quarta|quinta|sexta|sabado|hoje|amanha|dia \d|\d{1,2}\/\d)/;
/** "Pronto, a reunião ficou para terça": the change asked before is done, whatever the verb. */
const dissePraQuandoFicou = (fala: string) => frases(falado(fala)).some((f) => FICOU.test(f) && !f.includes("?") && !/\bnao\b/.test(f));

/** The change (move or cancel) the person asked for in an EARLIER message and that was not made yet; null = none. */
export function mudancaEmAberto<T extends Marcado>(
  historia: { role: string; content: string }[],
  agendamentos: T[],
  agora: number,
): { tipo: "troca" | "cancelar"; alvo: T; dia: string | null } | null {
  for (let i = historia.length - 1; i >= Math.max(0, historia.length - LINHAS); i--) {
    const { role, content } = historia[i];
    if (role === "assistant") {
      if (disseQueMudou(content) || dissePraQuandoFicou(content)) return null;
      continue;
    }
    if (DESISTIU.test(falado(content))) return null;
    const troca = trocaPedida([{ texto: content, em: null }], agendamentos, agora);
    if (troca) {
      const p = troca.pedido;
      // An older "amanhã" has no written time here, so only a day by its name counts.
      const dia = p.tipo !== "nenhum" && p.tipo !== "nao_bate" && !/\b(?:hoje|amanha)\b/.test(falado(content)) ? p.dia : null;
      return { tipo: "troca", alvo: troca.alvo, dia };
    }
    const cancela = alvoDoCancelamento([content], agendamentos);
    if (cancela) return { tipo: "cancelar", alvo: cancela, dia: null };
    const falta = disseQueNaoVem([{ texto: content, em: null }], agendamentos, agora);
    if (falta) return { tipo: "troca", alvo: falta, dia: null };
  }
  return null;
}

/** The one day a line of ours names by weekday or date, besides `exceto`; null when none or more than one. */
export function diaDaNossaFala(fala: string, exceto: string, agora: number): string | null {
  const dias = new Set<string>();
  for (const m of falado(fala).matchAll(/\b(?:\d{1,2}\/\d{1,2}|dia \d{1,2}|domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/g)) {
    const d = diaDaSaida(m[0], agora);
    if (d && d !== exceto) dias.add(d);
  }
  return dias.size === 1 ? [...dias][0] : null;
}
