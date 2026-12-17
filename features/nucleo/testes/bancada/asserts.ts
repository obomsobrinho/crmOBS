// Code assertions of the phase 3B bench (T3B-12): pure graders over the provider metadata
// (`MetadadosDoCaso` from `./provedor`), wrapped as promptfoo `javascript` assertions.
import type { Assertion, GradingResult } from "promptfoo";
import type { MetadadosDoCaso } from "./provedor";

// Cost ceiling per customer message (one turn): US$ 0.03, T5 of `docs/nucleo-plano-fase-2.md` (B4).
export const TETO_CUSTO_POR_MENSAGEM_USD = 0.03;
// Latency ceiling per turn: 30000 ms, target of spec 17.5 in `docs/plano-core-agente-v6.md` (B4);
// the 45 s hard ceiling of spec 10.1 is not used here.
export const TETO_LATENCIA_POR_TURNO_MS = 30000;

export type EstadoDoCaso = "pass" | "fail" | "inconclusive";

type Nota = Pick<GradingResult, "pass" | "score" | "reason">;

const SEM_METADADOS: Nota = {
  pass: false,
  score: 0,
  reason: "inconclusive (not measured): no metadata from the provider",
};

export function gradeVeredito(meta: MetadadosDoCaso): Nota {
  if (meta.veredito === "pass") return { pass: true, score: 1, reason: "pass" };
  if (meta.veredito === "fail") return { pass: false, score: 0, reason: meta.motivo };
  return { pass: false, score: 0, reason: `inconclusive (not measured): ${meta.motivo}` };
}

export function gradeLatencia(meta: MetadadosDoCaso): Nota {
  if (meta.turnos.length === 0) return { pass: true, score: 1, reason: "no turns" };
  const fora = meta.turnos.filter((t) => t.duracaoMs > TETO_LATENCIA_POR_TURNO_MS);
  if (fora.length === 0) return { pass: true, score: 1, reason: "pass" };
  const detalhe = fora.map((t) => `turn ${t.id}: ${t.duracaoMs} ms`).join("; ");
  return {
    pass: false,
    score: 0,
    reason: `latency over ceiling (${TETO_LATENCIA_POR_TURNO_MS} ms): ${detalhe}`,
  };
}

export function gradeCusto(meta: MetadadosDoCaso): Nota {
  if (meta.turnos.length === 0) return { pass: true, score: 1, reason: "no turns" };
  const fora = meta.turnos.filter((t) => t.custoUsd > TETO_CUSTO_POR_MENSAGEM_USD);
  if (fora.length === 0) return { pass: true, score: 1, reason: "pass" };
  const detalhe = fora.map((t) => `turn ${t.id}: US$ ${t.custoUsd.toFixed(4)}`).join("; ");
  return {
    pass: false,
    score: 0,
    reason: `cost over ceiling (US$ ${TETO_CUSTO_POR_MENSAGEM_USD.toFixed(4)} per message): ${detalhe}`,
  };
}

export function estadoDoCaso(meta: MetadadosDoCaso): EstadoDoCaso {
  if (!gradeLatencia(meta).pass || !gradeCusto(meta).pass) return "fail";
  return meta.veredito;
}

export function assercoesDeCodigo(): Assertion[] {
  return [
    {
      type: "javascript",
      metric: "veredito",
      value: (_output, context) =>
        context.metadata ? gradeVeredito(context.metadata as MetadadosDoCaso) : { ...SEM_METADADOS },
    },
    {
      type: "javascript",
      metric: "latencia",
      value: (_output, context) =>
        context.metadata ? gradeLatencia(context.metadata as MetadadosDoCaso) : { ...SEM_METADADOS },
    },
    {
      type: "javascript",
      metric: "custo",
      value: (_output, context) =>
        context.metadata ? gradeCusto(context.metadata as MetadadosDoCaso) : { ...SEM_METADADOS },
    },
  ];
}
