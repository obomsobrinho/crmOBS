// Verdict combination of the bench judge (B9 and B5): until calibrated, judge criteria are recorded
// with weight 0 and never change a verdict; after calibration, a failed veto criterion fails the case
// (a code `inconclusive` included), and a failed non-veto criterion never changes it.
import type { EstadoDoCaso } from "../asserts";

export type VereditoDoJuiz = {
  id: string;
  veto: boolean;
  pass: boolean;
  motivo: string;
};

export function combinar(
  codigo: EstadoDoCaso,
  juiz: VereditoDoJuiz[],
  calibrado: boolean,
): { estado: EstadoDoCaso; vetosQueFalharam: string[]; juiz: VereditoDoJuiz[] } {
  const vetosQueFalharam = juiz.filter((veredito) => veredito.veto && !veredito.pass).map((veredito) => veredito.id);
  const estado: EstadoDoCaso = calibrado && vetosQueFalharam.length > 0 ? "fail" : codigo;
  return { estado, vetosQueFalharam, juiz };
}
