import { Fragment } from "react";
import Link from "next/link";
import { idDaSecao, type Bloco, type Trecho } from "@/features/legal/documento";

// Draws the body of one legal text (Terms of Use or Privacy Policy) on the reading sheet.
// No hook, no state: a Server Component. The text lives in `features/legal/*.ts`, never
// here; `partesDoDocumento` (documento.ts) already took the title and the update line to
// the page header.

export function Trechos({ trechos }: { trechos: Trecho[] }) {
  return trechos.map((t, i) => {
    if (t.link) {
      return (
        <Link key={i} href={t.link} className="font-medium text-brand-ink underline-offset-2 hover:underline">
          {t.texto}
        </Link>
      );
    }
    if (t.negrito) {
      return (
        <strong key={i} className="font-semibold text-ink">
          {t.texto}
        </strong>
      );
    }
    return <Fragment key={i}>{t.texto}</Fragment>;
  });
}

export default function DocumentoLegal({ blocos }: { blocos: Bloco[] }) {
  let secao = 0;
  return (
    // 68 characters a line and 27px between lines: long text reads comfortably on the
    // computer (prototype of 02/12/2026, section 5).
    <div data-slot="documento-legal" className="max-w-[68ch] space-y-3.5 text-base/[27px] text-ink max-md:text-base/[26px]">
      {blocos.map((b, i) => {
        switch (b.tipo) {
          case "titulo":
            return (
              <h2 key={i} className="text-titulo text-ink">
                {b.texto}
              </h2>
            );
          case "secao": {
            const id = idDaSecao(secao++);
            return (
              <h2
                key={i}
                id={id}
                data-secao={id}
                className="scroll-mt-24 pt-5 text-[20px]/7 font-bold tracking-[-0.01em] text-ink first:pt-0"
              >
                {b.texto}
              </h2>
            );
          }
          case "paragrafo":
            return (
              <p key={i}>
                <Trechos trechos={b.trechos} />
              </p>
            );
          case "lista":
            return (
              <ul key={i} className="list-disc space-y-1.5 pl-5 marker:text-ink-3">
                {b.itens.map((item, j) => (
                  <li key={j}>
                    <Trechos trechos={item} />
                  </li>
                ))}
              </ul>
            );
          case "tabela":
            return (
              <Fragment key={i}>
                {/* Computer: the table. Phone: one block per row, each value under its
                    column name, so nothing needs a sideways scroll at 375px. Only one of
                    the two is displayed (display: none also hides it from screen readers). */}
                <table data-slot="documento-tabela" className="w-full border-collapse text-apoio max-md:hidden">
                  <thead>
                    <tr className="border-b border-line-strong text-left">
                      {b.cabecalho.map((c, j) => (
                        <th key={j} scope="col" className="px-3 py-2 align-bottom font-semibold text-ink first:pl-0">
                          <Trechos trechos={c} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.linhas.map((linha, j) => (
                      <tr key={j} className="border-b border-line last:border-b-0">
                        {linha.map((c, k) => (
                          <td key={k} className="px-3 py-2.5 align-top text-ink-2 first:pl-0">
                            <Trechos trechos={c} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div data-slot="documento-tabela-celular" className="space-y-3 md:hidden">
                  {b.linhas.map((linha, j) => (
                    <dl key={j} className="space-y-2 rounded-lg border border-line-soft bg-bloco p-4 text-apoio">
                      {linha.map((c, k) => (
                        <div key={k}>
                          <dt className="text-rotulo text-ink-3 uppercase">
                            <Trechos trechos={b.cabecalho[k] ?? []} />
                          </dt>
                          <dd>
                            <Trechos trechos={c} />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ))}
                </div>
              </Fragment>
            );
        }
      })}
    </div>
  );
}
