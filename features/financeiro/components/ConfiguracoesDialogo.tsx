"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import ConfiguracoesFormas from "./ConfiguracoesFormas";
import ConfiguracoesServicos from "./ConfiguracoesServicos";
import { Dialogo } from "./pecas";

export interface EstadoDaAba {
  sujo: boolean;
  travado: boolean;
}
export const PARADA: EstadoDaAba = { sujo: false, travado: false };

/** The settings of the Financeiro (owner only): payment methods and services. */
export default function ConfiguracoesDialogo({ onFechar }: { onFechar: () => void }) {
  const [formas, setFormas] = useState(PARADA);
  const [servicos, setServicos] = useState(PARADA);
  return (
    <Dialogo
      titulo="Configurações"
      onFechar={onFechar}
      sujo={formas.sujo || servicos.sujo}
      travado={formas.travado || servicos.travado}
      rodape={null}
      data-financeiro="configuracoes"
    >
      <Tabs defaultValue="formas" className="gap-3">
        <TabsList variant="filtro" className="justify-start gap-5 border-b border-line">
          <TabsTrigger variant="filtro" value="formas">
            Formas de pagamento
          </TabsTrigger>
          <TabsTrigger variant="filtro" value="servicos">
            Serviços
          </TabsTrigger>
        </TabsList>
        {/* Both stay mounted: what was typed in one survives a look at the other. */}
        <TabsContent value="formas" forceMount className="flex flex-col gap-3">
          <ConfiguracoesFormas onEstado={setFormas} />
        </TabsContent>
        <TabsContent value="servicos" forceMount className="flex flex-col gap-3">
          <ConfiguracoesServicos onEstado={setServicos} />
        </TabsContent>
      </Tabs>
    </Dialogo>
  );
}
