// Short readings of what the person says about the agenda, each one a row of the attendance test of 2026-12-22.
// Pure: no clock, no I/O. A doubt reads as "no" and the model decides.
import { expedienteDoDia } from "../../../lib/agenda";
import type { BusinessHours } from "../../../lib/agent-prompt";
import { somarDias } from "../../../lib/fuso";
import { emRelogio, falado } from "./falado";
import { horarioPedido, horasDoTexto, type MensagemEscrita } from "./horario-pedido";
import { horasCitadas, soAceitou } from "./travas";

const junto = (textos: string[]) => falado(textos.join("\n"));

const MINHA = String.raw`(?:minha|meu)\s+(?:consulta|horario|reuniao|atendimento|agendamento|sessao|visita|avaliacao|retorno|exame)`;
const PERGUNTA_QUANDO = /\bque horas?\b|\bque dia\b|\bqual (?:e |o |a |era )*(?:dia|horario|hora|data)\b|\bquando\b|\besquec(?:i|ido|ida|endo)\b|\bnao (?:me )?(?:lembro|recordo)\b|\b(?:duvida|certeza|confirmar|saber|ver|verificar|conferir|checar|lembrar)\b[^.!?\n]{0,20}\b(?:dia|horario|hora|data)\b/;
/** "Que horas é minha consulta mesmo?" Someone else's appointment is never this. */
export const perguntouDaPropriaConsulta = (textos: string[]) => {
  const t = junto(textos);
  return t.length <= 200 && PERGUNTA_QUANDO.test(t) && new RegExp(String.raw`\b${MINHA}\b`).test(t) && !/\bpronto\b|\bresultado\b/.test(t);
};

/** "Que dia ficou mesmo?" of someone who HAS an appointment; with none booked the model answers from the conversation. */
export const perguntouQuandoFicou = (textos: string[]) => {
  const t = junto(textos);
  return t.length <= 60 && /\b(?:que dia|que horas?|quando|qual (?:o )?(?:dia|horario|hora|data))\b[^.!?\n]{0,20}\b(?:ficou|ficamos|marcou|marcamos|marcad[oa]|combinad[oa]|combinamos)\b/.test(t);
};

const CONFIRMA = /\bconfirm(?:o|ad[oa]|ando)\b|\bpode confirmar\b|\b(?:estarei|estaremos|irei|iremos|comparecerei)\b|\bvou (?:sim|estar|ir)\b|\bto indo\b/;
/** The yes to our reminder: our last line is about that appointment and asks for the confirmation. */
export function confirmouPresenca(textos: string[], ultimaFala: string, inicio: number): boolean {
  const nossa = falado(ultimaFala);
  if (!/\breservad[oa]\b|\bconfirm\w*|\blembr\w*|\bpresenca\b/.test(nossa) || !/\bconfirm\w*|\bsim\b/.test(nossa)) return false;
  const h = new Date(inicio - 3 * 3_600_000).toISOString().slice(11, 16);
  if (!horasCitadas([ultimaFala]).includes(h)) return false;
  const t = junto(textos);
  if (t.length > 80 || /\?|\bnao\b|\bmas\b|\bse\b|\btalvez\b|\batras\w*|\b(?:troc|remarc|cancel|desmarc|mud)/.test(t)) return false;
  return soAceitou(textos) || CONFIRMA.test(t);
}

/** "perdi a hora, minha consulta era hoje 9h": about a time that is gone. */
export function jaPassou(mensagens: MensagemEscrita[], agora: number): boolean {
  const t = junto(mensagens.map((m) => m.texto));
  if (/\bontem\b|\bperdi\b|\bfaltei\b|\bnao (?:consegui|pude|deu pra) (?:ir|comparecer|chegar)\b|\b(?:consulta|horario|reuniao) era\b/.test(t)) return true;
  const p = horarioPedido(mensagens, agora);
  return p.tipo === "dia_e_hora" && p.inicio <= agora;
}

/** "ok, pode agendar", "quero marcar então": only the wish, with nothing else to answer. */
export const soQuerMarcar = (textos: string[]) => {
  const t = junto(textos);
  return t.length <= 60 && !/\?|\bnao\b/.test(t) && /\b(?:quero|queria|pode|vamos|bora|gostaria de|preciso)\b[^.!?\n]{0,20}\b(?:marcar|agendar|reservar)\b/.test(t);
};

/** What the person asks for that the company never has: "no sábado", "à noite", "depois das 18h". */
export function foraDoExpediente(textos: string[], hours: BusinessHours): string[] {
  const t = emRelogio(junto(textos).replace(/\bboa noite\b/g, " "));
  // 2026-01-04 is a Sunday.
  const dias = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"].map((nome, i) => ({ nome, exp: expedienteDoDia(somarDias("2026-01-04", i), hours) }));
  const abertos = dias.flatMap((d) => (d.exp ? [d.exp] : []));
  if (abertos.length === 0) return [];
  const minutos = (x: { inicio: number; fim: number }, ponta: number) => Math.round((ponta - x.inicio) / 60_000) + Number(new Date(x.inicio - 3 * 3_600_000).toISOString().slice(11, 13)) * 60 + Number(new Date(x.inicio - 3 * 3_600_000).toISOString().slice(14, 16));
  const fecha = Math.max(...abertos.map((x) => minutos(x, x.fim)));
  const fora: string[] = [];
  for (const d of dias) {
    if ((d.nome === "sabado" || d.nome === "domingo") && !d.exp && new RegExp(`\\b${d.nome}\\b`).test(t)) fora.push(d.nome === "sabado" ? "no sábado" : "no domingo");
  }
  const depois = t.match(/\b(?:depois|apos|a partir) d?[aeo]?s?\s*(\d{1,2}(?::\d{2}|\s*(?:h|hs|hrs?|horas?)\s*(?:\d{2})?)?)/);
  const hora = depois ? horasDoTexto(`as ${depois[1]}`) : null;
  if (hora?.tipo === "uma" && hora.minutos >= fecha) fora.push(`depois das ${Math.floor(hora.minutos / 60)}h`);
  else if (/\b(?:a|de|na|da) noite\b/.test(t) && fecha <= 18 * 60) fora.push("à noite");
  return fora;
}
