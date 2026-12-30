"use client";

import { parseAsStringLiteral, useQueryStates } from "nuqs";
import { parametroDeBusca, parametroDePagina } from "@/lib/url";
import { ROTULO_FILTRO, type FiltroClientes } from "@/lib/clientes";

// A LISTA DE CONTATOS NA URL (passo 3b de docs/plano-dados-e-estado.md, 2.8): o
// filtro, a busca e a página ficam no endereço (refresh e voltar mantêm). Os dois substituem a
// entrada do histórico; abrir um contato é a rota `/contatos/{id}`, que já empilha.

const FILTROS = Object.keys(ROTULO_FILTRO) as FiltroClientes[];

export function useContatosNaUrl() {
  const [u, setU] = useQueryStates({ filtro: parseAsStringLiteral(FILTROS).withDefault("todos"), q: parametroDeBusca, pagina: parametroDePagina });
  return { filtro: u.filtro, q: u.q, pagina: Math.min(u.pagina, 100_000), setU };
}

/** The address of the list without what belongs to the open card (`aba`, `ver`). */
export function semAFicha(consulta: string): string {
  const p = new URLSearchParams(consulta);
  p.delete("aba");
  p.delete("ver");
  return p.toString();
}
