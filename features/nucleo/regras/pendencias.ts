// Pending rules (spec 8.1 item 5, 8.4; plan T3-03). Pure. The duplicate check
// reuses mesmoAssunto (lib/fila-de-pedidos.ts), never a new matching rule.
// Business row 4 (plan section 11): a pending item stays valid for 14 days,
// then the AI stops treating it as open. One named constant, owner to confirm.
import { mesmoAssunto } from "../../../lib/fila-de-pedidos";

export const VALIDADE_DA_PENDENCIA_DIAS = 14;

export type PendenciaNova = { quer: string; ja_fez: string; falta: string };

export type PendenciaAberta = PendenciaNova & {
  id: number;
  vale_ate: string | null;
  resolvida_em: string | null;
};

export function valeAteDaPendencia(agora: number): string {
  return new Date(agora + VALIDADE_DA_PENDENCIA_DIAS * 86_400_000).toISOString();
}

/** An expired or resolved item is never returned to the model. */
export function pendenciaValida(p: Pick<PendenciaAberta, "vale_ate" | "resolvida_em">, agora: number): boolean {
  if (p.resolvida_em) return false;
  if (p.vale_ate === null) return true;
  const fim = Date.parse(p.vale_ate);
  return Number.isFinite(fim) && fim > agora;
}

export function pendenciasValidas(itens: readonly PendenciaAberta[], agora: number): PendenciaAberta[] {
  return itens.filter((p) => pendenciaValida(p, agora));
}

/**
 * A pending item about the same subject as an open help request is not created
 * (plan T3-03): the request is the live door for that subject. `mesmoAssunto`
 * compares subject words; the candidate text joins its three fields.
 */
export function filtrarPendenciasContraPedidos(
  itens: readonly PendenciaNova[],
  resumosDosPedidosAbertos: readonly string[],
): { aceitas: PendenciaNova[]; descartadas: PendenciaNova[] } {
  const aceitas: PendenciaNova[] = [];
  const descartadas: PendenciaNova[] = [];
  for (const item of itens) {
    const texto = `${item.quer} ${item.ja_fez} ${item.falta}`.trim();
    const duplicada = texto.length > 0 && resumosDosPedidosAbertos.some((r) => mesmoAssunto(texto, r));
    (duplicada ? descartadas : aceitas).push(item);
  }
  return { aceitas, descartadas };
}

/**
 * Resolution by id: only an item of this contact's open list closes. An id
 * outside the list (made up by the model, or from another contact) resolves
 * nothing; the SQL write function revalidates inside the transaction (TD9).
 */
export function resolverPendencias(
  abertas: readonly PendenciaAberta[],
  idsPedidos: readonly number[],
): { resolvidas: PendenciaAberta[]; ignorados: number[] } {
  const porId = new Map(abertas.map((p) => [p.id, p]));
  const resolvidas: PendenciaAberta[] = [];
  const ignorados: number[] = [];
  for (const id of idsPedidos) {
    const alvo = porId.get(id);
    if (alvo) resolvidas.push(alvo);
    else ignorados.push(id);
  }
  return { resolvidas, ignorados };
}
