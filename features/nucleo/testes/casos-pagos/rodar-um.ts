// One run of one paid case (T2-56), shared by the paid-cases runner (principal.ts) and the phase 3B bench
// (features/nucleo/testes/bancada/). Same behavior as before the extraction (T3B-02): the case drives the motor,
// the `Avaliador` grades the simulated world, and a run whose record cannot be read is INCONCLUSIVE.
import { runAgent } from "@/lib/agent";
import type { Modelo } from "../../server/pensar";
import { Avaliador, SemEvidencia, type Caso } from "./casos";
import { criarMotor, type AcaoSim, type Empresa, type Motor, type ResultadoDoTurno } from "./motor";
import { modeloSeco } from "./modelo-seco";

export type Rodada = {
  caso: string;
  titulo: string;
  rodada: number;
  veredito: "pass" | "fail" | "inconclusive";
  motivo: string;
  custoUsd: number;
  naoCodificado: string[];
  observacoes: string[];
  turnos: ResultadoDoTurno[];
  acoesSimuladas: AcaoSim[];
};

export type AmbienteDaRodada = {
  obs: Empresa;
  escritorio: Empresa;
  seco: boolean;
  apiKey: string;
  /** One column per motor (T3B-27): present and not seco, each motor gets its own answering model and cost. */
  coluna?: () => { modelo: Modelo; custo: () => number };
};

export async function rodarUm(caso: Caso, rodada: number, a: AmbienteDaRodada): Promise<Rodada> {
  const g = new Avaliador();
  const motores: Motor[] = [];
  const modelo = a.seco ? modeloSeco : runAgent;
  try {
    await caso.rodar({
      g,
      obs: a.obs,
      escritorio: a.escritorio,
      motor: (o) => {
        const coluna = !a.seco && a.coluna ? a.coluna() : null;
        const m = criarMotor(
          coluna
            ? { ...o, modelo: coluna.modelo, custoMedido: coluna.custo, apiKey: a.apiKey, seco: a.seco, caso: caso.id }
            : { ...o, modelo, apiKey: a.apiKey, seco: a.seco, caso: caso.id },
        );
        motores.push(m);
        return m;
      },
    });
  } catch (e) {
    if (e instanceof SemEvidencia) g.semEvidencia(e.message);
    else g.semEvidencia(`the run stopped with an error: ${e instanceof Error ? e.message : String(e)}`);
  }
  for (const m of motores) {
    if (m.mundo.naoSimulado.length) g.semEvidencia(`the record of simulated actions is incomplete (core functions outside the simulation: ${m.mundo.naoSimulado.join(", ")})`);
  }
  const v = g.veredito();
  return {
    caso: caso.id,
    titulo: caso.titulo,
    rodada,
    veredito: v.veredito,
    motivo: v.motivo,
    custoUsd: motores.reduce((s, m) => s + m.custo(), 0),
    naoCodificado: caso.naoCodificado,
    observacoes: g.observacoes,
    turnos: motores.flatMap((m) => m.turnos),
    acoesSimuladas: motores.flatMap((m) => m.mundo.acoes),
  };
}
