"use client"; // fronteira de erro do Next: precisa ser componente do navegador

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { cardVariants } from "@/components/ui/card";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { cn } from "@/lib/utils";

/**
 * Uma tela que quebrou ao desenhar (docs/plano-dados-e-estado.md, 2.9): o cartão
 * da página com a frase e "Tentar de novo", e o menu do app continua no lugar
 * (esta fronteira fica abaixo do layout do `(app)`). Nunca a tela em branco.
 *
 * "Tentar de novo" lê dados novos antes de desenhar de novo (bug de 01/12/2026: um dado
 * errado no cache quebrava a tela a cada tentativa). A tela que quebrou saiu da árvore,
 * então as leituras dela ficaram sem observador: tirá-las do cache faz a nova tentativa
 * ler do servidor. Só invalidar não bastava: o dado velho voltaria à tela antes da
 * leitura nova. As leituras ativas (menu, sessão) só ficam velhas e releem no lugar.
 */
export default function Erro({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  useEffect(() => {
    console.error("tela quebrou:", error);
  }, [error]);
  const qc = useQueryClient();
  const tentar = useCallback(() => {
    qc.removeQueries({ type: "inactive" });
    void qc.invalidateQueries({ type: "active" });
    unstable_retry();
  }, [qc, unstable_retry]);
  return (
    <div className={cn(cardVariants({ variant: "pagina" }), "flex min-h-0 flex-1 flex-col items-center justify-center")}>
      <ErroDoBloco frase="Esta tela não abriu. Tente de novo; se continuar, recarregue a página." aoTentar={tentar} />
    </div>
  );
}
