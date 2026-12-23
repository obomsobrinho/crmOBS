// What happens after a failure (spec 6.5, F5).
export type ClasseDeFalha = "fora" | "nossa";

/** F5: an outside failure on a customer message is retried for this long. */
export const INSISTENCIA_MS = 30 * 60_000;
/** F5: the failure that opens the help request. */
export const FALHA_QUE_CHAMA = 3;
/** Ours: 4 attempts in total. */
export const TENTATIVAS_NOSSAS = 4;
const ESPERAS_NOSSAS = [10_000, 30_000, 120_000];
const ESPERA_INICIAL_FORA = 10_000;
const ESPERA_MAXIMA_FORA = 5 * 60_000;

/** 15.1: network, timeout, 429 or 5xx of the provider. A refusal or a wrong format is not. */
export function falhaPassageira(e: unknown): boolean {
  const erro = e as { name?: string; passageira?: boolean } | null;
  return erro?.passageira === true || erro?.name === "TimeoutError" || erro?.name === "AbortError";
}

/** One more try inside the turn: the provider failed, or answered with nothing. The queue still judges by `falhaPassageira`. */
export const valeRepetirNoTurno = (e: unknown) => falhaPassageira(e) || (e as { vazia?: boolean } | null)?.vazia === true;

export type AposFalha = { acao: "tentar" | "desistir"; esperaMs: number; abrirPedido: boolean };

export function aposFalha(f: {
  classe: ClasseDeFalha;
  /** Failures so far, this one included. */
  falhas: number;
  /** A team order never expires (spec 6.5). */
  ordemDoTime: boolean;
  desdeAPrimeiraMs: number;
}): AposFalha {
  if (f.classe === "nossa") {
    if (f.falhas >= TENTATIVAS_NOSSAS) return { acao: "desistir", esperaMs: 0, abrirPedido: true };
    return { acao: "tentar", esperaMs: ESPERAS_NOSSAS[f.falhas - 1], abrirPedido: false };
  }
  const esperaMs = Math.min(ESPERA_INICIAL_FORA * 2 ** (f.falhas - 1), ESPERA_MAXIMA_FORA);
  // `abrirPedido` is true exactly once: at the third failure, or when giving up before it.
  if (!f.ordemDoTime && f.desdeAPrimeiraMs >= INSISTENCIA_MS) {
    return { acao: "desistir", esperaMs: 0, abrirPedido: f.falhas < FALHA_QUE_CHAMA };
  }
  return { acao: "tentar", esperaMs, abrirPedido: f.falhas === FALHA_QUE_CHAMA };
}

/** A stage starts only if its ceiling fits in what is left of the call (F3); otherwise it is not a failure. */
export const TETO_DA_ETAPA_MS = { midia: 30_000, cerebro: 60_000, envio: 30_000 } as const;
/** The worker route has maxDuration 300 and stops by itself here (F3). */
export const ORCAMENTO_DA_CHAMADA_MS = 270_000;

export function cabeNaChamada(etapa: keyof typeof TETO_DA_ETAPA_MS, gastoMs: number, orcamentoMs = ORCAMENTO_DA_CHAMADA_MS): boolean {
  return gastoMs + TETO_DA_ETAPA_MS[etapa] <= orcamentoMs;
}
