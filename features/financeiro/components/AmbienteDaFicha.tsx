"use client";

import { useSessaoOpcional } from "@/lib/sessao";
import { useHojeSP } from "@/lib/use-hoje";
import type { FonteFinanceiro } from "../api/fonte";
import { buscarContatosDoFinanceiro, fonteDoFinanceiroDoNavegador } from "../api/navegador";
import { ProvedorDoFinanceiro, type AmbienteDoFinanceiro } from "./contexto";

/** `/design` only: the page passes the source in (this file never imports the memory one). */
export interface PreviaDoBloco {
  fonte: FonteFinanceiro;
  buscarContatos: AmbienteDoFinanceiro["buscarContatos"];
  hoje: string;
  dono?: boolean;
  leitura?: boolean;
}

/**
 * Source and person of the Financeiro blocks of the contact card: the session, or the preview (which
 * brings its own data cache). Outside the app and with no preview, it draws nothing.
 */
export default function AmbienteDaFicha({ preview, children }: { preview?: PreviaDoBloco; children: React.ReactNode }) {
  const sessao = useSessaoOpcional();
  const hoje = useHojeSP();
  if (!preview && !sessao) return null;
  const ambiente: AmbienteDoFinanceiro = preview
    ? { ...preview, dono: preview.dono ?? true, leitura: preview.leitura ?? false }
    : {
        fonte: fonteDoFinanceiroDoNavegador(sessao!.clientId, sessao!.avisos),
        buscarContatos: buscarContatosDoFinanceiro(sessao!.clientId, sessao!.avisos),
        dono: sessao!.papel === "dono",
        leitura: sessao!.access.blocked,
        hoje,
      };
  return <ProvedorDoFinanceiro ambiente={ambiente}>{children}</ProvedorDoFinanceiro>;
}
