"use client";

import { useState } from "react";
import ConfiguracoesFormas from "./ConfiguracoesFormas";
import { Dialogo } from "./pecas";

export interface EstadoDaAba {
  sujo: boolean;
  travado: boolean;
}
export const PARADA: EstadoDaAba = { sujo: false, travado: false };

/** The payment methods of the company (owner only). Services have a page of their own. */
export default function ConfiguracoesDialogo({ onFechar }: { onFechar: () => void }) {
  const [formas, setFormas] = useState(PARADA);
  return (
    <Dialogo titulo="Formas de pagamento" onFechar={onFechar} sujo={formas.sujo} travado={formas.travado} rodape={null} data-financeiro="configuracoes">
      <div className="flex flex-col gap-3">
        <ConfiguracoesFormas onEstado={setFormas} />
      </div>
    </Dialogo>
  );
}
