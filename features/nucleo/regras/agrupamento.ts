// Grouping chopped messages (spec 6.3): the wait of today's n8n, as one formula.
export const ESPERA_INICIAL_MS = 15_000;
export const SILENCIO_MS = 5_000;
/** 15 s plus 8 cycles of 4 s. */
export const TETO_DA_ESPERA_MS = 47_000;

/** When the batch that began at `primeiraMs` and last grew at `ultimaMs` is ready. */
export function prontaEm(primeiraMs: number, ultimaMs: number): number {
  return Math.min(Math.max(primeiraMs + ESPERA_INICIAL_MS, ultimaMs + SILENCIO_MS), primeiraMs + TETO_DA_ESPERA_MS);
}
