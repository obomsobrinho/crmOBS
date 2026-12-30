import type { ClienteItem } from "@/lib/clientes";
import { POR_PAGINA } from "@/lib/paginacao";
import type { FiltroDaLista } from "./chaves";

// Where ONE changed contact goes in ONE cached page of the table (docs/plano-financeiro-tabelas.md,
// 9.2). Pure. The total is never guessed here: it is read from the database (`sincronizar.ts`).

const quando = (c: ClienteItem) => (c.lastMessageAt ? Date.parse(c.lastMessageAt) : -Infinity);
/** The order of `clientes_pagina`: last message first, then the newest id. */
const ordem = (a: ClienteItem, b: ClienteItem) => (quando(a) === quando(b) ? b.id - a.id : quando(b) - quando(a));

/** Page 1 with no search and no filter: the only view where a row may change place. */
export const ehATopo = (f: FiltroDaLista) => f.pagina === 1 && !f.busca && f.filtro === "todos";

export function aplicarContato<P extends { itens: ClienteItem[]; total: number }>(pagina: P, f: FiltroDaLista, linha: ClienteItem): P {
  const i = pagina.itens.findIndex((c) => c.id === linha.id);
  if (!ehATopo(f)) {
    return i < 0 ? pagina : { ...pagina, itens: pagina.itens.map((c, j) => (j === i ? linha : c)) };
  }
  const outras = pagina.itens.filter((c) => c.id !== linha.id);
  const antes = outras.findIndex((c) => ordem(linha, c) < 0);
  // Past the last row of a page that is not the whole list: it belongs to another page.
  if (antes < 0 && i < 0 && pagina.total > pagina.itens.length) return pagina;
  const itens = [...outras];
  itens.splice(antes < 0 ? itens.length : antes, 0, linha);
  return { ...pagina, itens: itens.slice(0, POR_PAGINA) };
}
