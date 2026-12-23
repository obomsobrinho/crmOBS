import ListaDaSessao from "@/features/conversas/components/ListaDaSessao";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

// CONVERSAS. Área migrada no passo 4 de docs/plano-dados-e-estado.md (16/11/2026): o
// layout NÃO lê o banco (D8). A sessão vem do layout do `(app)`, a lista e os números
// dos chips leem pelo cache no navegador (`features/conversas/hooks/useConversas.ts`,
// a MESMA função do banco de antes, `inbox_pagina`, com a RLS de quem chama), e a
// conferência das fotos de perfil a tela pede depois de abrir (`/api/contacts/fotos`).
export default function InboxLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* UM CARTÃO SÓ (23/12/2026): a lista, a conversa e a ficha são colunas dele,
          separadas por uma linha. Quem responde olha para as três ao mesmo tempo.
          No CELULAR é uma tela por vez: a lista se esconde sozinha com conversa aberta,
          e a conversa se esconde aqui quando a página é o vazio (`data-inbox-vazio`),
          por `:has`, porque o layout é Server Component e não sabe a rota. */}
      <Card variant="pagina" data-tela="conversas" className="flex min-h-0 flex-1 overflow-hidden">
        <ListaDaSessao />
        <main className="flex min-w-0 flex-1 overflow-hidden max-md:has-[[data-inbox-vazio]]:hidden">{children}</main>
      </Card>
    </div>
  );
}
