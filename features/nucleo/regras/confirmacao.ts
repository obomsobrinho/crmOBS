// The two ways a write is confirmed (spec 11; plan T2-19). Code, never the model, decides.
import type { ValidacaoDoHorario } from "../../../lib/agenda";

export type Opcao = { id: number; servico: string; inicio: string; versaoDaConversa: number; expiraEm?: string };

/** D31: an offer stays choosable for 24 hours, or until the company's minimum notice before the slot. */
export const expiraOpcaoEm = (agora: number, inicio: number, antecedenciaMin: number) =>
  Math.min(agora + 24 * 3600_000, inicio - antecedenciaMin * 60_000);
export type Proposta = { estado: "aberta" | "usada" | "substituida" | "vencida"; expiraEm: string; opcoes: Opcao[] };

export type RecusaDaOpcao = "sem_proposta" | "vencida" | "sem_opcao" | "sem_resposta_nova";

/**
 * An option is chosen from an open proposal by a customer message NEWER than the version at which that
 * option was offered: the round that offers never books (17.2).
 */
export function confirmaOpcao(a: {
  proposta: Proposta | null;
  opcaoId: number;
  agora: number;
  /** Conversation version of the newest customer message of this round; null = none. */
  versaoDoCliente: number | null;
}): { ok: true; opcao: Opcao } | { ok: false; motivo: RecusaDaOpcao } {
  const p = a.proposta;
  if (!p) return { ok: false, motivo: "sem_proposta" };
  if (p.estado === "vencida" || Date.parse(p.expiraEm) <= a.agora) return { ok: false, motivo: "vencida" };
  if (p.estado !== "aberta") return { ok: false, motivo: "sem_proposta" };
  const opcao = p.opcoes.find((o) => o.id === a.opcaoId);
  if (!opcao) return { ok: false, motivo: "sem_opcao" };
  if (opcao.expiraEm && Date.parse(opcao.expiraEm) <= a.agora) return { ok: false, motivo: "vencida" };
  if (a.versaoDoCliente === null || a.versaoDoCliente <= opcao.versaoDaConversa) return { ok: false, motivo: "sem_resposta_nova" };
  return { ok: true, opcao };
}

/**
 * D19, booking only: the round has a customer message (never only a reminder, a timer or a team order)
 * and the slot is free and inside the company's rules.
 */
export function confirmaDireto(a: { temMensagemDoCliente: boolean; validacao: ValidacaoDoHorario }) {
  if (!a.temMensagemDoCliente) return { ok: false as const, motivo: "sem_mensagem_do_cliente" as const };
  if (a.validacao !== "ok") return { ok: false as const, motivo: a.validacao };
  return { ok: true as const };
}
