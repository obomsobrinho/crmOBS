"use client";

import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { diaMesLimpoSP } from "@/lib/fuso";
import { useCanalTenant } from "@/lib/use-canal-ao-vivo";
import { aplicarEventoDeNota } from "@/lib/notas-ao-vivo";
import { memberName, type Member } from "@/lib/team";
import type { ConversationNote } from "@/lib/crm";
import { CabecalhoBloco } from "./ContactFields";

const VISIVEIS = 3;

// Notas internas da conversa (visíveis só ao time, nunca vão ao WhatsApp).
//
// Aqui é só LEITURA, em linha do tempo. Escrever nota agora é a aba "Nota
// interna" do campo de escrita: manter uma segunda caixa de texto na lateral
// era pedir para a pessoa escolher entre dois lugares que fazem a mesma coisa.
// O realtime existe justamente por isso: a nota escrita no rodapé aparece aqui
// sem recarregar a página.
//
// Cada nota é um cartão amarelo (23/12/2026), a mesma cor da aba "Nota interna".
export default function ContactNotes({
  clientId,
  conversationId,
  myUserId,
  members,
  foraDaConversa = false,
}: {
  clientId: string;
  conversationId: number | null;
  myUserId: string;
  members: Member[];
  /** Na tela de Clientes não existe caixa de escrita: o vazio diz onde a nota nasce. */
  foraDaConversa?: boolean;
}) {
  const supabase = createClient();
  const [notes, setNotes] = useState<ConversationNote[]>([]);
  const [todas, setTodas] = useState(false);

  const authorLabel = useCallback(
    (userId: string | null) => {
      if (!userId) return "Removido";
      if (userId === myUserId) return "Você";
      const m = members.find((x) => x.userId === userId);
      return m ? memberName(m.email) : "Colega";
    },
    [members, myUserId]
  );

  const load = useCallback(async () => {
    if (conversationId == null) return;
    const { data } = await supabase
      .from("conversation_notes")
      .select("id, body, author_user_id, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false });
    setNotes(
      (data ?? []).map((n) => ({
        id: n.id,
        body: n.body,
        authorUserId: n.author_user_id,
        createdAt: n.created_at,
      }))
    );
  }, [supabase, conversationId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  // Nota escrita na aba "Nota interna" do rodapé cai aqui na hora. Canal do
  // tenant (02/10/2026, R-21/R-22): só as notas DESTA conversa, e o evento
  // encaixa a linha (por id) em vez de reler todas. A lista só é relida ao
  // reconectar ou ao voltar o foco. Dois painéis montados ao mesmo tempo (celular)
  // dividem o mesmo canal sem problema, e é por isso que o sufixo por instância
  // no nome do canal não existe mais aqui.
  useCanalTenant({
    clientId,
    tabelas: ["conversation_notes"],
    modo: "aplicar",
    ativo: conversationId != null,
    revalidar: () => void load(),
    // DELETE traz só o id (`aplicarEventoDeNota`): tira a nota se ela está na tela.
    aoEvento: (ev) => setNotes((cur) => aplicarEventoDeNota(cur, ev, conversationId)),
  });

  async function remove(id: number) {
    setNotes((n) => n.filter((x) => x.id !== id));
    const { error } = await supabase
      .from("conversation_notes")
      .delete()
      .eq("id", id);
    if (error) await load();
  }

  if (conversationId == null) return null;

  const mostradas = todas ? notes : notes.slice(0, VISIVEIS);
  const restantes = notes.length - mostradas.length;

  return (
    <div className="mx-4 mt-[18px] flex flex-col gap-1.5 border-t border-line-soft pt-4">
      <CabecalhoBloco rotulo="Notas" />

      {mostradas.map((n) => (
        <div
          key={n.id}
          data-slot="painel-nota"
          className="group rounded-md border border-[var(--nota-line)] bg-[var(--nota-bg)] px-2.5 py-2 text-apoio text-ink"
        >
          <p className="whitespace-pre-wrap break-words" style={{ textWrap: "pretty" }}>
            {n.body}
          </p>
          <span className="mt-0.5 flex items-center justify-between text-legenda text-[var(--nota-apoio)]">
            <span suppressHydrationWarning>
              {authorLabel(n.authorUserId)} · {diaMesLimpoSP(n.createdAt)}
            </span>
            <Button
              variant="nu"
              size="none"
              onClick={() => remove(n.id)}
              aria-label="Remover nota"
              className="opacity-0 hover:text-danger-ink focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100"
            >
              <Trash2 size={13} />
            </Button>
          </span>
        </div>
      ))}

      {notes.length === 0 && (
        <span className="text-apoio text-ink-3" style={{ textWrap: "pretty" }}>
          {foraDaConversa
            ? "Nenhuma nota ainda. Notas se escrevem na conversa, pela aba Nota interna."
            : "Nenhuma nota ainda. Use Nota interna na caixa de escrita."}
        </span>
      )}

      {restantes > 0 && (
        <Button
          variant="brand-ghost"
          size="none"
          onClick={() => setTodas(true)}
          className="self-start rounded-sm text-legenda transition-opacity hover:bg-transparent hover:opacity-80"
        >
          ver todas as {notes.length}
        </Button>
      )}
    </div>
  );
}
