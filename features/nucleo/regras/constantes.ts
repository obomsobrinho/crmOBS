// Numbers of the agent core, phase 2 (docs/nucleo-plano-fase-2.md). One place.

/** T5: per customer message, over every round and re-check. */
export const LIMITE_DE_CHAMADAS = 6;
export const LIMITE_DE_TEMPO_MS = 45_000;
export const LIMITE_DE_CUSTO_USD = 0.03;
/** 15.1: the one retry of a failed model call needs at least this much of the message's time. */
export const TEMPO_MINIMO_DA_REPETICAO_MS = 5_000;
/** F4. */
export const TEMPO_DA_FERRAMENTA_MS = 10_000;
export const TEMPO_DA_BUSCA_MS = 5_000;
/** D5. The trigger `nucleo_ao_chegar_evento` (migration `20261214135124_nucleo_fase_2`)
 *  repeats it as `interval '10 minutes'`: keep the two equal. */
export const VOLTA_DA_IA_MS = 10 * 60_000;
/** W1: the message after a held slot is released answers the customer's own request. */
export const PEDIDO_VENCEU_PASSA_NO_GATE = false;
/** W2: not decided numbers; `null` means "not applied". */
export const JANELA_DA_CONVERSA_RECENTE_MS: number | null = null;
export const TETO_DIARIO_DE_PUXADAS: number | null = null;
/** Spec 8.1: a customer message older than this carries its written time to the model. */
export const MARCA_DA_HORA_ESCRITA_MS = 30 * 60_000;
