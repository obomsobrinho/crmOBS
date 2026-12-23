"use client";

import { useQuery } from "@tanstack/react-query";
import MolduraDeCarregamento from "@/components/MolduraDeCarregamento";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { useSessao } from "@/lib/sessao";
import { chavesDoPainel } from "../api/chaves";
import { painelDoNavegador } from "../api/navegador";
import CorpoDoPainel from "./CorpoDoPainel";

// O painel. Passo 3b de docs/plano-dados-e-estado.md: a página não lê o banco (D8). O que
// ela lia e calculava no servidor é UMA leitura do navegador pelo cache
// (`api/painel.ts`, as mesmas funções puras), com a moldura do Painel enquanto chega.
// Sem realtime (como antes): a volta do foco relê o que estiver velho (2.4).
export default function TelaDoPainel() {
  const s = useSessao();
  const q = useQuery({
    queryKey: chavesDoPainel.dados(),
    queryFn: () => painelDoNavegador({ clientId: s.clientId, avisos: s.avisos }),
    refetchOnWindowFocus: true,
  });
  if (q.isError && !q.data) {
    return (
      <ErroDoBloco
        frase="Não deu para carregar o painel agora."
        aoTentar={() => void q.refetch()}
        tentando={q.isFetching}
        className="m-auto"
      />
    );
  }
  if (!q.data) return <MolduraDeCarregamento corpo="painel" cabecalho="solto" cartao={false} />;
  return <CorpoDoPainel empresa={s.nome} dados={q.data} />;
}
