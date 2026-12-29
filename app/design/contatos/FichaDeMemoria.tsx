"use client";

import { useState } from "react";
import FichaContato from "@/components/FichaContato";
import { fonteDaMemoriaFinanceiro } from "@/features/financeiro/api/memoria";
import { diaIsoSP } from "@/lib/fuso";

/** The preview's contact card: the Financeiro block over the memory source, made in the browser. */
export default function FichaDeMemoria({ agora, ...props }: React.ComponentProps<typeof FichaContato> & { agora: number }) {
  const [fonte] = useState(() => fonteDaMemoriaFinanceiro({ agora, telefoneDoContato: props.phone }));
  return <FichaContato {...props} financeiroPreview={{ fonte, buscarContatos: fonte.contatos, hoje: diaIsoSP(agora) }} />;
}
