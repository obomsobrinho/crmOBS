"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Secao } from "@/features/legal/documento";

// The summary of a legal page. Computer: a sticky column that marks the section being
// read. Phone: "Neste documento", collapsed, that closes when a section is chosen.
// The headings carry `data-secao` (DocumentoLegal); the page itself scrolls.

/** How far below the top of the window a heading counts as "being read" (the bar is 60px). */
const LINHA_DE_LEITURA = 120;

export function SumarioLateral({ secoes }: { secoes: Secao[] }) {
  const [atual, setAtual] = useState(secoes[0]?.id ?? "");

  useEffect(() => {
    let quadro = 0;
    // The headings are server-rendered and never change: query them once, not per frame.
    const titulos = document.querySelectorAll<HTMLElement>("[data-secao]");
    const medir = () => {
      quadro = 0;
      let id = secoes[0]?.id ?? "";
      for (const h of titulos) {
        if (h.getBoundingClientRect().top < LINHA_DE_LEITURA) id = h.dataset.secao ?? id;
        else break;
      }
      // At the very end the last sections never reach the line: the last one is current.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
        id = secoes.at(-1)?.id ?? id;
      }
      setAtual(id);
    };
    const aoRolar = () => {
      if (!quadro) quadro = requestAnimationFrame(medir);
    };
    medir();
    window.addEventListener("scroll", aoRolar, { passive: true });
    window.addEventListener("resize", aoRolar);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("scroll", aoRolar);
      window.removeEventListener("resize", aoRolar);
    };
  }, [secoes]);

  return (
    <nav aria-label="Sumário" data-slot="legal-sumario" className="sticky top-21 flex flex-col gap-0.5 max-md:hidden">
      {secoes.map((s) => (
        <a
          key={s.id}
          href={`#${s.id}`}
          aria-current={s.id === atual ? "true" : undefined}
          className="block rounded-lg border-l-2 border-transparent px-2.5 py-1.5 text-apoio text-ink-2 transition-colors hover:bg-[var(--active-bg)] hover:text-ink aria-[current=true]:rounded-l-none aria-[current=true]:border-[var(--brand-fill)] aria-[current=true]:bg-brand-surface aria-[current=true]:font-semibold aria-[current=true]:text-brand-ink"
        >
          {s.texto}
        </a>
      ))}
    </nav>
  );
}

export function SumarioCelular({ secoes }: { secoes: Secao[] }) {
  const caixa = useRef<HTMLDetailsElement>(null);
  return (
    <details ref={caixa} data-slot="legal-sumario-celular" className="group mx-5 mb-4 md:hidden">
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl border border-line bg-raised px-3.5 py-3 text-apoio font-semibold text-ink [&::-webkit-details-marker]:hidden">
        Neste documento
        <span className="flex items-center gap-1 font-normal text-ink-3">
          {secoes.length} seções
          <ChevronDown size={15} aria-hidden className="transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <nav aria-label="Sumário" className="flex flex-col py-1.5">
        {secoes.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            onClick={() => {
              if (caixa.current) caixa.current.open = false;
            }}
            className="px-3.5 py-2.5 text-apoio text-ink-2 hover:text-ink"
          >
            {s.texto}
          </a>
        ))}
      </nav>
    </details>
  );
}
