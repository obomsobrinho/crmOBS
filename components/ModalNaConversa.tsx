"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import type { AccessState, PlanKey } from "@/lib/billing";
import ModalDeCobranca from "@/components/ModalDeCobranca";

// O modal de cobrança em CONVERSAS (decisão do dono, 02/12/2026): a conta bloqueada abre
// as conversas em leitura, e o modal aparece por cima e FECHA (X, Esc ou clique fora),
// ficando a faixa vermelha. Fechado, não volta a cada troca de conversa nesta aba do
// navegador (`sessionStorage`); uma aba nova mostra de novo. Contatos e Pedidos ficam só
// com a faixa; o Perfil nunca tem modal (é onde se paga). Nas telas travadas o modal que
// não fecha mora em `/regularizar`.

const CHAVE = "modal-cobranca-fechado";

function jaFechado(kind: string): boolean {
  try {
    return sessionStorage.getItem(CHAVE) === kind;
  } catch {
    return false;
  }
}

export default function ModalNaConversa({
  access,
  papel,
  plano,
}: {
  access: AccessState;
  papel: string | null;
  plano: PlanKey | null;
}) {
  const pathname = usePathname();
  const [fechado, setFechado] = useState(() => typeof window !== "undefined" && jaFechado(access.kind));

  if (!access.blocked || fechado || !pathname.startsWith("/inbox")) return null;

  function fechar() {
    try {
      sessionStorage.setItem(CHAVE, access.kind);
    } catch {
      // sem sessionStorage, fecha só nesta montagem
    }
    setFechado(true);
  }

  return <ModalDeCobranca access={access} papel={papel} planoAtual={plano} fechavel onFechar={fechar} />;
}
