// What enters the core (spec 6.2, F11, F13).
import { mascarar } from "./mascarar";
import type { TipoDeMensagem } from "./tipos";

/** Cut for what the MODEL reads only; the database keeps the whole text (F11). */
export const CORTE_PARA_O_MODELO = 4000;

// F11: U+200B, U+2060, U+FEFF, U+202A-202E, U+2066-2069 and control characters except \n and \t.
// U+200D stays (composed emoji).
const INVISIVEIS = /[​⁠﻿‪-‮⁦-⁩\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;

export function limparTexto(texto: string): string {
  return texto.replace(INVISIVEIS, "");
}

export function paraOModelo(texto: string): string {
  return mascarar(limparTexto(texto)).slice(0, CORTE_PARA_O_MODELO);
}

export function ehGrupo(remoteJid: string): boolean {
  return remoteJid.endsWith("@g.us");
}

/** Sticker, location, contact, reaction and unknown types are saved but open no AI turn (spec 6.2). */
export function abreTurno(tipo: TipoDeMensagem): boolean {
  return tipo === "text" || tipo === "audio" || tipo === "image" || tipo === "video" || tipo === "document";
}

/** Video and document are not opened: the model is told, after the customer's own text (spec 7.3). */
export function textoDeMidiaNaoAberta(tipo: "video" | "document", texto: string, arquivo?: string | null): string {
  const rotulo = tipo === "video" ? "Vídeo enviado" : `Documento enviado${arquivo ? `: ${arquivo}` : ""}`;
  const aviso = `[${rotulo}. O conteúdo não pôde ser lido.]`;
  const t = texto.trim();
  return t ? `${t}\n\n${aviso}` : aviso;
}
