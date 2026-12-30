"use client";

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { chavesDoFinanceiro } from "@/features/financeiro/api/chaves";
import { chavesDaAgenda } from "../api/chaves";
import { fonteDaAgendaDoNavegador, servicosDaConfiguracao } from "../api/navegador";
import ConfiguracaoDaAgenda from "./ConfiguracaoDaAgenda";

// As configurações da agenda com a fonte do BANCO, montada no navegador.
export default function ConfiguracaoDoBanco({
  clientId,
  ...props
}: Omit<React.ComponentProps<typeof ConfiguracaoDaAgenda>, "fonte" | "lidos"> & { clientId: string }) {
  const qc = useQueryClient();
  // Os serviços são os mesmos do Financeiro. A página pode voltar do cache do navegador (botão
  // voltar) com a lista de antes de uma mudança feita lá, então ela é relida ao montar.
  const q = useQuery({
    queryKey: chavesDaAgenda.servicosDaConfiguracao(),
    queryFn: () => servicosDaConfiguracao(clientId),
    refetchOnMount: "always",
  });
  const fonte = useMemo(() => {
    const base = fonteDaAgendaDoNavegador(clientId, null);
    return {
      ...base,
      // Nome, valor e lista são os mesmos no Financeiro e na agenda.
      salvarConfig: (...a: Parameters<typeof base.salvarConfig>) =>
        base.salvarConfig(...a).finally(() => {
          void qc.invalidateQueries({ queryKey: chavesDoFinanceiro.tudo });
          void qc.invalidateQueries({ queryKey: chavesDaAgenda.tudo });
        }),
    };
  }, [clientId, qc]);
  return <ConfiguracaoDaAgenda fonte={fonte} {...props} lidos={q.isFetchedAfterMount ? q.data : undefined} />;
}
