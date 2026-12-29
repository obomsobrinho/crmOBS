"use client";

import { useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { chavesDoFinanceiro } from "@/features/financeiro/api/chaves";
import ConfiguracaoDaAgenda from "./ConfiguracaoDaAgenda";
import { fonteDaAgendaDoNavegador } from "@/features/agenda/api/navegador";

// As configurações da agenda com a fonte do BANCO, montada no navegador.
export default function ConfiguracaoDoBanco({
  clientId,
  ...props
}: Omit<React.ComponentProps<typeof ConfiguracaoDaAgenda>, "fonte"> & { clientId: string }) {
  const qc = useQueryClient();
  const fonte = useMemo(() => {
    const base = fonteDaAgendaDoNavegador(clientId, null);
    return {
      ...base,
      // Os serviços são os mesmos do Financeiro: nome, preço e lista mudam lá também.
      salvarConfig: (...a: Parameters<typeof base.salvarConfig>) =>
        base.salvarConfig(...a).finally(() => {
          void qc.invalidateQueries({ queryKey: chavesDoFinanceiro.todosOsServicos() });
          void qc.invalidateQueries({ queryKey: chavesDoFinanceiro.horarios() });
        }),
    };
  }, [clientId, qc]);
  return <ConfiguracaoDaAgenda fonte={fonte} {...props} />;
}
