import { Fragment } from "react";
import Link from "next/link";
import { lerDocumento, type Trecho } from "@/features/legal/documento";

// Draws one legal text (Terms of Use or Privacy Policy) from its content file. No hook,
// no state: a Server Component. The text lives in `features/legal/*.ts`, never here.

function Trechos({ trechos }: { trechos: Trecho[] }) {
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

export default function DocumentoLegal({ texto }: { texto: string }) {
  const blocos = lerDocumento(texto);
  return (
    <div data-slot="documento-legal" className="space-y-4 text-corpo text-ink-2">
      {blocos.map((b, i) => {
        switch (b.tipo) {
          case "titulo":
            return (
              <h1 key={i} className="text-pagina text-ink">
                {b.texto}
              </h1>
            );
          case "secao":
            return (
              <h2 key={i} className="pt-4 text-titulo text-ink">
                {b.texto}
              </h2>
            );
          case "paragrafo":
            return (
              <p key={i}>
                <Trechos trechos={b.trechos} />
              </p>
            );
          case "lista":
            return (
              <ul key={i} className="list-disc space-y-2 pl-5 marker:text-ink-3">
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
                          <td key={k} className="px-3 py-2.5 align-top first:pl-0">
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
