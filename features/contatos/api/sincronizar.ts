import type { QueryClient } from "@tanstack/react-query";
import type { ClienteItem } from "@/lib/clientes";
import { agoraMs } from "@/lib/periodo";
import { invalidarComAtraso } from "@/lib/query/invalidar";
import { tirarDaPagina } from "@/lib/query/cache";
import type { PaginaDaTabela } from "@/lib/use-pagina";
import { aplicarContato, ehATopo } from "./cache";
import { chavesDeContatos, type FiltroDaLista } from "./chaves";
import { paramsClientes, type FonteClientes, type QualContato } from "./fonte";

// ONE contact changed (realtime or a write of this tab): only its row moves in the cache and the list
// is never read again. Lists nobody watches are only marked stale.

export interface Mudanca {
  qual: QualContato;
  /** A new contact: the totals change. */
  novo?: boolean;
  apagado?: boolean;
}

export async function sincronizarContato(qc: QueryClient, fonte: FonteClientes, fora: string[], m: Mudanca): Promise<void> {
  const vistas = qc
    .getQueryCache()
    .findAll({ queryKey: chavesDeContatos.listas() })
    .filter((q) => q.getObserversCount() > 0)
    .map((q) => ({ chave: q.queryKey, f: q.queryKey[q.queryKey.length - 1] as FiltroDaLista }));
  void qc.invalidateQueries({ queryKey: chavesDeContatos.listas(), refetchType: "none" });

  const temALinha = (dados: unknown) =>
    !!(dados as PaginaDaTabela<ClienteItem> | undefined)?.itens.some((c) => ("id" in m.qual ? c.id === m.qual.id : c.phone === m.qual.phone));
  const interessa = m.novo || m.apagado || vistas.some((v) => ehATopo(v.f) || temALinha(qc.getQueryData(v.chave)));
  if (!interessa) {
    if (!vistas.length) invalidarComAtraso(qc, chavesDeContatos.contagens());
    return;
  }

  const linha = m.apagado ? null : await fonte.linha(m.qual, fora);
  const apagadoId = m.apagado && "id" in m.qual ? m.qual.id : null;
  for (const { chave, f } of vistas) {
    qc.setQueryData<PaginaDaTabela<ClienteItem>>(chave, (atual) => {
      if (!atual) return atual;
      if (apagadoId !== null) return tirarDaPagina<ClienteItem>(apagadoId)(atual) as PaginaDaTabela<ClienteItem>;
      return linha ? aplicarContato(atual, f, linha) : atual;
    });
    if (m.novo || m.apagado) {
      const total = await fonte.total(paramsClientes(f.filtro, f.busca, fora, agoraMs()));
      qc.setQueryData<PaginaDaTabela<ClienteItem>>(chave, (atual) => atual && { ...atual, total });
    }
  }
  invalidarComAtraso(qc, chavesDeContatos.contagens());
}
