import type { ReactNode } from "react";
import BrandMark from "@/components/BrandMark";
import PainelMarca from "@/components/PainelMarca";
import LinksLegais from "@/features/legal/components/LinksLegais";
import { BRAND } from "@/lib/brand";

// O LAYOUT DAS TELAS DE ENTRADA: login, cadastro e definir senha (04/12/2026,
// dono: o cadastro "nem parece que é o mesmo design do login"). No computador, a
// coluna do formulário à esquerda e o painel de marca à direita, até a borda da
// tela; no celular, o formulário e depois a faixa do painel. Uma tela de entrada
// nova entra AQUI, e não copiando a grade do login.
//
// A coluna do formulário é `max-w-sm` de propósito: é a medida do login, que o
// dono aprovou, e numa tela larga quem ocupa o resto é o painel, não o campo.

/** Fora do componente: o painel é fixo, e a tela renderiza a cada tecla digitada. */
const PAINEL = <PainelMarca />;

export default function TelaDeEntrada({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-raised lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]">
      <main className="flex flex-1 flex-col items-center gap-6 px-5 pb-6 pt-10 lg:px-6 lg:py-6">
        <div className="my-auto w-full max-w-sm">{children}</div>

        <p className="text-center text-legenda text-ink-2">
          Precisa de ajuda?{" "}
          <a
            href={BRAND.whatsappAjuda}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-brand-ink hover:underline"
          >
            Fale com a gente no WhatsApp
          </a>
        </p>

        <LinksLegais novaAba />
      </main>
      {PAINEL}
    </div>
  );
}

/**
 * O selo grande e o título centralizado do login. Fica DENTRO do formulário de
 * cada tela (o e2e do login confere que o `form` leva o nome da marca).
 */
export function CabecalhoDaEntrada({
  titulo,
  children,
}: {
  titulo: string;
  /** O subtítulo, uma frase. */
  children?: ReactNode;
}) {
  return (
    <>
      <div className="pb-1">
        <BrandMark size="lg" />
      </div>
      <div className="space-y-1 pb-1 text-center">
        <h1 className="text-entrada">{titulo}</h1>
        {children && <p className="text-corpo text-ink-2">{children}</p>}
      </div>
    </>
  );
}
