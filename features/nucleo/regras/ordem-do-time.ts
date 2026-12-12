// What the team's order does to a held slot (spec 12; plan T2-38a). The model reads the free text and
// states "pode" or "não pode"; code decides what happens to the slot and to the request.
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
