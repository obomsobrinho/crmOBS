"use client";

import { useState } from "react";
import { diaIsoSP } from "@/lib/fuso";
import { useHojeSP } from "@/lib/use-hoje";
import { ProvedorDeDados } from "@/lib/query/provedor";
import { fonteDaMemoriaFinanceiro, type EmpresaDeExemplo } from "../api/memoria";
import { comFalhas } from "../api/previa";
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
  pior,
  movimento,
  falha,
  demora,
  relogio,
}: {
  agora: number;
  empresa: EmpresaDeExemplo;
  vazio: boolean;
  muitos: boolean;
  dono: boolean;
  leitura: boolean;
  agendaAtiva: boolean;
  pior: boolean;
  movimento: boolean;
  /** Failure and delay switches (`features/financeiro/api/previa.ts`). */
  falha?: string;
  demora: number;
  /** `today` follows the browser clock (a test drives it), starting at `agora`. */
  relogio?: boolean;
}) {
  const vivo = useHojeSP(diaIsoSP(agora));
  const [fonte] = useState(() => comFalhas(fonteDaMemoriaFinanceiro({ agora, empresa, vazio, muitos, pior, movimento, dono }), falha, demora));
  return (
    <ProvedorDeDados identidade={`design-financeiro:${empresa}-${vazio}-${dono}`}>
      <Financeiro
        agendaAtiva={agendaAtiva}
        ambiente={{ fonte, buscarContatos: fonte.contatos, dono, leitura, hoje: relogio ? vivo : diaIsoSP(agora) }}
      />
    </ProvedorDeDados>
  );
}
