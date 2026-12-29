"use client";

import { useEffect, useRef, useState } from "react";
import { diaIsoSP } from "@/lib/fuso";
import { ErroDaApi } from "@/lib/query/erro";
import { useAtualizarFinanceiro } from "../hooks/useFinanceiro";
import { fraseDoErro } from "./contexto";

// The life of the key of one write. While the outcome is unknown (network, 5xx, timeout) the key is
// kept, even if the dialog is closed and opened again, so the database records it once; it expires
// after 10 minutes or when the day turns, but never under a dialog that is still open (`doDialogo`):
// there "Tente de novo" is always the same write. A success or a definite refusal drops it: the next try is a
// new write. `escopo` names the record and the action.

type Envio = { chave: string; desde: number; dia: string; semResposta?: boolean };
const chaves = new Map<string, Envio>();
const PRAZO_MS = 30_000;
const VALIDADE_MS = 10 * 60_000;

function retidaDe(escopo: string) {
  const r = chaves.get(escopo);
  const agora = Date.now();
  if (r && (agora - r.desde >= VALIDADE_MS || r.dia !== diaIsoSP(agora))) chaves.delete(escopo);
  return chaves.get(escopo);
}

/** The last send of this scope got no answer and its key is still kept. */
export const envioSemResposta = (escopo: string) => !!retidaDe(escopo)?.semResposta;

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

export async function comChave<T>(
  escopo: string,
  chamar: (chave: string) => Promise<T>,
  doDialogo?: Envio
): Promise<T> {
  const retida = doDialogo ?? retidaDe(escopo);
  const envio = retida ?? { chave: crypto.randomUUID(), desde: Date.now(), dia: diaIsoSP(Date.now()) };
  chaves.set(escopo, envio);
  try {
    const r = await comPrazo(chamar(envio.chave));
    chaves.delete(escopo);
    return r;
  } catch (e) {
    if (semResposta(e)) {
      envio.semResposta = true;
      throw e;
    }
    chaves.delete(escopo);
    if (retida && e instanceof ErroDaApi && e.codigo === "chave_reusada") {
      throw new ErroDaApi(409, "O envio anterior já tinha sido registrado. Confira antes de registrar outro.", ENVIO_ANTERIOR);
    }
    throw e;
  }
}

/**
 * The send of a dialog. `enviando` stays set after a success (the dialog closes), so a second click
 * never starts another write. After an unknown outcome the screens are reread at once and again when
 * the dialog leaves: the write may have been recorded.
 */
export function useEnvio<Q extends string = "salvar">() {
  const [enviando, setEnviando] = useState<Q | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const emVoo = useRef(false);
  const atualizar = useAtualizarFinanceiro();
  const incerto = useRef(false);
  const retido = useRef<{ escopo: string; envio: Envio } | null>(null);
  const aoSair = useRef(atualizar);
  useEffect(() => {
    aoSair.current = atualizar;
  });
  useEffect(
    () => () => {
      if (incerto.current) void aoSair.current();
    },
    []
  );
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
      const valor = await comChave(
        escopo,
        chamar,
        retido.current?.escopo === escopo ? retido.current.envio : undefined
      );
      incerto.current = false;
      return { ok: true, valor };
    } catch (e) {
      emVoo.current = false;
      incerto.current = semResposta(e);
      const envio = chaves.get(escopo);
      retido.current = incerto.current && envio ? { escopo, envio } : null;
      if (incerto.current) void atualizar();
      setEnviando(null);
      setErro(fraseDoErro(e));
      return { ok: false, erro: e };
    }
  }
  return { enviar, enviando, erro };
}
