"use client";

import { createContext, useContext, useState } from "react";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { ErroDaApi, FRASE_SEM_RESPOSTA } from "@/lib/query/erro";
import type { FonteFinanceiro } from "../api/fonte";

/** What every Financeiro surface needs (screen, contact card, agenda detail): the source and who is looking. */
export interface AmbienteDoFinanceiro {
  fonte: FonteFinanceiro;
  /** Owner actions, totals and payables. The server refuses anyone else anyway. */
  dono: boolean;
  /** Blocked company: reads, no action. */
  leitura: boolean;
  /** Today in São Paulo, `AAAA-MM-DD`. */
  hoje: string;
  buscarContatos: (busca: string) => Promise<{ phone: string; nome: string | null }[]>;
}

interface Contexto extends AmbienteDoFinanceiro {
  erro: string | null;
  avisar: (erro: unknown) => void;
  limpar: () => void;
}

const Ctx = createContext<Contexto | null>(null);

export const fraseDoErro = (e: unknown) => (e instanceof ErroDaApi ? e.message : FRASE_SEM_RESPOSTA);

export function ProvedorDoFinanceiro({ ambiente, children }: { ambiente: AmbienteDoFinanceiro; children: React.ReactNode }) {
  const [erro, setErro] = useState<string | null>(null);
  return (
    <Ctx.Provider value={{ ...ambiente, erro, avisar: (e) => setErro(fraseDoErro(e)), limpar: () => setErro(null) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useFinanceiro(): Contexto {
  const c = useContext(Ctx);
  if (!c) throw new Error("useFinanceiro fora do ProvedorDoFinanceiro");
  return c;
}

/** The refusal of an optimistic write, where the person is. */
export function FaixaDeErro({ className }: { className?: string }) {
  const { erro, limpar } = useFinanceiro();
  if (!erro) return null;
  return (
    <Aviso tom="danger" role="alert" data-financeiro="erro" className={className}>
      <span>{erro} </span>
      <Button variant="link" size="link" className="inline-flex" onClick={limpar}>
        Fechar
      </Button>
    </Aviso>
  );
}
