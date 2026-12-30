import { useEffect } from "react";
import { keepPreviousData, useQuery, type QueryKey } from "@tanstack/react-query";
import type { Paginas } from "@/components/tabela";
import { POR_PAGINA } from "@/lib/paginacao";

/** One page of a management table and how many rows the whole filter has. */
export interface PaginaDaTabela<T> {
  itens: T[];
  total: number;
}

/**
 * One numbered page of a table (`<Paginacao>`). The previous rows stay while another page or filter
 * loads (`isPlaceholderData`). A page past the end (its last row left) goes to the last existing one.
 */
export function usePagina<T>(
  chave: QueryKey,
  ler: () => Promise<PaginaDaTabela<T>>,
  { pagina, aoMudar }: Paginas,
  { ativa = true, inicial, retry }: { ativa?: boolean; inicial?: PaginaDaTabela<T>; retry?: false } = {},
) {
  const q = useQuery({
    enabled: ativa,
    queryKey: chave,
    queryFn: ler,
    initialData: inicial,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    ...(retry === false ? { retry } : {}),
  });
  // Only a fresh answer of this very page says where the end is.
  const ultima = q.data && !q.isPlaceholderData && !q.isFetching ? Math.max(1, Math.ceil(q.data.total / POR_PAGINA)) : null;
  useEffect(() => {
    if (ativa && ultima !== null && pagina > ultima) aoMudar(ultima);
  }, [ativa, ultima, pagina, aoMudar]);
  return { ...q, itens: q.data?.itens ?? [], total: q.data?.total ?? 0 };
}
