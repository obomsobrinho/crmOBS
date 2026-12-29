"use client";

import { useRef, useState } from "react";
import { ErroDaApi } from "@/lib/query/erro";
import { fraseDoErro } from "./contexto";

// The life of the key of one write. While the outcome is unknown (network, 5xx, timeout) the key is
// kept, even if the dialog is closed and opened again, so the database records it once. A success or
// a definite refusal drops it: the next try is a new write. `escopo` names the record and the action.

const chaves = new Map<string, string>();
const PRAZO_MS = 30_000;

/** The answer to a changed retry of a write the database had already recorded. */
export const ENVIO_ANTERIOR = "envio_anterior";
export const jaRegistrado = (e: unknown) => e instanceof ErroDaApi && e.codigo === ENVIO_ANTERIOR;

export const semResposta = (e: unknown) => !(e instanceof ErroDaApi) || e.status >= 500 || e.status === 408;

function comPrazo<T>(promessa: Promise<T>): Promise<T> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const fim = new Promise<never>((_, recusar) => {
    relogio = setTimeout(() => recusar(new ErroDaApi(408, "O servidor demorou demais. Tente de novo.")), PRAZO_MS);
  });
  return Promise.race([promessa, fim]).finally(() => clearTimeout(relogio));
}

export async function comChave<T>(escopo: string, chamar: (chave: string) => Promise<T>): Promise<T> {
  const retida = chaves.get(escopo);
  const chave = retida ?? crypto.randomUUID();
  chaves.set(escopo, chave);
  try {
    const r = await comPrazo(chamar(chave));
    chaves.delete(escopo);
    return r;
  } catch (e) {
    if (semResposta(e)) throw e;
    chaves.delete(escopo);
    if (retida && e instanceof ErroDaApi && e.codigo === "chave_reusada") {
      throw new ErroDaApi(409, "O envio anterior já tinha sido registrado. Confira antes de registrar outro.", ENVIO_ANTERIOR);
    }
    throw e;
  }
}

/**
 * The send of a dialog. `enviando` stays set after a success (the dialog closes), so a second click
 * never starts another write.
 */
export function useEnvio<Q extends string = "salvar">() {
  const [enviando, setEnviando] = useState<Q | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const emVoo = useRef(false);
  async function enviar<T>(
    escopo: string,
    chamar: (chave: string) => Promise<T>,
    qual = "salvar" as Q
  ): Promise<{ ok: true; valor: T } | { ok: false; erro: unknown }> {
    if (emVoo.current) return { ok: false, erro: null };
    emVoo.current = true;
    setEnviando(qual);
    setErro(null);
    try {
      return { ok: true, valor: await comChave(escopo, chamar) };
    } catch (e) {
      emVoo.current = false;
      setEnviando(null);
      setErro(fraseDoErro(e));
      return { ok: false, erro: e };
    }
  }
  return { enviar, enviando, erro };
}
