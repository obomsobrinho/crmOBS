import "server-only";
import { NextResponse } from "next/server";
import { erroDaRota, sessaoDaRota } from "@/lib/rota";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { membrosDoTenant } from "@/lib/team-servidor";
import { memberName } from "@/lib/team";
import type { MyClient } from "@/lib/auth";
import { ehCodigoDoFinanceiro, recusa, type CodigoDoFinanceiro } from "../erros";

// What every `app/api/financeiro/**` route shares (docs/plano-financeiro.md, section 9). Enforced
// here, never only by a hidden button. The body is read by each route with its own schema.

export function erroDoFinanceiro(codigo: CodigoDoFinanceiro, detalhe?: string | null): NextResponse {
  const r = recusa(codigo, detalhe);
  return erroDaRota(r.status, r.frase, codigo);
}

/** A SQL refusal becomes its status and sentence; anything else is a logged 500. */
export function falhaDoBanco(erro: { message: string; details?: string | null }): NextResponse {
  if (ehCodigoDoFinanceiro(erro.message)) return erroDoFinanceiro(erro.message, erro.details);
  console.error("financeiro:", erro.message);
  return erroDaRota(500, "não foi possível concluir", "falha");
}

export interface Escritor {
  mine: MyClient;
  svc: ReturnType<typeof createServiceClient>;
  /** The first arguments of every write function. */
  autor: { p_client_id: string; p_por: string; p_por_nome: string | null };
}

/**
 * Session of a write: blocked company answers 402. With `dono`, owner only (403), the session
 * rechecked in the Auth server.
 */
export async function quemEscreve(dono?: string): Promise<Escritor | { erro: NextResponse }> {
  const r = await sessaoDaRota(dono ? { dono, ativa: true, revalidar: true } : { ativa: true });
  if ("erro" in r) {
    // The role refusal carries a code for the screens.
    const corpo = dono && r.erro.status === 403 ? ((await r.erro.clone().json()) as { error?: string }) : null;
    return dono !== undefined && corpo?.error === dono ? { erro: erroDaRota(403, dono, "sem_permissao") } : r;
  }
  const mine = r.mine;
  // Name snapshot of the history; a failure here never blocks the write.
  let nome: string | null = null;
  try {
    const membros = await membrosDoTenant(await createClient(), mine.id);
    const eu = membros.find((m) => m.userId === mine.userId);
    nome = eu ? memberName(eu.email) : null;
  } catch {
    nome = null;
  }
  return {
    mine,
    svc: createServiceClient(),
    autor: { p_client_id: mine.id, p_por: mine.userId, p_por_nome: nome },
  };
}

/** A positive integer id of the URL, or null. */
export function idDaRota(id: string): number | null {
  const n = Number(id);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** The answer of a write function: its jsonb, or the refusal. */
export function resposta(r: { data: unknown; error: { message: string; details?: string | null } | null }): NextResponse {
  return r.error ? falhaDoBanco(r.error) : NextResponse.json(r.data);
}
