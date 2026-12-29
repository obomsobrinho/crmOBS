"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Check } from "lucide-react";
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
  /** The short confirmation after a save, read aloud too. */
  confirmar: (frase: string) => void;
}

const Ctx = createContext<Contexto | null>(null);

export const fraseDoErro = (e: unknown) => (e instanceof ErroDaApi ? e.message : FRASE_SEM_RESPOSTA);

const semAssinatura = () => () => {};

export function ProvedorDoFinanceiro({ ambiente, children }: { ambiente: AmbienteDoFinanceiro; children: React.ReactNode }) {
  const [erro, setErro] = useState<string | null>(null);
  // The id restarts the timer when the same sentence is confirmed twice in a row.
  const [aviso, setAviso] = useState<{ id: number; frase: string } | null>(null);
  useEffect(() => {
    if (!aviso) return;
    const relogio = setTimeout(() => setAviso(null), 4000);
    return () => clearTimeout(relogio);
  }, [aviso]);
  const noNavegador = useSyncExternalStore(semAssinatura, () => true, () => false);
  return (
    <Ctx.Provider
      value={{
        ...ambiente,
        erro,
        avisar: (e) => setErro(fraseDoErro(e)),
        limpar: () => setErro(null),
        confirmar: (frase) => setAviso((a) => ({ id: (a?.id ?? 0) + 1, frase })),
      }}
    >
      {children}
      {noNavegador &&
        createPortal(
          // In the page from the start, so a screen reader announces what appears in it.
          <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-center px-4">
            {aviso && (
              <Aviso tom="neutro" icone={Check} className="max-w-sm font-medium text-ink shadow-[var(--panel-shadow)]" data-financeiro="confirmacao">
                {aviso.frase}
              </Aviso>
            )}
          </div>,
          document.body
        )}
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
