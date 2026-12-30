"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { diaMesCurtoSP } from "@/lib/fuso";
import { BLOCO_DA_FICHA, CabecalhoBloco } from "@/components/ContactFields";
import { cn } from "@/lib/utils";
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

  const vazia = !m.carregando && !m.erro && !erro && !m.resumo && m.pendencias.length === 0 && m.memorias.length === 0 && !m.temMais;

  return (
    <div className={cn("flex flex-col gap-2", BLOCO_DA_FICHA)} data-slot="contato-memoria">
      <CabecalhoBloco rotulo="Memória" frase={vazia ? "Nada guardado ainda." : undefined} />
      {vazia ? null : m.carregando ? (
        <p className="text-apoio text-ink-2">Carregando o que a IA lembra…</p>
      ) : m.erro ? (
        <p className="text-apoio text-ink-2" role="alert">
          Não deu para abrir a memória deste contato.
        </p>
      ) : (
        <div className="space-y-4">
          {m.resumo && (
            <section>
              <p className="text-rotulo text-ink-2">Resumo da conversa</p>
              <p className="mt-1 text-apoio text-ink-1">{m.resumo.texto}</p>
            </section>
          )}
          {m.pendencias.length > 0 && (
            <section>
              <p className="text-rotulo text-ink-2">Ficou pendente</p>
              <ul className="mt-1 space-y-1">
                {m.pendencias.map((p) => (
                  <li key={p.id} className="text-apoio text-ink-1">
                    {p.quer}
                    {p.falta ? ` (falta: ${p.falta})` : ""}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section>
            <div className="flex items-center justify-between gap-2">
              <p className="text-rotulo text-ink-2">O que a IA lembra</p>
              {dono && m.memorias.length > 0 && (
                <Button
                  variant="link"
                  size="link"
                  // The hit area grows upwards: below it is the first "Apagar".
                  className="max-md:relative max-md:after:absolute max-md:after:inset-x-0 max-md:after:bottom-0 max-md:after:h-11"
                  onClick={() => void apagar({ memoriaId: null, todas: true })}
                >
                  Apagar todas
                </Button>
              )}
            </div>
            {m.memorias.length === 0 ? (
              <p className="mt-1 text-apoio text-ink-2">Nada guardado ainda.</p>
            ) : (
              <AreaRolavel className="max-h-64">
                <ul className="space-y-2 max-md:pb-2">
                  {m.memorias.map((mem) => (
                    <li key={mem.id} className="flex items-start justify-between gap-2">
                      <p className="text-apoio text-ink-1">
                        <span className="text-ink-2">
                          {ROTULO_CATEGORIA[mem.categoria] ?? "Lembrança"} ·{" "}
                          {mem.quem_disse === "time" ? "o time disse" : "o cliente disse"}
                          {mem.criado_em ? ` · ${quando(mem.criado_em)}` : ""}
                          {mem.vale_ate ? ` · vale até ${quando(mem.vale_ate)}` : ""}
                        </span>
                        <br />
                        {mem.texto}
                      </p>
                      {dono && (
                        <Button
                          variant="link"
                          size="link"
                          // Downwards, so the scroll area does not clip the first one.
                          className="max-md:relative max-md:after:absolute max-md:after:right-0 max-md:after:w-full max-md:after:min-w-11 max-md:after:top-0 max-md:after:h-11"
                          aria-label={`Apagar lembrança: ${mem.texto}`}
                          onClick={() => void apagar({ memoriaId: mem.id, todas: false })}
                        >
                          Apagar
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </AreaRolavel>
            )}
            {m.temMais && (
              <Button variant="link" size="link" onClick={m.buscarMais}>
                Mostrar mais
              </Button>
            )}
          </section>
          {erro && (
            <p className="text-apoio" role="alert">
              {erro}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
