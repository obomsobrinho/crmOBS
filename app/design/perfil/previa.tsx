"use client";

import { useMemo } from "react";
import NavRail from "@/components/NavRail";
import BillingBanner from "@/components/BillingBanner";
import Perfil from "@/components/perfil/Perfil";
import { dadosFicticios, fonteFicticia, type EstadoFicticio } from "./ficticio";

// A prévia do Perfil com a cobrança, em dados fictícios (a fonte também é fictícia:
// assinar, trocar, salvar e cancelar só esperam e respondem "ok").
export default function PreviaDoPerfil({ estado, papel }: { estado: EstadoFicticio; papel: "dono" | "atendente" }) {
  const dados = useMemo(() => dadosFicticios(estado, papel), [estado, papel]);
  const fonte = useMemo(() => fonteFicticia(estado), [estado]);
  return (
    <div className="flex h-dvh flex-col bg-canvas md:flex-row md:gap-3 md:p-3">
      <NavRail clientName="Ótica Vision" activeHref="/perfil" role={papel} travadas={dados.conta.access.blocked} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col md:gap-3">
        <BillingBanner access={dados.conta.access} isOwner={papel === "dono"} />
        <Perfil key={`${estado}-${papel}`} dados={dados} fonte={fonte} />
      </div>
    </div>
  );
}
