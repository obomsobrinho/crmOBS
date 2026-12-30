"use client";

import { useState } from "react";
import { diaIsoSP } from "@/lib/fuso";
import { ProvedorDeDados } from "@/lib/query/provedor";
import { fonteDaMemoriaFinanceiro, type EmpresaDeExemplo } from "../api/memoria";
import { comFalhas } from "../api/previa";
import Servicos from "./Servicos";

/** Extra services for the preview's pages of 10: in and out of the agenda, priced or not. */
const EXTRAS = [
  "Aplicação", "Banho terapêutico", "Consulta de encaixe", "Curativo", "Drenagem", "Escaneamento", "Fotodocumentação",
  "Higienização", "Instalação", "Laudo", "Moldagem", "Nebulização", "Orientação", "Polimento", "Reavaliação",
  "Revisão anual", "Teleconsulta", "Visita domiciliar", "Zeladoria",
];
const LONGOS = [
  "Acompanhamento completo de reabilitação com revisão trimestral, relatório detalhado e orientação à família",
  "Acompanhamentopersonalizadosemnenhumespaçoparaquebrarotextoemlinhas",
];

/** `/design/servicos`: the same page over the memory source. */
export default function PreviaDosServicos({
  agora,
  empresa,
  vazio,
  muitos,
  pior,
  leitura,
  agendaAtiva,
  falha,
  demora,
}: {
  agora: number;
  empresa: EmpresaDeExemplo;
  vazio: boolean;
  muitos: boolean;
  /** Long names and a huge price. */
  pior: boolean;
  leitura: boolean;
  agendaAtiva: boolean;
  falha?: string;
  demora: number;
}) {
  const [fonte] = useState(() => {
    const memoria = fonteDaMemoriaFinanceiro({ agora, empresa, vazio, agendaAtiva });
    // The memory source saves before its promise is returned, so the first read already sees these.
    const criar = (nome: string, preco: number | null, naAgenda = false) =>
      void memoria.criarServico({ chave: crypto.randomUUID(), nome, preco, naAgenda, ...(naAgenda ? { duracaoMin: 90 } : {}) });
    if (muitos) EXTRAS.forEach((nome, i) => criar(nome, i % 3 === 2 ? null : 5000 + i * 1500, i % 4 === 0));
    if (pior) LONGOS.forEach((nome, i) => criar(nome, 4_999_999_900, i === 1));
    return comFalhas(memoria, falha, demora);
  });
  return (
    <ProvedorDeDados identidade={`design-servicos:${empresa}-${vazio}`}>
      <Servicos
        agendaAtiva={agendaAtiva}
        ambiente={{ fonte, buscarContatos: fonte.contatos, dono: true, leitura, hoje: diaIsoSP(agora) }}
      />
    </ProvedorDeDados>
  );
}
