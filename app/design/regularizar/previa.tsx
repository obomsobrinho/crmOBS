"use client";

import { useMemo, useState } from "react";
import NavRail from "@/components/NavRail";
import BillingBanner from "@/components/BillingBanner";
import TelaTravada from "@/components/TelaTravada";
import ModalDeCobranca from "@/components/ModalDeCobranca";
import { Card } from "@/components/ui/card";
import { acessoFicticio, fonteFicticia, planoFicticio, type EstadoFicticio } from "../perfil/ficticio";

// A prévia do modal de cobrança em dados fictícios. `onde=travada` (padrão): uma tela
// travada, o modal não fecha. `onde=conversas`: o modal fecha e fica a faixa.
export default function PreviaDoModal({
  estado,
  papel,
  onde,
}: {
  estado: EstadoFicticio;
  papel: "dono" | "atendente";
  onde: "travada" | "conversas";
}) {
  const { access } = useMemo(() => acessoFicticio(estado), [estado]);
  const fonte = useMemo(() => fonteFicticia(estado), [estado]);
  const [fechado, setFechado] = useState(false);
  return (
    <div className="flex h-dvh flex-col bg-canvas md:flex-row md:gap-3 md:p-3">
      <NavRail
        clientName="Ótica Vision"
        activeHref={onde === "conversas" ? "/inbox" : "/painel"}
        role={papel}
        travadas={access.blocked}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col md:gap-3">
        <BillingBanner access={access} isOwner={papel === "dono"} />
        {onde === "travada" ? (
          <TelaTravada access={access} papel={papel} plano={planoFicticio(estado)} fonte={fonte} />
        ) : (
          <Card variant="pagina" className="flex-1 p-6 text-apoio text-ink-2">
            Aqui ficam as conversas, em modo leitura.
            {!fechado && (
              <ModalDeCobranca
                access={access}
                papel={papel}
                planoAtual={planoFicticio(estado)}
                fechavel
                onFechar={() => setFechado(true)}
                fonte={fonte}
              />
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
