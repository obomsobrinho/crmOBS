// The day and time a customer named in a batch (spec 8.1, 10.1, D19; owner decision of 2026-12-16 on C06).
// Day AND an exact time ("segunda às 13h", "amanhã umas 14h"): the core books it by code. Day only: it offers
// the periods that have free slots. Anything else (a range, two times, a negation, a time with no day in the
// same message) is `nenhum` and the model decides as before. Relative words count from the WRITTEN time of the
// message (`datas-relativas.ts`), never from the clock of the run. Pure: no clock, no I/O.
import { inicioDoDiaSP } from "../../../lib/fuso";
import { dataDaMensagem } from "./datas-relativas";

export type MensagemEscrita = { texto: string; em: number | null };

export type HorarioPedido =
  | { tipo: "dia_e_hora"; dia: string; inicio: number }
  | { tipo: "so_dia"; dia: string }
  | { tipo: "nenhum" };

const NENHUM: HorarioPedido = { tipo: "nenhum" };
/** A longer text is a system message or a forward, not a request ("Este é um lembrete ..."). */
const TAMANHO_MAXIMO = 160;
const NAO_E_PEDIDO = /lembrete|aguardo a confirmacao|confirmacao do horario|servico:/;
const NEGACAO = /(?<![a-z])(nao|nunca|jamais)(?![a-z])/;
const FAIXA_ANTES = /(depois|antes|apos|ate|partir|entre)(?![a-z])/;
const FAIXA_DEPOIS = /^\s*(em diante|ou (mais|depois|antes|\d))/;

const limpo = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

type Horas = { tipo: "nenhuma" } | { tipo: "faixa" } | { tipo: "ambigua" } | { tipo: "uma"; minutos: number };

/** The clock time(s) written in a message: "14h", "14:30", "14h30", "14 horas", "às 14", "umas 14". */
function horasDoTexto(texto: string): Horas {
  // Dates and day numbers hold numbers that are not a time ("dia 10", "21/12").
  const t = limpo(texto)
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ")
    .replace(/\bdia \d{1,2}\b/g, " ");
  const achados: { minutos: number; inicio: number; fim: number }[] = [];
  const comHora = /(?<![\d:/])(\d{1,2})(?:\s*(?:h|hs|horas?)(?![a-z])\s*(\d{2})?|:(\d{2}))/g;
  const semHora = /(?<![a-z])(?:as|umas?|pelas?|volta das?)\s+(\d{1,2})(?![\d:/]|\s*(?:h|hs|horas?|de|dias?|pessoas?|reais|mil)(?![a-z]))/g;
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

const diaVale = (dia: string) => !Number.isNaN(Date.parse(`${dia}T12:00:00Z`)) && new Date(`${dia}T12:00:00Z`).toISOString().slice(0, 10) === dia;

/** A longer answer brings more than the hour ("saio do médico 9:30 e ..."). */
const TAMANHO_DA_ESCOLHA = 40;

/** One short message that is only a choice of hour ("pode ser 9:30 então"), in minutes of the day; else null. */
export function horaSozinha(mensagens: MensagemEscrita[]): number | null {
  if (mensagens.length !== 1) return null;
  const t = limpo(mensagens[0].texto).trim();
  const horas = horasDoTexto(t);
  if (t.length > TAMANHO_DA_ESCOLHA || NEGACAO.test(t) || horas.tipo !== "uma") return null;
  return /^(?:pode ser|entao|as|fica|prefiro|quero|marca|vou de|serve|\d)/.test(t) ? horas.minutos : null;
}

/** What the batch asks for, read from the newest message that names a day. `agora` is used only for a message with no written time. */
export function horarioPedido(mensagens: MensagemEscrita[], agora: number): HorarioPedido {
  const lidas = mensagens.map((m) => {
    const t = limpo(m.texto);
    return t.length > TAMANHO_MAXIMO || NAO_E_PEDIDO.test(t) ? null : m;
  });
  for (let i = lidas.length - 1; i >= 0; i--) {
    const m = lidas[i];
    if (!m) continue;
    const d = dataDaMensagem(m.texto, m.em ?? agora);
    if (d.tipo !== "dia" || !diaVale(d.dia)) continue;
    const horas = horasDoTexto(m.texto);
    if (NEGACAO.test(limpo(m.texto)) || horas.tipo === "faixa" || horas.tipo === "ambigua") return NENHUM;
    if (horas.tipo === "uma") return { tipo: "dia_e_hora", dia: d.dia, inicio: inicioDoDiaSP(d.dia) + horas.minutos * 60_000 };
    // A later message that names a time makes the day-only reading wrong: the model reads both.
    const depois = lidas.slice(i + 1).some((x) => x && horasDoTexto(x.texto).tipo !== "nenhuma");
    return depois ? NENHUM : { tipo: "so_dia", dia: d.dia };
  }
  return NENHUM;
}
