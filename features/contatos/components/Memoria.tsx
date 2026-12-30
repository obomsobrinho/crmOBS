"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { diaMesCurtoSP } from "@/lib/fuso";
import { fonteMemoriaDoNavegador } from "../api/navegador";
import { chavesDeContatos } from "../api/chaves";
import { useMemoriaDoContato } from "../hooks/useContatos";
import type { FonteMemoria, MemoriaDoContato } from "../api/memoria";

const ROTULO_CATEGORIA: Record<string, string> = {
  preferencia: "Preferência",
  restricao: "Restrição",
  necessidade: "Necessidade",
  saude: "Saúde",
  outro: "Lembrança",
};

function quando(iso: string | null): string {
  return iso ? diaMesCurtoSP(iso).replace(".", "") : "";
}

/**
 * Phase 3, T3-17 (business row 1 recommendation: the whole team that opens the
 * contact sees what the AI keeps; deleting is owner only, enforced in the
 * route). Read only list, 10 memories at a time; deleting patches the local
 * pages, never refetches the whole block.
 */
export default function Memoria({
  contatoId,
  clientId,
  phone,
  dono,
  fonte: fonteDaTela,
}: {
  contatoId: number;
  clientId: string;
  phone: string;
  dono: boolean;
  /** `/design` only: memory data instead of the database. */
  fonte?: FonteMemoria;
}) {
  const queryClient = useQueryClient();
  const fonte = fonteDaTela ?? fonteMemoriaDoNavegador();
  const m = useMemoriaDoContato(fonte, clientId, phone);
  const [erro, setErro] = useState<string | null>(null);

  const chaveMemorias = chavesDeContatos.memorias(phone);
  function tirarDaTela(id: number) {
    queryClient.setQueryData<{ pages: { itens: MemoriaDoContato[]; temMais: boolean }[] }>(chaveMemorias, (antes) =>
      antes
        ? { ...antes, pages: antes.pages.map((p) => ({ ...p, itens: p.itens.filter((x) => x.id !== id) })) }
        : antes,
    );
  }
  function limparDaTela() {
    queryClient.setQueryData<{ pages: { itens: MemoriaDoContato[]; temMais: boolean }[] }>(chaveMemorias, (antes) =>
      antes ? { ...antes, pages: [{ itens: [], temMais: false }] } : antes,
    );
  }
  async function apagar(corpo: { memoriaId: number | null; todas: boolean }) {
    setErro(null);
    try {
      const res = await fetch(`/api/contacts/${contatoId}/memorias`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      if (!res.ok) {
        const corpoErro = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(corpoErro?.error ?? "não foi possível apagar");
      }
      if (corpo.todas) limparDaTela();
      else if (corpo.memoriaId !== null) tirarDaTela(corpo.memoriaId);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não foi possível apagar");
      m.recarregar();
    }
  }

  if (m.carregando) return <p className="text-apoio text-ink-2">Carregando o que a IA lembra…</p>;
  if (m.erro) {
    return (
      <p className="text-apoio text-ink-2" role="alert">
        Não deu para abrir a memória deste contato.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-7" data-slot="contato-memoria">
      <section>
        <h2 className="text-cartao">Resumo da conversa</h2>
        <p className={m.resumo ? "mt-1.5 text-pretty break-words text-corpo" : "mt-1.5 text-apoio text-ink-2"}>
          {m.resumo?.texto ?? "A IA ainda não resumiu esta conversa."}
        </p>
      </section>
      {m.pendencias.length > 0 && (
        <section>
          <h2 className="text-cartao">Ficou pendente</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {m.pendencias.map((p) => (
              <li key={p.id} className="rounded-lg border border-warn-line bg-warn-surface px-3 py-2.5">
                <p className="break-words text-corpo font-semibold">{p.quer}</p>
                {p.falta && <p className="break-words text-apoio">Falta {p.falta}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-cartao">O que a IA lembra</h2>
          {dono && m.memorias.length > 0 && (
            <Button variant="link-discreto" size="link" className="max-md:h-11" onClick={() => void apagar({ memoriaId: null, todas: true })}>
              Apagar todas
            </Button>
          )}
        </div>
        {m.memorias.length === 0 ? (
          <p className="mt-1.5 text-apoio text-ink-2">Nenhuma lembrança guardada.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-2">
            {m.memorias.map((mem) => (
              <li key={mem.id} className="flex items-start justify-between gap-3 rounded-xl rounded-bl-sm bg-brand-surface px-3.5 py-3">
                <div className="min-w-0">
                  <p className="break-words text-corpo">{mem.texto}</p>
                  <p className="mt-0.5 text-legenda text-ink-2">
                    {[
                      ROTULO_CATEGORIA[mem.categoria] ?? "Lembrança",
                      mem.quem_disse === "time" ? "o time disse" : "o cliente disse",
                      mem.criado_em && quando(mem.criado_em),
                      mem.vale_ate && `vale até ${quando(mem.vale_ate)}`,
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                </div>
                {dono && (
                  <Button
                    variant="link-discreto"
                    size="link"
                    className="shrink-0 max-md:-my-2 max-md:h-11"
                    aria-label={`Apagar lembrança: ${mem.texto}`}
                    onClick={() => void apagar({ memoriaId: mem.id, todas: false })}
                  >
                    Apagar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {m.temMais && (
          <Button variant="link" size="link" className="mt-2 max-md:h-11" onClick={m.buscarMais}>
            Mostrar mais
          </Button>
        )}
      </section>
      {erro && (
        <p className="text-apoio text-danger-ink" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}
