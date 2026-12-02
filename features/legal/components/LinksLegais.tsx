import Link from "next/link";
import { cn } from "@/lib/utils";
import { ROTA_PRIVACIDADE, ROTA_TERMOS } from "@/features/legal/versao";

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
  const alvo = novaAba ? { target: "_blank", rel: "noopener noreferrer" } : {};
  const classe = "text-legenda text-ink-3 transition-colors hover:text-ink hover:underline";
  return (
    <nav aria-label="Documentos" data-slot="links-legais" className={cn("flex flex-wrap items-center justify-center gap-x-4 gap-y-1", className)}>
      <Link href={ROTA_TERMOS} className={classe} {...alvo}>
        Termos de Uso
      </Link>
      <Link href={ROTA_PRIVACIDADE} className={classe} {...alvo}>
        Política de Privacidade
      </Link>
    </nav>
  );
}
