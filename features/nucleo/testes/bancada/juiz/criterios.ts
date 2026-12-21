// Rubric type and loader of the bench judge (phase 3B): the criteria the judge grades with, validated
// at the border. Until calibrated (B9), every criterion is recorded with weight 0 in `montar.ts`.
import { readFileSync } from "node:fs";
import { z } from "zod";

export type Criterio = {
  id: string;
  veto: boolean;
  texto: string;
  exemploPassa: string;
  exemploFalha: string;
};

export type Rubrica = {
  versao: number;
  nota?: string;
  criterios: Criterio[];
};

/** The one judge model (B8): a different family from the answering model (OpenAI). */
export const PROVEDOR_DO_JUIZ = "anthropic:messages:claude-sonnet-5-5";

/** One flag per rubric version (B9): versions 1 to 3 are not calibrated yet. */
export const JUIZ_CALIBRADO: Readonly<Record<number, boolean>> = { 1: false, 2: false, 3: false };

export function juizCalibrado(versao: number): boolean {
  return JUIZ_CALIBRADO[versao] === true;
}

const esquemaDoCriterio = z.object({
  id: z.string().min(1),
  veto: z.boolean(),
  texto: z.string().min(1),
  exemploPassa: z.string().min(1),
  exemploFalha: z.string().min(1),
});

const esquemaDaRubrica = z.object({
  versao: z.number().int(),
  nota: z.string().optional(),
  criterios: z.array(esquemaDoCriterio).min(1),
});

export function lerRubrica(dado: unknown): Rubrica {
  const resultado = esquemaDaRubrica.safeParse(dado);
  if (!resultado.success) {
    const detalhe = resultado.error.issues
      .map((problema) => `${problema.path.join(".") || "(raiz)"}: ${problema.message}`)
      .join("; ");
    throw new Error(`Rubrica inválida: ${detalhe}`);
  }
  const vistos = new Set<string>();
  for (const criterio of resultado.data.criterios) {
    if (vistos.has(criterio.id)) {
      throw new Error(`Rubrica inválida: id repetido "${criterio.id}"`);
    }
    vistos.add(criterio.id);
  }
  return resultado.data;
}

export function carregarRubrica(caminho: string): Rubrica {
  return lerRubrica(JSON.parse(readFileSync(caminho, "utf8")));
}
