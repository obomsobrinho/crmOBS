"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

// "Voltar" of the legal pages (owner, 02/12/2026): back to the page the person came
// from; with no history (opened in a new tab from /cadastro, or a typed address) it
// goes to /login, which is where a visitor without a session belongs.
export default function BotaoVoltar() {
  const router = useRouter();
  return (
    <Button
      type="button"
      variant="outline"
      size="primary"
      data-slot="legal-voltar"
      onClick={() => {
        if (window.history.length > 1) router.back();
        else router.push("/login");
      }}
    >
      <ArrowLeft size={16} aria-hidden />
      Voltar
    </Button>
  );
}
