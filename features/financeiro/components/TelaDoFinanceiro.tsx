"use client";

import { useState } from "react";
import { diaIsoSP } from "@/lib/fuso";
import { useSessao } from "@/lib/sessao";
import { buscarContatosDoFinanceiro, fonteDoFinanceiroDoNavegador } from "../api/navegador";
import Financeiro from "./Financeiro";

/** The real page: session from the layout, data from the database through the browser (RLS). */
export default function TelaDoFinanceiro() {
  const s = useSessao();
  const [agora] = useState(() => Date.now());
  return (
    <Financeiro
      agendaAtiva={s.agendaAtiva}
      ambiente={{
        fonte: fonteDoFinanceiroDoNavegador(s.clientId, s.avisos),
        buscarContatos: buscarContatosDoFinanceiro(s.clientId, s.avisos),
        dono: s.papel === "dono",
        leitura: s.access.blocked,
        hoje: diaIsoSP(agora),
      }}
    />
  );
}
