import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import PaginaLegal from "@/features/legal/components/PaginaLegal";
import { POLITICA_DE_PRIVACIDADE } from "@/features/legal/politica-de-privacidade";

export const metadata: Metadata = { title: `Política de Privacidade | ${BRAND.name}` };

// Public: no login, outside `(app)` (no subscription gate, open to a deactivated
// company too). Listed in `proxy.ts` as public. The text lives in
// `features/legal/politica-de-privacidade.ts`.
export default function PrivacidadePage() {
  return <PaginaLegal texto={POLITICA_DE_PRIVACIDADE} documento="privacidade" />;
}
