import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";
import PaginaLegal from "@/features/legal/components/PaginaLegal";
import { TERMOS_DE_USO } from "@/features/legal/termos-de-uso";

export const metadata: Metadata = { title: `Termos de Uso | ${BRAND.name}` };

// Public: no login, outside `(app)` (no subscription gate, open to a deactivated
// company too). Listed in `proxy.ts` as public. The text lives in
// `features/legal/termos-de-uso.ts`.
export default function TermosPage() {
  return <PaginaLegal texto={TERMOS_DE_USO} documento="termos" />;
}
