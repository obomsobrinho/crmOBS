import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { envPublico } from "@/lib/env";
import { idDoGa, idDoPixel } from "@/lib/medicao";
import { NOME_PRIVACIDADE, NOME_TERMOS, NOVA_ABA, ROTA_PRIVACIDADE, ROTA_TERMOS } from "@/features/legal/versao";

// The discreet footer links to the two legal pages (/login, /cadastro and the pages
// themselves). `novaAba` keeps a half-filled form alive: the entry screens open them in
// a new tab.
export default function LinksLegais({
  novaAba = false,
  className,
}: {
  novaAba?: boolean;
  className?: string;
}) {
  const alvo = novaAba ? NOVA_ABA : {};
  const classe = "toque-44 text-legenda text-ink-3 transition-colors hover:text-ink hover:underline";
  return (
    <nav aria-label="Documentos" data-slot="links-legais" className={cn("flex flex-wrap items-center justify-center gap-x-4 gap-y-1", className)}>
      <Link href={ROTA_TERMOS} className={classe} {...alvo}>
        {NOME_TERMOS}
      </Link>
      <Link href={ROTA_PRIVACIDADE} className={classe} {...alvo}>
        {NOME_PRIVACIDADE}
      </Link>
      {/* Mudar a escolha dos cookies depois (o aviso de components/Medicao.tsx reabre pelo atributo).
          Só existe quando há medição configurada: sem ela não há o que escolher. */}
      {idDoGa(envPublico.gaId) || idDoPixel(envPublico.pixelId) ? (
        <Button type="button" variant="nu" size="none" data-consent-open className={classe}>
          Preferências de cookies
        </Button>
      ) : null}
    </nav>
  );
}
