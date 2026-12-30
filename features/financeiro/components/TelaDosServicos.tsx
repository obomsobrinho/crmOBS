"use client";

import { useSessao } from "@/lib/sessao";
import { useHojeSP } from "@/lib/use-hoje";
import { buscarContatosDoFinanceiro, fonteDoFinanceiroDoNavegador } from "../api/navegador";
import Servicos from "./Servicos";

/** The real page: session from the layout, data from the database through the browser (RLS). */
export default function TelaDosServicos() {
  const s = useSessao();
  const hoje = useHojeSP();
  return (
    <Servicos
      agendaAtiva={s.agendaAtiva}
      ambiente={{
        fonte: fonteDoFinanceiroDoNavegador(s.clientId, s.avisos),
        buscarContatos: buscarContatosDoFinanceiro(s.clientId, s.avisos),
        dono: s.papel === "dono",
        leitura: s.access.blocked,
        hoje,
      }}
    />
  );
}
