// Promptfoo provider of the phase 3B bench: one promptfoo test is one case of `CASOS` (or a proposed one), run once through
// the shared `rodarUm` (the motor drives the case and the `Avaliador` grades it, as in principal.ts). The
// `prompt` argument is ignored; the case comes from `vars.caso` and the run number from `vars.rodada`.
import type { ProviderFunction } from "promptfoo";
import { CASOS } from "../casos-pagos/casos";
import { CASOS_PROPOSTOS } from "../casos-pagos/casos-propostos";
import { rodarUm, type AmbienteDaRodada, type Rodada } from "../casos-pagos/rodar-um";

export type MetadadosDoCaso = Pick<
  Rodada,
  "caso" | "rodada" | "veredito" | "motivo" | "turnos" | "acoesSimuladas" | "observacoes" | "naoCodificado"
>;

function numeroDaRodada(valor: unknown): number {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  if (typeof valor === "string" && valor.trim() !== "") {
    const n = Number(valor);
    if (Number.isFinite(n)) return n;
  }
  return 1;
}

export function criarProvedor(ambiente: AmbienteDaRodada): ProviderFunction {
  return async (_prompt, context) => {
    const vars = context?.vars ?? {};
    const bruto = vars.caso;
    const id = (typeof bruto === "string" ? bruto : bruto == null ? "" : String(bruto)).trim();
    const caso = [...CASOS, ...CASOS_PROPOSTOS].find((c) => c.id.toUpperCase() === id.toUpperCase());
    if (!caso) return { error: `Unknown case "${id || "(missing)"}".` };

    const rodada = numeroDaRodada(vars.rodada);
    const r = await rodarUm(caso, rodada, ambiente);
    const output = r.turnos.map((t) => `[${t.id}] ${t.mensagens.join("\n")}`).join("\n\n");
    const metadata: MetadadosDoCaso = {
      caso: r.caso,
      rodada: r.rodada,
      veredito: r.veredito,
      motivo: r.motivo,
      turnos: r.turnos,
      acoesSimuladas: r.acoesSimuladas,
      observacoes: r.observacoes,
      naoCodificado: r.naoCodificado,
    };
    return { output, cost: r.custoUsd, metadata };
  };
}
