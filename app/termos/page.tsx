import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import PaginaLegal from "@/features/legal/components/PaginaLegal";
import { comDataDaVersao, partesDoDocumento } from "@/features/legal/documento";
import { TERMOS_DE_USO } from "@/features/legal/termos-de-uso";
import { NOME_TERMOS } from "@/features/legal/versao";

export const metadata: Metadata = { title: `${NOME_TERMOS} | ${BRAND.name}` };

// Parsed once per server instance, not per request.
const PARTES = partesDoDocumento(comDataDaVersao(TERMOS_DE_USO));

// Public: no login, outside `(app)` (no subscription gate, open to a deactivated
// company too). Listed in `proxy.ts` as public. The text lives in
// `features/legal/termos-de-uso.ts`.
export default function TermosPage() {
  return <PaginaLegal partes={PARTES} documento="termos" />;
}
