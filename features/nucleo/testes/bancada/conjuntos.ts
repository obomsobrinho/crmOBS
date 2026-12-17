// Regression and capability sets of the phase 3B bench (T3B-13): pure rules over the
// history of bench runs, no I/O. Sets are data (B6 of `docs/nucleo-plano-fase-3b.md`).

// Pass k of k runs: k = 5, spec 17.3 of `docs/plano-core-agente-v6.md`.
export const K = 5;

// Capability today: C06 and C24; every other case is regression (B6 of
// `docs/nucleo-plano-fase-3b.md`).
export const CAPACIDADE: readonly string[] = ["C06", "C24"];

export type Conjunto = "regressao" | "capacidade";

export type ExecucaoDoHistorico = {
  em: string;
  k: number;
  casos: Record<string, { rodadas: number; passou: number }>;
};

export type Historico = ExecucaoDoHistorico[];

export function conjuntoDe(id: string, capacidade: readonly string[] = CAPACIDADE): Conjunto {
  return capacidade.includes(id) ? "capacidade" : "regressao";
}

export function casosDoConjunto(
  todos: readonly string[],
  conjunto: Conjunto | "todos",
  capacidade: readonly string[] = CAPACIDADE,
): string[] {
  if (conjunto === "todos") return [...todos];
  return todos.filter((id) => conjuntoDe(id, capacidade) === conjunto);
}

export function passouKdeK(
  e: { rodadas: number; passou: number },
  k: number = K,
): boolean {
  return e.rodadas >= k && e.passou === e.rodadas;
}

export function promover(
  historico: Historico,
  capacidade: readonly string[] = CAPACIDADE,
  k: number = K,
): string[] {
  return capacidade.filter((id) => {
    const corridas = historico
      .map((execucao) => execucao.casos[id])
      .filter((resultado) => resultado !== undefined);
    const ultimasDuas = corridas.slice(-2);
    return (
      ultimasDuas.length === 2 && ultimasDuas.every((resultado) => passouKdeK(resultado, k))
    );
  });
}

export function registrar(
  historico: Historico,
  execucao: ExecucaoDoHistorico,
): Historico {
  return [...historico, execucao];
}
