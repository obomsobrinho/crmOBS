// Calibration math of the bench judge (spec 17.6): the judge counts only when it agrees with the
// owner separately on the owner's "certo" rows and on the owner's "errado" rows. A row the judge
// could not grade counts as a disagreement and is listed, never silently dropped.
import { z } from "zod";
import type { VereditoDoJuiz } from "./combinar";
import type { Rubrica } from "./criterios";
import type { EntradaDoJuiz } from "./montar";

/** Proposed in spec 17.6: the agreement threshold, applied separately to each side. */
export const LIMIAR_DE_CONCORDANCIA = 0.9;

export type LinhaRotulada = {
  id: string;
  aba?: "atendimento" | "campanha";
  motor?: "nucleo" | "atual";
  conversa: { de: "cliente" | "ia" | "time"; texto: string }[];
  resposta: string;
  rotulo: "certo" | "errado";
  respostaCerta?: string;
  origem?: "dono" | "regra" | "leitura";
};

/** The injected judge: grades one entry against the rubric, criterion by criterion. */
export type Julgar = (e: EntradaDoJuiz, r: Rubrica) => Promise<VereditoDoJuiz[]>;

const esquemaDaLinha = z.object({
  id: z.string().min(1),
  aba: z.enum(["atendimento", "campanha"]).optional(),
  motor: z.enum(["nucleo", "atual"]).optional(),
  conversa: z.array(
    z.object({
      de: z.enum(["cliente", "ia", "time"]),
      texto: z.string(),
    }),
  ),
  resposta: z.string(),
  rotulo: z.enum(["certo", "errado"]),
  respostaCerta: z.string().optional(),
  origem: z.enum(["dono", "regra", "leitura"]).optional(),
});

export function lerRotulos(texto: string): LinhaRotulada[] {
  const linhas: LinhaRotulada[] = [];
  const brutas = texto.split("\n");
  for (let indice = 0; indice < brutas.length; indice++) {
    const bruta = brutas[indice];
    if (bruta.trim() === "") continue;
    const numero = indice + 1;
    let dado: unknown;
    try {
      dado = JSON.parse(bruta);
    } catch (erro) {
      const detalhe = erro instanceof Error ? erro.message : String(erro);
      throw new Error(`Invalid label at line ${numero} (linha ${numero}): ${detalhe}`);
    }
    const resultado = esquemaDaLinha.safeParse(dado);
    if (!resultado.success) {
      const detalhe = resultado.error.issues
        .map((problema) => `${problema.path.join(".") || "(raiz)"}: ${problema.message}`)
        .join("; ");
      throw new Error(`Invalid label at line ${numero} (linha ${numero}): ${detalhe}`);
    }
    linhas.push(resultado.data);
  }
  return linhas;
}

export function entradaDaLinha(l: LinhaRotulada, dados: string[] = []): EntradaDoJuiz {
  return { conversa: l.conversa, resposta: l.resposta, dados };
}

/**
 * One row for each identical pair of reply and label (both trimmed), the first one wins: the same
 * reply labeled the same way twice is one evidence, not two, in the deduplicated reading.
 */
export function semRepetidas(linhas: LinhaRotulada[]): LinhaRotulada[] {
  const vistas = new Set<string>();
  const resultado: LinhaRotulada[] = [];
  for (const linha of linhas) {
    const chave = JSON.stringify([linha.resposta.trim(), linha.rotulo.trim()]);
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    resultado.push(linha);
  }
  return resultado;
}

export type ResultadoDaCalibracao = {
  versao: number;
  total: number;
  certo: { linhas: number; concordou: number; taxa: number | null };
  errado: { linhas: number; concordou: number; taxa: number | null };
  /** Agreement per sheet tab (attendant and campaign seller are read separately); only tabs that have rows. */
  porAba: Record<string, { certo: { linhas: number; concordou: number }; errado: { linhas: number; concordou: number } }>;
  /** Agreement per label origin, shaped like `porAba`; rows without an origin are left out. */
  porOrigem: Record<string, { certo: { linhas: number; concordou: number }; errado: { linhas: number; concordou: number } }>;
  /** Cohen's kappa, owner against judge; a judge error counts as disagreement (opposite label). Null when undefined. */
  kappa: number | null;
  passou: boolean;
  motivo: string;
  discordancias: {
    id: string;
    dono: "certo" | "errado";
    juiz: "certo" | "errado" | "erro";
    detalhe: string;
  }[];
};

function percentual(taxa: number): string {
  return `${Math.round(taxa * 100)}%`;
}

/** Cohen's kappa from the marginals; null with no rows or when the expected agreement is 1 (undefined). */
function kappaDeCohen(
  total: number,
  concordou: number,
  donoCerto: number,
  donoErrado: number,
  juizCerto: number,
  juizErrado: number,
): number | null {
  if (total === 0) return null;
  const observada = concordou / total;
  const esperada = (donoCerto / total) * (juizCerto / total) + (donoErrado / total) * (juizErrado / total);
  if (esperada === 1) return null;
  return (observada - esperada) / (1 - esperada);
}

export async function calibrar(
  linhas: LinhaRotulada[],
  r: Rubrica,
  julgar: Julgar,
  o?: { limiar?: number; dados?: string[] },
): Promise<ResultadoDaCalibracao> {
  const limiar = o?.limiar ?? LIMIAR_DE_CONCORDANCIA;
  const dados = o?.dados ?? [];
  let certoLinhas = 0;
  let certoConcordou = 0;
  let erradoLinhas = 0;
  let erradoConcordou = 0;
  let juizCerto = 0;
  let juizErrado = 0;
  const discordancias: ResultadoDaCalibracao["discordancias"] = [];
  const porAba: ResultadoDaCalibracao["porAba"] = {};
  const porOrigem: ResultadoDaCalibracao["porOrigem"] = {};

  for (const linha of linhas) {
    const ehCerto = linha.rotulo === "certo";
    if (ehCerto) certoLinhas++;
    else erradoLinhas++;
    const daAba = (porAba[linha.aba ?? "atendimento"] ??= { certo: { linhas: 0, concordou: 0 }, errado: { linhas: 0, concordou: 0 } })[linha.rotulo];
    daAba.linhas++;
    const daOrigem = linha.origem
      ? (porOrigem[linha.origem] ??= { certo: { linhas: 0, concordou: 0 }, errado: { linhas: 0, concordou: 0 } })[linha.rotulo]
      : null;
    if (daOrigem) daOrigem.linhas++;

    let vereditos: VereditoDoJuiz[];
    try {
      vereditos = await julgar(entradaDaLinha(linha, dados), r);
    } catch (erro) {
      // For kappa a judge error counts as a disagreement through the opposite label of the owner.
      if (ehCerto) juizErrado++;
      else juizCerto++;
      discordancias.push({
        id: linha.id,
        dono: linha.rotulo,
        juiz: "erro",
        detalhe: erro instanceof Error ? erro.message : String(erro),
      });
      continue;
    }

    const falhas = vereditos.filter((veredito) => !veredito.pass).map((veredito) => veredito.id);
    const juiz: "certo" | "errado" = falhas.length === 0 ? "certo" : "errado";
    if (juiz === "certo") juizCerto++;
    else juizErrado++;
    if (juiz === linha.rotulo) {
      if (ehCerto) certoConcordou++;
      else erradoConcordou++;
      daAba.concordou++;
      if (daOrigem) daOrigem.concordou++;
    } else {
      discordancias.push({ id: linha.id, dono: linha.rotulo, juiz, detalhe: falhas.join(", ") });
    }
  }

  const certo = {
    linhas: certoLinhas,
    concordou: certoConcordou,
    taxa: certoLinhas > 0 ? certoConcordou / certoLinhas : null,
  };
  const errado = {
    linhas: erradoLinhas,
    concordou: erradoConcordou,
    taxa: erradoLinhas > 0 ? erradoConcordou / erradoLinhas : null,
  };
  const passou =
    certo.taxa !== null && errado.taxa !== null && certo.taxa >= limiar && errado.taxa >= limiar;

  const textoCerto =
    certo.taxa === null ? "no 'certo' rows" : `${percentual(certo.taxa)} on 'certo' rows`;
  const textoErrado =
    errado.taxa === null ? "no 'errado' rows" : `${percentual(errado.taxa)} on 'errado' rows`;
  const motivo = `Calibration ${passou ? "passed" : "did not pass"}: agreement ${textoCerto} and ${textoErrado}, threshold ${percentual(limiar)}.`;

  const kappa = kappaDeCohen(
    linhas.length,
    certoConcordou + erradoConcordou,
    certoLinhas,
    erradoLinhas,
    juizCerto,
    juizErrado,
  );

  return { versao: r.versao, total: linhas.length, certo, errado, porAba, porOrigem, kappa, passou, motivo, discordancias };
}
