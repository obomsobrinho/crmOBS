import Link from "next/link";
import BrandMark from "@/components/BrandMark";
import { cardVariants } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import DocumentoLegal from "./DocumentoLegal";
import LinksLegais from "./LinksLegais";

// The frame of the two public legal pages (/termos, /privacidade): the same canvas and
// `pagina` card as /cadastro and /recuperar-senha, wider for reading, edge to edge on
// the phone. The page itself scrolls (it is not the app shell). No session, no data.
export default function PaginaLegal({ texto }: { texto: string }) {
  return (
    <div className="min-h-dvh bg-canvas px-4 py-10 max-md:p-0">
      <article
        className={cn(
          cardVariants({ variant: "pagina" }),
          "mx-auto w-full max-w-3xl space-y-8 p-10 max-md:max-w-none max-md:space-y-6 max-md:px-5 max-md:pb-10 max-md:pt-10"
        )}
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-6">
          <BrandMark />
          <Link
            href="/login"
            className="text-legenda font-medium text-brand-ink hover:underline"
          >
            Entrar
          </Link>
        </header>

        <DocumentoLegal texto={texto} />

        <footer className="border-t border-line pt-6">
          <LinksLegais />
        </footer>
      </article>
    </div>
  );
}
