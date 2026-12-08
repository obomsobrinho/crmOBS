"use client";

import { chamadasDoEvento, type EventoDoFunil } from "@/lib/medicao";

// Dispara um evento do funil no GA4 e no Pixel. Só faz algo com a medição ATIVA (aceite dado e
// tela de `telaComMedicao`, quem diz é `components/Medicao.tsx` por `definirMedicaoAtiva`); com
// ela desligada descarta, sem falhar. Os scripts carregam depois da hidratação, e o aceite só é
// lido do cookie depois de montar, então um evento que nasce antes (o passo 1 da montagem, na
// abertura da tela) espera numa fila e sai quando os rastreadores esperados estiverem na página
// (`esvaziarFila`), ou cai se a medição ficar desligada.

declare global {
  interface Window {
    gtag?: (...argumentos: unknown[]) => void;
    fbq?: (...argumentos: unknown[]) => void;
  }
}

/** Quais rastreadores esperar: o GA4, o Pixel, ou os dois. `null` = medição desligada. */
export interface Esperados {
  ga: boolean;
  pixel: boolean;
}

/** `undefined` = a medição ainda não decidiu (os eventos esperam); `null` = desligada (os eventos caem). */
let esperados: Esperados | null | undefined;
const fila: EventoDoFunil[] = [];
/** Teto da fila: um evento que ninguém entrega não pode crescer sem fim. */
const TETO_DA_FILA = 20;

export function definirMedicaoAtiva(e: Esperados | null) {
  esperados = e;
  if (!e) fila.length = 0;
}

function prontos(): boolean {
  if (!esperados) return false;
  return (!esperados.ga || typeof window.gtag === "function") && (!esperados.pixel || typeof window.fbq === "function");
}

function enviar(e: EventoDoFunil) {
  const { ga, pixel } = chamadasDoEvento(e);
  if (ga && esperados?.ga && typeof window.gtag === "function") window.gtag("event", ga.nome, ga.parametros);
  if (pixel && esperados?.pixel && typeof window.fbq === "function") window.fbq(pixel.modo, pixel.nome);
}

/** Manda o que esperava na fila. Devolve `true` quando os rastreadores já estão na página. */
export function esvaziarFila(): boolean {
  if (typeof window === "undefined" || !prontos()) return false;
  for (const e of fila.splice(0)) enviar(e);
  return true;
}

/**
 * Registra um evento. `true` = a medição está ativa (ou ainda decidindo) e o evento saiu ou
 * espera na fila; `false` = a medição está desligada (sem aceite, tela não medida ou sem IDs) e
 * nada foi feito. Quem grava "já mandei" (WhatsApp conectado) só grava com `true`.
 */
export function registrarEvento(e: EventoDoFunil): boolean {
  if (typeof window === "undefined" || esperados === null) return false;
  if (prontos()) enviar(e);
  else if (fila.length < TETO_DA_FILA) fila.push(e);
  return true;
}

/** A marca de "já avisei a medição que este WhatsApp conectou", por empresa, neste navegador. */
export function chaveDaPrimeiraConexao(clientId: string): string {
  return `atenda-whatsapp-conectado:${clientId}`;
}

/**
 * `whatsapp_conectado` na PRIMEIRA conexão da empresa: o banco não guarda quando o WhatsApp
 * conectou, então "primeira" é a primeira que ESTE navegador viu. Só marca quando a medição
 * recebeu o evento (sem aceite, a marca não é gravada e uma visita futura ainda conta).
 * Só conta a conexão feita DEPOIS de a pessoa pedir o QR (ou o código) nesta tela: o WhatsApp que
 * a checagem periódica acha já aberto (empresa conectada antes, outro aparelho) não é conversão.
 */
export type ComoConectou = "pedida_nesta_tela" | "ja_estava_aberta";

export function registrarPrimeiraConexao(clientId: string, como: ComoConectou): boolean {
  if (typeof window === "undefined" || como !== "pedida_nesta_tela") return false;
  const chave = chaveDaPrimeiraConexao(clientId);
  try {
    if (localStorage.getItem(chave)) return false;
  } catch {
    /* sem armazenamento: sem como saber se já foi, vale mandar */
  }
  if (!registrarEvento({ tipo: "whatsapp_conectado" })) return false;
  try {
    localStorage.setItem(chave, new Date().toISOString());
  } catch {
    /* idem */
  }
  return true;
}
