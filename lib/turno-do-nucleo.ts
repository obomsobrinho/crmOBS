// What the agent core injects into `processTurn` (docs/plano-core-agente-v6.md, 4 and 18). Absent, the
// current engine runs exactly as before (owner, 2026-12-11: minimal refactor behind a golden trace).
import type { createServiceClient } from "@/lib/supabase/service";

export type NucleoDoTurno = {
  /** `observa`: a client that records writes instead of doing them. */
  svc?: ReturnType<typeof createServiceClient>;
  /** `observa`: no WhatsApp notice leaves. */
  semAvisos?: boolean;
  modeloTimeoutMs?: number;
  buscaTimeoutMs?: number;
  /** Cleaning and masking of what the model reads (F11, F13): the batch and the history. */
  prepararTexto?: (texto: string) => string;
  /** Q4: replies in the last hour counted from the outbox, not from `chat_messages` rows. */
  respostasNaHora?: () => Promise<number>;
};
