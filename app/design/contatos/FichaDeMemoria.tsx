"use client";

import { useState } from "react";
import FichaContato from "@/components/FichaContato";
import { fonteDaMemoriaFinanceiro, type EmpresaDeExemplo } from "@/features/financeiro/api/memoria";
import { comFalhas } from "@/features/financeiro/api/previa";
import { diaIsoSP } from "@/lib/fuso";
import { ProvedorDeDados } from "@/lib/query/provedor";

/** The states of the timeline preview, from the page's query string. */
export interface OpcoesDaFicha {
  empresa: EmpresaDeExemplo;
  vazio: boolean;
  pior: boolean;
  muitos: boolean;
  leitura: boolean;
  dono: boolean;
  falha?: string;
}

/** The preview's contact card: the timeline over the memory source, made in the browser. */
export default function FichaDeMemoria({
  agora,
  opcoes,
  ...props
}: React.ComponentProps<typeof FichaContato> & { agora: number; opcoes: OpcoesDaFicha }) {
  const [{ fonte, buscarContatos }] = useState(() => {
    const memoria = fonteDaMemoriaFinanceiro({
      agora,
      telefoneDoContato: props.phone,
      historico: true,
      empresa: opcoes.empresa,
      vazio: opcoes.vazio,
      pior: opcoes.pior,
      muitos: opcoes.muitos,
      dono: opcoes.dono,
    });
    return { fonte: comFalhas(memoria, opcoes.falha), buscarContatos: memoria.contatos };
  });
  // One data cache for the two blocks of the card, as the session has in the app.
  return (
    <ProvedorDeDados identidade={`design-ficha:${props.phone}`}>
      <FichaContato
        {...props}
        financeiroPreview={{ fonte, buscarContatos, hoje: diaIsoSP(agora), dono: opcoes.dono, leitura: opcoes.leitura }}
      />
    </ProvedorDeDados>
  );
}
