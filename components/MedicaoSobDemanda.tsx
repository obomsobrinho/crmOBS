"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { envPublico } from "@/lib/env";
import { escolhaDoCookie, idDoGa, idDoPixel, telaComMedicao } from "@/lib/medicao";
import { definirMedicaoAtiva } from "@/lib/medicao-eventos";

// A PORTA DA MEDIÇÃO. O layout raiz entra em todas as telas, então o que ele importa pesa em todas,
// até onde a medição nunca liga (conversa, painel, Campanhas). Aqui fica só a decisão: o aviso de
// cookies e a contagem de visitas baixam quando uma tela de `telaComMedicao` aparece, e continuam
// montados dali em diante, porque é o `Medicao` que desliga os rastreadores na saída.
// Quem já escolheu no aviso carrega o `Medicao` em qualquer tela: é ele que mantém os rastreadores
// desligados fora das telas medidas e que apaga os cookies de quem recusou.
const Medicao = dynamic(() => import("@/components/Medicao"), { ssr: false });
const ContagemSemCookie = dynamic(() => import("@/components/ContagemSemCookie"), { ssr: false });

/** Sem nenhum dos dois IDs, o aviso e os rastreadores não existem. */
const configurado = !!(idDoGa(envPublico.gaId) || idDoPixel(envPublico.pixelId));

export default function MedicaoSobDemanda() {
  const medida = telaComMedicao(usePathname());
  const [jaMedida, setJaMedida] = useState(medida);
  const [jaEscolheu, setJaEscolheu] = useState(false);
  if (medida && !jaMedida) setJaMedida(true);
  const comAviso = configurado && (jaMedida || jaEscolheu);

  useEffect(() => {
    if (comAviso) return;
    if (configurado && escolhaDoCookie(document.cookie)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- o cookie só existe no navegador, lido depois de montar
      setJaEscolheu(true);
      return;
    }
    // Medição desligada: os eventos do funil caem em vez de esperar numa fila que ninguém entrega.
    definirMedicaoAtiva(null);
  }, [comAviso]);

  return (
    <>
      {comAviso && <Medicao />}
      {jaMedida && <ContagemSemCookie />}
    </>
  );
}
