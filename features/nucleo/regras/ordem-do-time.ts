// What the team's order does to a held slot (spec 12; plan T2-38a). The model reads the free text and
// states "pode" or "não pode"; code decides what happens to the slot and to the request. A plain yes about the
// held slot ("Pode encaixar hoje às 13h") is read by code: in the regression of 2026-12-22 the model answered the
// person and left the slot only held in 1 run of 5 (C17).
import { minutosAgoraSP, horaTexto } from "../../../lib/horarios";
import { falado } from "./falado";
import { aceitouEste, horasCitadas, pediuCancelar } from "./travas";

export type DecisaoDoTime = "pode" | "nao_pode" | null;

export type EfeitoDaOrdem =
  /** The held slot is booked: the minimum notice is lifted for THAT slot only. */
  | "confirmar"
  | "liberar"
  /** Orientation that the AI carried out (no held slot): close the request. */
  | "cumprida"
  /** Nothing could be done: the request stays open, updated, one notice (never a new request). */
  | "manter_aberto";

export function efeitoDaOrdem(a: { temHorarioSegurado: boolean; decisao: DecisaoDoTime; respondeu: boolean }): EfeitoDaOrdem {
  if (a.temHorarioSegurado) {
    if (a.decisao === "pode") return "confirmar";
    if (a.decisao === "nao_pode") return "liberar";
    return "manter_aberto";
  }
  return a.respondeu ? "cumprida" : "manter_aberto";
}

/** "pode" never lifts the rule for another slot. */
export function liberadoPeloTime(inicio: string, seguradoInicio: string | null, decisao: DecisaoDoTime): boolean {
  return decisao === "pode" && seguradoInicio !== null && Date.parse(inicio) === Date.parse(seguradoInicio);
}

/** "pode liberar" may mean giving the slot back, so it stays with the model. */
const ENCAIXAR = /^(?:encaix\w*|marc\w*|agend\w*|confirm\w*|reserv\w*|atender)$/;
const DE_QUEM = /\b(?:el[ea]s?|del[ea]s?|nel[ea]|clientes?|pacientes?|(?:n?ess[ea]|est[ea]) horario|a gente|consigo|consegue|conseguimos|da sim)\b/g;

/** The whole order is a yes to the held slot: no other day, hour, condition or question. */
export function timeLiberouOHorario(ordem: string, segurado: number, agora: number): boolean {
  const t = falado(ordem);
  if (t.includes("?") || /\bcom el[ea]\b/.test(t)) return false;
  return aceitouEste(t.replace(DE_QUEM, " "), segurado, ENCAIXAR, agora);
}

const DESISTIU = /\bdesist\w+|\bdeixa (?:pra la|quieto|assim)\b|\besquece\b|\bnao (?:precisa|preciso|quero|vou|consigo|posso|da|vai)\b|\boutr[oa] (?:dia|horario|hora|data)\b/;
const ULTIMAS = 5;

/** What the person wrote since may have changed the slot: gave up, or named another hour. The model reads that. */
export function mudouDeIdeia(falasDela: string[], segurado: number): boolean {
  const [h, min = ""] = horaTexto(minutosAgoraSP(new Date(segurado))).split("h");
  const hora = `${h.padStart(2, "0")}:${min || "00"}`;
  const ultimas = falasDela.slice(-ULTIMAS);
  return ultimas.some((f) => DESISTIU.test(falado(f)) || pediuCancelar([f])) || horasCitadas(ultimas).some((x) => x !== hora);
}
