import type { QueryClient, QueryKey } from "@tanstack/react-query";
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

/** Above this many contacts in one batch, one read of the list beats one read per contact. */
const LOTE_MAXIMO = 10;

/** One batch of the queue (`fila.ts`). `oculta`: a hidden tab only marks, it does not read. */
export async function sincronizarLote(
  qc: QueryClient,
  fonte: FonteClientes,
  fora: string[],
  lote: Mudanca[],
  oculta = false,
): Promise<void> {
  const listas = chavesDeContatos.listas();
  const contagens = chavesDeContatos.contagens();
  const vistas = qc
    .getQueryCache()
    .findAll({ queryKey: listas })
    .filter((q) => q.getObserversCount() > 0)
    .map((q) => ({ chave: q.queryKey, f: q.queryKey[q.queryKey.length - 1] as FiltroDaLista }));
  void qc.invalidateQueries({ queryKey: listas, refetchType: "none" });
  if (oculta) {
    void qc.invalidateQueries({ queryKey: contagens, refetchType: "none" });
    return;
  }
  if (lote.length > LOTE_MAXIMO) {
    // An invalidation alone does not restart a first read in flight, so it is canceled before.
    await Promise.all([qc.cancelQueries({ queryKey: listas }), qc.cancelQueries({ queryKey: contagens })]);
    await Promise.all([qc.invalidateQueries({ queryKey: listas }), qc.invalidateQueries({ queryKey: contagens })]);
    return;
  }

  const temALinha = (dados: unknown, qual: QualContato) =>
    !!(dados as PaginaDaTabela<ClienteItem> | undefined)?.itens.some((c) => ("id" in qual ? c.id === qual.id : c.phone === qual.phone));
  const lendo = (chave: QueryKey) => qc.isFetching({ queryKey: chave, exact: true }) > 0;

  const linhas: ClienteItem[] = [];
  const apagados: number[] = [];
  let mudaTotal = false;
  for (const m of vistas.length ? lote : []) {
    // A read in flight may carry the row as it was before this change.
    const interessa =
      m.novo || m.apagado || vistas.some((v) => ehATopo(v.f) || lendo(v.chave) || temALinha(qc.getQueryData(v.chave), m.qual));
    if (!interessa) continue;
    mudaTotal ||= !!(m.novo || m.apagado);
    if (m.apagado) {
      if ("id" in m.qual) apagados.push(m.qual.id);
      continue;
    }
    try {
      const linha = await fonte.linha(m.qual, fora);
      if (linha) linhas.push(linha);
    } catch (e) {
      console.error("contatos ao vivo:", e);
    }
  }

  // A read in flight would land over the patch: it is canceled and asked again afterwards.
  const canceladas = linhas.length || apagados.length || mudaTotal ? vistas.filter((v) => lendo(v.chave)) : [];
  await Promise.all(canceladas.map((v) => qc.cancelQueries({ queryKey: v.chave, exact: true })));
  for (const { chave, f } of vistas) {
    qc.setQueryData<PaginaDaTabela<ClienteItem>>(chave, (atual) => {
      if (!atual) return atual;
      let pagina = atual;
      for (const id of apagados) pagina = tirarDaPagina<ClienteItem>(id)(pagina) as PaginaDaTabela<ClienteItem>;
      for (const linha of linhas) pagina = aplicarContato(pagina, f, linha);
      return pagina;
    });
  }
  invalidarComAtraso(qc, contagens);
  // Awaited, so the next batch does not cancel it again (and again, under steady traffic).
  await Promise.all(canceladas.map((v) => qc.refetchQueries({ queryKey: v.chave, exact: true })));
  if (!mudaTotal) return;
  for (const { chave, f } of vistas) {
    if (canceladas.some((v) => v.chave === chave)) continue;
    const total = await fonte.total(paramsClientes(f.filtro, f.busca, fora, agoraMs()));
    qc.setQueryData<PaginaDaTabela<ClienteItem>>(chave, (atual) => atual && { ...atual, total });
  }
}
