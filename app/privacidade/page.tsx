import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import PaginaLegal from "@/features/legal/components/PaginaLegal";
import { comDataDaVersao, partesDoDocumento } from "@/features/legal/documento";
import { POLITICA_DE_PRIVACIDADE } from "@/features/legal/politica-de-privacidade";
import { NOME_PRIVACIDADE } from "@/features/legal/versao";

export const metadata: Metadata = { title: `${NOME_PRIVACIDADE} | ${BRAND.name}` };

// Parsed once per server instance, not per request.
const PARTES = partesDoDocumento(comDataDaVersao(POLITICA_DE_PRIVACIDADE));

// Public: no login, outside `(app)` (no subscription gate, open to a deactivated
// company too). Listed in `proxy.ts` as public. The text lives in
// `features/legal/politica-de-privacidade.ts`.
export default function PrivacidadePage() {
  return <PaginaLegal partes={PARTES} documento="privacidade" />;
}
