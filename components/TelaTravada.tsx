"use client";

import type { AccessState, PlanKey } from "@/lib/billing";
import type { FonteDaCobranca } from "@/lib/cobranca-fonte";
import { Card } from "@/components/ui/card";
import ModalDeCobranca from "@/components/ModalDeCobranca";

// O fundo de uma tela travada (`/regularizar`): blocos vazios no lugar do conteúdo, que a
// conta bloqueada não vê, e o modal de cobrança que não fecha por cima.
export default function TelaTravada({
  access,
  papel,
  plano,
  fonte,
}: {
  access: AccessState;
  papel: string | null;
  plano: PlanKey | null;
  fonte?: FonteDaCobranca;
}) {
  return (
    <Card variant="pagina" className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-6 max-md:p-4" data-slot="tela-travada">
      <div aria-hidden className="h-8 w-40 rounded-lg bg-bloco" />
      <div aria-hidden className="grid flex-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl bg-bloco md:col-span-2" />
        <div className="rounded-xl bg-bloco" />
      </div>
      <ModalDeCobranca access={access} papel={papel} planoAtual={plano} fechavel={false} fonte={fonte} />
    </Card>
  );
}
