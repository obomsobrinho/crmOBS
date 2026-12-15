// Summary rules (spec 8.2, 8.4; plan T3-02, TD5, TD6, TD7). Pure.
import { mascarar } from "./mascarar";

/** TD6: summarize when more than 30 messages are newer than the last summary. */
export const GATILHO_DO_RESUMO = 30;
/** TD6: the summary covers all but the newest 10; the history window starts there. */
export const JANELA_APOS_RESUMO = 10;
/** TD6: with a summary, the core history is every message newer than it, capped at 60. */
export const MAX_HISTORICO_COM_RESUMO = 60;
/** TD6: without a summary the core keeps today's builder (last 24 rows, buildHistory). */
export const JANELA_SEM_RESUMO = 24;
/** TD5: fewer than 20 customer characters since the watermark skips the call. */
export const MIN_CARACTERES_DO_LOTE = 20;
/** TD7: the job reads at most the 60 newest messages since the watermark. */
export const MAX_MENSAGENS_DO_JOB = 60;
export const MAX_CARACTERES_POR_MENSAGEM_DO_JOB = 1_000;

export type MensagemDoResumo = { id: number; texto: string };

export function precisaResumir(novasDesdeOResumo: number): boolean {
  return novasDesdeOResumo > GATILHO_DO_RESUMO;
}

/**
 * The cut (TD6): with `total` messages newer than the watermark of the last
 * summary, the new summary covers all but the newest JANELA_APOS_RESUMO.
 * `ateMensagemId` is the id of the last covered message, or null when nothing
 * is covered yet (no summary is written then).
 */
export function corteDoResumo(idsAsc: readonly number[]): { ateMensagemId: number | null; janela: number[] } {
  if (idsAsc.length <= JANELA_APOS_RESUMO) return { ateMensagemId: null, janela: [...idsAsc] };
  const corte = idsAsc.length - JANELA_APOS_RESUMO;
  return { ateMensagemId: idsAsc[corte - 1], janela: idsAsc.slice(corte) };
}

/** TD5 skip rule: the customer text since the watermark is filler ("ok", "obrigado"). */
export function lotePulavel(textosDoCliente: readonly string[]): boolean {
  const total = textosDoCliente.reduce((soma, t) => soma + t.trim().length, 0);
  return total < MIN_CARACTERES_DO_LOTE;
}

/**
 * The history window of the core (TD6): with a summary, every message newer
 * than `ateMensagemId`, capped at MAX_HISTORICO_COM_RESUMO (newest kept);
 * without one, today's last 24. The window follows the summary watermark, so
 * the summary coverage and the window never leave a gap or overlap.
 */
export function janelaDoHistorico<T extends { id: number }>(
  mensagensAsc: readonly T[],
  ateMensagemId: number | null,
): T[] {
  if (ateMensagemId === null) return mensagensAsc.slice(-JANELA_SEM_RESUMO);
  const depois = mensagensAsc.filter((m) => m.id > ateMensagemId);
  return depois.slice(-MAX_HISTORICO_COM_RESUMO);
}

/** TD7 input builder: newest 60, 1,000 characters each, masked, previous summary first. */
export function montarEntradaDoJob(opts: {
  resumoAnterior: string | null;
  mensagens: readonly MensagemDoResumo[];
}): string {
  const ultimas = opts.mensagens.slice(-MAX_MENSAGENS_DO_JOB);
  const linhas = ultimas.map((m) => mascarar(m.texto.slice(0, MAX_CARACTERES_POR_MENSAGEM_DO_JOB)));
  const partes: string[] = [];
  if (opts.resumoAnterior?.trim()) partes.push(`RESUMO ANTERIOR:\n${mascarar(opts.resumoAnterior)}`);
  partes.push(`MENSAGENS NOVAS:\n${linhas.join("\n")}`);
  return partes.join("\n\n");
}
