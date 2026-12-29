import "server-only";
import { createHash } from "node:crypto";
import type { NextResponse } from "next/server";
import { EXTENSAO_DO_COMPROVANTE, type TipoDeComprovante } from "@/lib/financeiro";
import { erroDoFinanceiro, falhaDoBanco, quemEscreve, type Escritor } from "./rota";

// The rules the two upload routes share (docs/plano-financeiro.md, section 7 and T7).

/**
 * `{client_id}/{uuid}.{ext}` with a uuid made from the payment, the browser's key and the file: a
 * retry gets the same path, another file gets another one (and the same key is then refused).
 */
export function caminhoDoEnvio(
  clientId: string,
  pagamentoId: number,
  arquivo: { chave: string; tipo: TipoDeComprovante; tamanho: number },
): string {
  const h = createHash("sha256")
    .update([clientId, pagamentoId, arquivo.chave, arquivo.tipo, arquivo.tamanho].join("|"))
    .digest("hex");
  const uuid = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
  return `${clientId}/${uuid}.${EXTENSAO_DO_COMPROVANTE[arquivo.tipo]}`;
}

/**
 * The payment exists in this company, and replacing its file is the owner's (403). `trocando` goes to
 * the SQL function, which checks again under the lock.
 */
export async function podeAnexar(
  r: Escritor,
  pagamentoId: number,
  caminho: string,
): Promise<{ trocando: boolean } | { erro: NextResponse }> {
  const { data, error } = await r.svc
    .from("financeiro_pagamentos")
    .select("comprovante_path")
    .eq("client_id", r.mine.id)
    .eq("id", pagamentoId)
    .maybeSingle();
  if (error) return { erro: falhaDoBanco(error) };
  if (!data) return { erro: erroDoFinanceiro("nao_encontrado") };
  if (!data.comprovante_path || data.comprovante_path === caminho) return { trocando: false };
  if (r.mine.role !== "dono") return { erro: erroDoFinanceiro("comprovante_so_dono") };
  const dono = await quemEscreve("só o dono pode trocar um comprovante");
  return "erro" in dono ? dono : { trocando: true };
}
