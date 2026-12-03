import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

// "Voltar" of the legal pages (owner, 03/12/2026): always a plain link to the Atenda
// home, no history logic. The home sends a visitor without a session to /login and a
// logged-in person to their screen (app/page.tsx).
export default function BotaoVoltar() {
  return (
    <Button asChild variant="outline" size="primary" data-slot="legal-voltar">
      <Link href="/">
        <ArrowLeft size={16} aria-hidden />
        Voltar
      </Link>
    </Button>
  );
}
