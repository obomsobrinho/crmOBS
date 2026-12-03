import Link from "next/link";
import BrandMark from "@/components/BrandMark";
import { BRAND } from "@/lib/brand";
import type { PartesDoDocumento } from "@/features/legal/documento";
import { NOME_PRIVACIDADE, NOME_TERMOS, ROTA_PRIVACIDADE, ROTA_TERMOS } from "@/features/legal/versao";
import BotaoVoltar from "./BotaoVoltar";
import DocumentoLegal, { Trechos } from "./DocumentoLegal";
import LinksLegais from "./LinksLegais";
import { SumarioCelular, SumarioLateral } from "./SumarioLegal";

// The reading layout of the two public legal pages (/termos, /privacidade), from the
// prototype of 02/12/2026 (vault: assets/atenda/design-perfil-assinatura-2026-12-02,
// section 5), without its "Em poucas palavras" summary (legal text the owner has not
// reviewed). A sticky bar with the switch between the documents and "Voltar", a large
// title, a sticky summary on the left and the text on a wide sheet; one column on the
// phone. The page itself scrolls (it is not the app shell). No session, no data.
// Widths: 1120px page, 240px summary, 68ch line.

const DOCUMENTOS = [
  { chave: "termos", rota: ROTA_TERMOS, rotulo: NOME_TERMOS, ler: `Ler os ${NOME_TERMOS}` },
  { chave: "privacidade", rota: ROTA_PRIVACIDADE, rotulo: NOME_PRIVACIDADE, ler: `Ler a ${NOME_PRIVACIDADE}` },
] as const;

type DocumentoDaPagina = (typeof DOCUMENTOS)[number]["chave"];

// `partes` arrives parsed once, at module load, by the page (`partesDoDocumento`).
export default function PaginaLegal({ partes, documento }: { partes: PartesDoDocumento; documento: DocumentoDaPagina }) {
  const { titulo, atualizacao, corpo, secoes } = partes;
  const outro = DOCUMENTOS.find((d) => d.chave !== documento)!;

  return (
    <div id="topo" className="min-h-dvh bg-canvas">
      <a
        href="#documento"
        className="sr-only z-20 rounded-lg bg-raised px-3 py-2 text-apoio font-semibold text-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
      >
        Pular para o texto
      </a>

      <header className="sticky top-0 z-10 border-b border-line bg-[color-mix(in_srgb,var(--canvas)_88%,transparent)] backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-[1120px] items-center gap-4 px-8 max-md:h-14 max-md:px-4">
          <BrandMark size="sm" />
          <nav
            aria-label="Documentos"
            data-slot="legal-troca"
            className="mx-auto flex gap-0.5 rounded-[10px] border border-line bg-raised p-[3px] max-md:hidden"
          >
            {DOCUMENTOS.map((d) => (
              <Link
                key={d.chave}
                href={d.rota}
                aria-current={d.chave === documento ? "page" : undefined}
                className="rounded-[7px] px-3 py-[5px] text-apoio font-medium text-ink-2 transition-colors hover:bg-bloco hover:text-ink aria-[current=page]:bg-brand-surface aria-[current=page]:font-semibold aria-[current=page]:text-brand-ink"
              >
                {d.rotulo}
              </Link>
            ))}
          </nav>
          <div className="max-md:ml-auto">
            <BotaoVoltar />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1120px] px-8 pb-7 pt-12 max-md:px-5 max-md:pb-4 max-md:pt-7">
        <span className="text-rotulo text-ink-3 uppercase">Documento</span>
        <h1 className="mt-2.5 mb-3 max-w-[720px] text-pagina md:text-[40px]/[46px] md:tracking-[-0.03em]">{titulo}</h1>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-apoio text-ink-2">
          {atualizacao && (
            <span data-slot="legal-atualizacao">
              <Trechos trechos={atualizacao} />
            </span>
          )}
          <span>{secoes.length} seções</span>
          <Link href={outro.rota} className="font-medium text-brand-ink hover:underline md:hidden">
            {outro.ler}
          </Link>
        </div>
      </div>

      <SumarioCelular secoes={secoes} />

      <div className="mx-auto grid max-w-[1120px] grid-cols-[240px_minmax(0,1fr)] items-start gap-12 px-8 pb-16 max-md:grid-cols-1 max-md:gap-0 max-md:px-0 max-md:pb-10">
        <SumarioLateral secoes={secoes} />
        <article
          id="documento"
          tabIndex={-1}
          className="rounded-2xl border border-line bg-raised px-14 py-10 outline-none max-lg:px-10 max-md:rounded-none max-md:border-x-0 max-md:px-5 max-md:py-6"
        >
          <DocumentoLegal blocos={corpo} />
        </article>
      </div>

      <footer className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-8 pt-6 pb-12 text-legenda text-ink-3 max-md:px-5 max-md:pt-5">
        <span>{BRAND.footer}</span>
        <LinksLegais className="justify-start" />
        <a href="#topo" className="text-legenda text-ink-3 transition-colors hover:text-ink hover:underline md:ml-auto">
          Voltar ao topo
        </a>
      </footer>
    </div>
  );
}
