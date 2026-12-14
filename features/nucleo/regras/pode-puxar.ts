// Gate 12.5 (plan T2-48): may the AI START a message? Answering the contact or the team never passes
// here, and the reminder of a booked appointment does not either (D15).
import type { BusinessHours } from "../../../lib/agent-prompt";
import { diaIsoSP } from "../../../lib/fuso";
import { podeFalar, type FatosDaFala } from "./pode-falar";
import { abertoAgora } from "./volta-do-time";

export type FatosDaPuxada = {
  agora: number;
  /** D18: required. */
  hours: BusinessHours | null;
  ultimaDoClienteEm: number | null;
  /** When the AI last started a message to this contact. */
  ultimaPuxadaEm: number | null;
  parouDePuxar: boolean;
  canalConectado: boolean;
  fala: FatosDaFala;
  /** W2: null = not applied. */
  janelaRecenteMs: number | null;
  tetoDiario: number | null;
  puxadasHoje: number;
};

export type MotivoDeNaoPuxar =
  | "fora_do_horario"
  | "recusou"
  | "ignorou"
  | "conversa_antiga"
  | "teto_diario"
  | "canal_desconectado"
  | "ia_nao_fala";

export function podePuxar(f: FatosDaPuxada): { pode: true } | { pode: false; motivo: MotivoDeNaoPuxar } {
  const nao = (motivo: MotivoDeNaoPuxar) => ({ pode: false as const, motivo });
  if (!podeFalar(f.fala).pode) return nao("ia_nao_fala");
  if (!f.canalConectado) return nao("canal_desconectado");
  if (f.parouDePuxar) return nao("recusou");
  // D10 (T13): the contact wrote nothing after the last message the AI started.
  if (f.ultimaPuxadaEm !== null && (f.ultimaDoClienteEm ?? 0) < f.ultimaPuxadaEm) return nao("ignorou");
  if (!f.hours || !abertoAgora(f.hours, f.agora)) return nao("fora_do_horario");
  if (f.janelaRecenteMs !== null && (f.ultimaDoClienteEm === null || f.agora - f.ultimaDoClienteEm > f.janelaRecenteMs)) {
    return nao("conversa_antiga");
  }
  const hoje = f.ultimaPuxadaEm !== null && diaIsoSP(f.ultimaPuxadaEm) === diaIsoSP(f.agora) ? Math.max(f.puxadasHoje, 1) : f.puxadasHoje;
  if (f.tetoDiario !== null && hoje >= f.tetoDiario) return nao("teto_diario");
  return { pode: true };
}
