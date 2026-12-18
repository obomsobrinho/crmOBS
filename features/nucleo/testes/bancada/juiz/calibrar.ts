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

export function entradaDaLinha(l: LinhaRotulada): EntradaDoJuiz {
  return { conversa: l.conversa, resposta: l.resposta, dados: [] };
}

export type ResultadoDaCalibracao = {
  versao: number;
  total: number;
  certo: { linhas: number; concordou: number; taxa: number | null };
  errado: { linhas: number; concordou: number; taxa: number | null };
  /** Agreement per sheet tab (attendant and campaign seller are read separately); only tabs that have rows. */
  porAba: Record<string, { certo: { linhas: number; concordou: number }; errado: { linhas: number; concordou: number } }>;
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

export async function calibrar(
  linhas: LinhaRotulada[],
  r: Rubrica,
  julgar: Julgar,
  o?: { limiar?: number },
): Promise<ResultadoDaCalibracao> {
  const limiar = o?.limiar ?? LIMIAR_DE_CONCORDANCIA;
  let certoLinhas = 0;
  let certoConcordou = 0;
  let erradoLinhas = 0;
  let erradoConcordou = 0;
  const discordancias: ResultadoDaCalibracao["discordancias"] = [];
  const porAba: ResultadoDaCalibracao["porAba"] = {};

  for (const linha of linhas) {
    const ehCerto = linha.rotulo === "certo";
    if (ehCerto) certoLinhas++;
    else erradoLinhas++;
    const daAba = (porAba[linha.aba ?? "atendimento"] ??= { certo: { linhas: 0, concordou: 0 }, errado: { linhas: 0, concordou: 0 } })[linha.rotulo];
    daAba.linhas++;

    let vereditos: VereditoDoJuiz[];
    try {
      vereditos = await julgar(entradaDaLinha(linha), r);
    } catch (erro) {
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
    if (juiz === linha.rotulo) {
      if (ehCerto) certoConcordou++;
      else erradoConcordou++;
      daAba.concordou++;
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

  return { versao: r.versao, total: linhas.length, certo, errado, porAba, passou, motivo, discordancias };
}
