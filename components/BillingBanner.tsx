import Link from "next/link";
import { AlertTriangle, Eye } from "lucide-react";
import type { AccessState } from "@/lib/billing";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";

// Estado da conta em cima de toda página do app.
//
// Conta bloqueada não é expulsa do produto: ela continua vendo as conversas
// chegando, só não trabalha. Então precisa de um aviso permanente explicando
// exatamente o que parou, senão a pessoa acha que o sistema quebrou.
export default function BillingBanner({
  access,
  isOwner,
}: {
  access: AccessState;
  isOwner: boolean;
}) {
  if (access.blocked) {
    return (
      <Aviso tom="danger" forma="faixa" className="block py-3">
        <div className="flex items-start gap-2.5">
          <Eye size={17} className="mt-0.5 shrink-0 text-danger-ink" />
          <div className="min-w-0 flex-1">
            <p className="text-apoio font-semibold text-danger-ink">
              Modo leitura: {access.message}
            </p>
            <p className="text-apoio text-ink-2">
              As mensagens continuam chegando e você acompanha as conversas, mas
              o agente de IA não responde, o envio pelo sistema está parado e as
              outras telas ficam fechadas até a conta ficar em dia.
            </p>
          </div>
          <Button asChild>
            <Link href={isOwner ? "/perfil?aba=plano" : "/perfil?aba=empresa"}>
              {isOwner ? "Regularizar" : "Ver plano"}
            </Link>
          </Button>
        </div>
      </Aviso>
    );
  }

  if (access.warn) return <FaixaDeAvisoDaConta texto={access.warn} />;

  return null;
}

/**
 * A faixa âmbar que avisa sem bloquear: teste acabando, carência, cancelamento no
 * período e, desde 04/12/2026, a fatura que vence em até 3 dias (`avisoDoVencimento`,
 * lida no layout por `FaixaDoVencimento`). Um desenho só para os quatro.
 */
export function FaixaDeAvisoDaConta({ texto }: { texto: string }) {
  return (
    <Aviso forma="faixa" data-slot="aviso-da-conta">
      <AlertTriangle size={16} className="shrink-0 text-warn-ink" />
      <p className="min-w-0 flex-1 truncate text-apoio text-warn-ink">{texto}</p>
      <Link
        href="/perfil?aba=plano"
        className="shrink-0 text-legenda font-medium text-warn-ink underline transition-opacity hover:opacity-80"
      >
        Ver plano e pagamento
      </Link>
    </Aviso>
  );
}
