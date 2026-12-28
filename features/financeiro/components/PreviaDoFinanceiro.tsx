"use client";

import { useState } from "react";
import { diaIsoSP } from "@/lib/fuso";
import { ProvedorDeDados } from "@/lib/query/provedor";
import { fonteDaMemoriaFinanceiro, type EmpresaDeExemplo } from "../api/memoria";
import Financeiro from "./Financeiro";

/** `/design/financeiro`: the same screen over the memory source. */
export default function PreviaDoFinanceiro({
  agora,
  empresa,
  vazio,
  muitos,
  dono,
  leitura,
  agendaAtiva,
}: {
  agora: number;
  empresa: EmpresaDeExemplo;
  vazio: boolean;
  muitos: boolean;
  dono: boolean;
  leitura: boolean;
  agendaAtiva: boolean;
}) {
  const [fonte] = useState(() => fonteDaMemoriaFinanceiro({ agora, empresa, vazio, muitos, dono }));
  return (
    <ProvedorDeDados identidade={`design-financeiro:${empresa}-${vazio}-${dono}`}>
      <Financeiro
        agendaAtiva={agendaAtiva}
        ambiente={{ fonte, buscarContatos: fonte.contatos, dono, leitura, hoje: diaIsoSP(agora) }}
      />
    </ProvedorDeDados>
  );
}
