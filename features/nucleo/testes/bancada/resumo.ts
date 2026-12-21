// Pure summary of one bench run and comparison against a saved baseline (T3B-14):
// pass^k over the runs of each case, set scores, p95 latency and the regression
// delta. No I/O and no clock: the time arrives as an argument.
import type { EstadoDoCaso } from "./asserts";
import { conjuntoDe } from "./conjuntos";
import type { Conjunto } from "./conjuntos";

export type EntradaDoResumo = {
  caso: string;
  rodada: number;
  estado: EstadoDoCaso;
  motivo: string;
  custoUsd: number;
  duracoesMs: number[];
};

export type ResumoDoCaso = {
  caso: string;
  conjunto: Conjunto;
  rodadas: number;
  passou: number;
  falhou: number;
  inconclusivo: number;
  estado: EstadoDoCaso;
  custoUsd: number;
  p95Ms: number | null;
  motivos: string[];
};

export type ResumoDoConjunto = {
  conjunto: Conjunto;
  casos: number;
  passaram: number;
  score: number;
  naoMedidos: string[];
};

export type Resumo = {
  versao: 1;
  em: string;
  k: number;
  casos: ResumoDoCaso[];
  conjuntos: ResumoDoConjunto[];
  custoUsd: number;
};

export type Comparacao = {
  pioraram: { caso: string; antes: EstadoDoCaso; depois: EstadoDoCaso }[];
  deltaScore: Partial<Record<Conjunto, number>>;
  semBase: string[];
};

const ORDEM_DOS_CONJUNTOS: readonly Conjunto[] = ["regressao", "capacidade"];

// pass > inconclusive > fail: a case got worse when it moved down this order.
const POSTO_DO_ESTADO: Record<EstadoDoCaso, number> = {
  pass: 2,
  inconclusive: 1,
  fail: 0,
};

function estadoAgregado(
  falhou: number,
  inconclusivo: number,
): EstadoDoCaso {
  if (falhou > 0) return "fail";
  if (inconclusivo > 0) return "inconclusive";
  return "pass";
}

function p95(duracoesMs: readonly number[]): number | null {
  if (duracoesMs.length === 0) return null;
  const ordenadas = [...duracoesMs].sort((a, b) => a - b);
  return ordenadas[Math.ceil(0.95 * ordenadas.length) - 1];
}

export function resumir(
  entradas: EntradaDoResumo[],
  o: { em: string; k: number; capacidade?: readonly string[] },
): Resumo {
  const porCaso = new Map<string, ResumoDoCaso>();
  const duracoesPorCaso = new Map<string, number[]>();

  for (const entrada of entradas) {
    let caso = porCaso.get(entrada.caso);
    if (caso === undefined) {
      caso = {
        caso: entrada.caso,
        conjunto: conjuntoDe(entrada.caso, o.capacidade),
        rodadas: 0,
        passou: 0,
        falhou: 0,
        inconclusivo: 0,
        estado: "pass",
        custoUsd: 0,
        p95Ms: null,
        motivos: [],
      };
      porCaso.set(entrada.caso, caso);
      duracoesPorCaso.set(entrada.caso, []);
    }

    caso.rodadas += 1;
    if (entrada.estado === "pass") caso.passou += 1;
    else if (entrada.estado === "fail") caso.falhou += 1;
    else caso.inconclusivo += 1;

    if (entrada.estado !== "pass" && !caso.motivos.includes(entrada.motivo)) {
      caso.motivos.push(entrada.motivo);
    }

    caso.custoUsd += entrada.custoUsd;
    duracoesPorCaso.get(entrada.caso)?.push(...entrada.duracoesMs);
  }

  const casos: ResumoDoCaso[] = [];
  let custoUsd = 0;
  for (const caso of porCaso.values()) {
    caso.estado = estadoAgregado(caso.falhou, caso.inconclusivo);
    caso.p95Ms = p95(duracoesPorCaso.get(caso.caso) ?? []);
    custoUsd += caso.custoUsd;
    casos.push(caso);
  }

  const conjuntos: ResumoDoConjunto[] = [];
  for (const conjunto of ORDEM_DOS_CONJUNTOS) {
    const doConjunto = casos.filter((c) => c.conjunto === conjunto);
    if (doConjunto.length === 0) continue;
    const passaram = doConjunto.filter((c) => c.estado === "pass").length;
    conjuntos.push({
      conjunto,
      casos: doConjunto.length,
      passaram,
      score: doConjunto.length === 0 ? 0 : passaram / doConjunto.length,
      naoMedidos: doConjunto
        .filter((c) => c.estado === "inconclusive")
        .map((c) => c.caso),
    });
  }

  return { versao: 1, em: o.em, k: o.k, casos, conjuntos, custoUsd };
}

export function comparar(atual: Resumo, base: Resumo): Comparacao {
  const naBase = new Map(base.casos.map((c) => [c.caso, c]));
  const naBasePorConjunto = new Map(
    base.conjuntos.map((c) => [c.conjunto, c]),
  );

  const pioraram: Comparacao["pioraram"] = [];
  const semBase: string[] = [];

  for (const caso of atual.casos) {
    const antes = naBase.get(caso.caso);
    if (antes === undefined) {
      semBase.push(caso.caso);
      continue;
    }
    if (caso.conjunto !== "regressao") continue;
    if (POSTO_DO_ESTADO[caso.estado] < POSTO_DO_ESTADO[antes.estado]) {
      pioraram.push({ caso: caso.caso, antes: antes.estado, depois: caso.estado });
    }
  }

  const deltaScore: Partial<Record<Conjunto, number>> = {};
  for (const conjuntoResumo of atual.conjuntos) {
    const daBase = naBasePorConjunto.get(conjuntoResumo.conjunto);
    if (daBase !== undefined) {
      deltaScore[conjuntoResumo.conjunto] =
        conjuntoResumo.score - daBase.score;
    }
  }

  return { pioraram, deltaScore, semBase };
}

export type ColunaDoResumo =
  | { modelo?: string; empresa?: string; k?: number; totalUsd?: number; resumo: Resumo }
  | (Resumo & { modelo?: string; empresa?: string; totalUsd?: number });

type ColunaNormalizada = { modelo: string; empresa: string; k: number; resumo: Resumo; totalUsd: number };

function normalizarColuna(coluna: ColunaDoResumo): ColunaNormalizada {
  const resumo: Resumo = "resumo" in coluna && coluna.resumo ? coluna.resumo : (coluna as Resumo);
  const registro = coluna as { modelo?: unknown; empresa?: unknown; k?: unknown; totalUsd?: unknown };
  return {
    modelo: typeof registro.modelo === "string" && registro.modelo !== "" ? registro.modelo : "atual",
    empresa: typeof registro.empresa === "string" ? registro.empresa : "",
    k: typeof registro.k === "number" ? registro.k : resumo.k,
    resumo,
    totalUsd: typeof registro.totalUsd === "number" ? registro.totalUsd : resumo.custoUsd,
  };
}

function semPipe(texto: string): string {
  return texto.replaceAll("|", "/");
}

function textoDoScore(resumo: Resumo, conjunto: Conjunto): string {
  const info = resumo.conjuntos.find((c) => c.conjunto === conjunto);
  if (!info) return "-";
  return `${Math.round(info.score * 100)}% (${info.passaram}/${info.casos})`;
}

/**
 * One table over saved bench outputs (T3B-27): one line per file (model, company, k, both set scores,
 * cases not measured, total cost and the highest p95 latency), then one line per case with its state in
 * each file. Files with different k or company are refused.
 */
export function tabelaDeColunas(colunasIn: readonly ColunaDoResumo[]): string {
  if (colunasIn.length === 0) throw new Error("--colunas: nenhum arquivo informado.");
  const colunas = colunasIn.map(normalizarColuna);

  const ks = [...new Set(colunas.map((c) => c.k))];
  if (ks.length > 1) throw new Error(`--colunas: os arquivos têm k diferentes (${ks.join(", ")}).`);
  const empresas = [...new Set(colunas.map((c) => c.empresa).filter((e) => e !== ""))];
  if (empresas.length > 1) throw new Error(`--colunas: os arquivos são de empresas diferentes (${empresas.join(", ")}).`);

  const linhas: string[] = [
    "| modelo | empresa | k | regressao | capacidade | nao medidos | custo US$ | maior p95 ms |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  for (const coluna of colunas) {
    const naoMedidos = coluna.resumo.conjuntos.flatMap((c) => c.naoMedidos);
    const p95s = coluna.resumo.casos.map((c) => c.p95Ms).filter((v): v is number => v !== null);
    linhas.push(
      `| ${semPipe(coluna.modelo)} | ${semPipe(coluna.empresa || "-")} | ${coluna.k} | ${textoDoScore(coluna.resumo, "regressao")} | ${textoDoScore(coluna.resumo, "capacidade")} | ${naoMedidos.length === 0 ? "-" : semPipe(naoMedidos.join(", "))} | US$ ${coluna.totalUsd.toFixed(4)} | ${p95s.length === 0 ? "-" : Math.max(...p95s)} |`,
    );
  }

  const ordemDosCasos: string[] = [];
  for (const coluna of colunas) {
    for (const caso of coluna.resumo.casos) {
      if (!ordemDosCasos.includes(caso.caso)) ordemDosCasos.push(caso.caso);
    }
  }
  linhas.push("");
  linhas.push(`| caso | ${colunas.map((c) => semPipe(c.modelo)).join(" | ")} |`);
  linhas.push(`| --- | ${colunas.map(() => "---").join(" | ")} |`);
  for (const id of ordemDosCasos) {
    const estados = colunas.map((c) => c.resumo.casos.find((caso) => caso.caso === id)?.estado ?? "-");
    linhas.push(`| ${semPipe(id)} | ${estados.join(" | ")} |`);
  }

  return linhas.join("\n");
}

export function tabelaDoResumo(r: Resumo, c?: Comparacao): string {
  const linhas: string[] = [
    "| case | set | runs | pass | fail | inconclusive | pass^k | cost | p95 ms | why |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];

  for (const caso of r.casos) {
    const porque = caso.motivos
      .map((motivo) => motivo.replaceAll("|", "/"))
      .join("; ");
    linhas.push(
      `| ${caso.caso} | ${caso.conjunto} | ${caso.rodadas} | ${caso.passou} | ${caso.falhou} | ${caso.inconclusivo} | ${caso.estado} | US$ ${caso.custoUsd.toFixed(4)} | ${caso.p95Ms === null ? "-" : caso.p95Ms} | ${porque} |`,
    );
  }

  for (const conjunto of r.conjuntos) {
    const percentual = `${Math.round(conjunto.score * 100)}%`;
    const medidos = `${conjunto.conjunto}: ${conjunto.passaram}/${conjunto.casos} (${percentual})`;
    linhas.push(
      conjunto.naoMedidos.length === 0
        ? medidos
        : `${medidos} not measured: ${conjunto.naoMedidos.join(", ")}`,
    );
  }

  if (c !== undefined) {
    for (const item of c.pioraram) {
      linhas.push(`WORSE ${item.caso}: ${item.antes} -> ${item.depois}`);
    }
    for (const conjunto of r.conjuntos) {
      const delta = c.deltaScore[conjunto.conjunto];
      if (delta === undefined) continue;
      const pontos = Math.round(delta * 100);
      const sinal = pontos >= 0 ? "+" : "";
      linhas.push(
        `delta ${conjunto.conjunto}: ${sinal}${pontos} percentage points`,
      );
    }
  }

  return linhas.join("\n");
}
