"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import {
  tagColor,
  TAG_COLOR_KEYS,
  type Tag,
} from "@/lib/crm";
import { coresDoRotulo } from "@/lib/rotulos";

// A caixa do chip, igual na etiqueta aplicada, na disponível e no convite. `max-w-full`: um
// nome longo corta em vez de estourar a coluna.
const CHIP = "flex h-6 max-w-full shrink-0 items-center rounded-sm px-2 text-legenda font-semibold max-md:h-8";

// Tags da conversa: aplica/remove rótulos do tenant e cria novos. Escrita direta
// (RLS por tenant). conversationId null (conversa sem linha em conversations)
// desabilita a seção.
export default function ContactTags({
  conversationId,
  clientId,
  antes = null,
}: {
  conversationId: number | null;
  clientId: string;
  /** The card's action, on the same row as the tags (and alone when there are no tags to show). */
  antes?: React.ReactNode;
}) {
  const supabase = createClient();
  const [all, setAll] = useState<Tag[]>([]);
  const [applied, setApplied] = useState<number[]>([]);
  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState<string>("violet");

  const ativo = conversationId != null;

  const load = useCallback(async () => {
    if (!ativo || conversationId == null) return;
    const [{ data: tags }, { data: links }] = await Promise.all([
      supabase.from("tags").select("id, name, color").order("name"),
      supabase
        .from("conversation_tags")
        .select("tag_id")
        .eq("conversation_id", conversationId),
    ]);
    setAll(tags ?? []);
    setApplied((links ?? []).map((l) => l.tag_id));
  }, [supabase, conversationId, ativo]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  async function apply(tagId: number) {
    if (conversationId == null || applied.includes(tagId)) return;
    setApplied((a) => [...a, tagId]); // otimista
    const { error } = await supabase.from("conversation_tags").insert({
      client_id: clientId,
      conversation_id: conversationId,
      tag_id: tagId,
    });
    if (error) setApplied((a) => a.filter((x) => x !== tagId));
  }

  async function unapply(tagId: number) {
    setApplied((a) => a.filter((x) => x !== tagId));
    const { error } = await supabase
      .from("conversation_tags")
      .delete()
      .eq("conversation_id", conversationId!)
      .eq("tag_id", tagId);
    if (error) setApplied((a) => [...a, tagId]);
  }

  async function createAndApply() {
    const name = newName.trim();
    if (!name || conversationId == null) return;
    const { data, error } = await supabase
      .from("tags")
      .insert({ client_id: clientId, name, color: newColor })
      .select("id, name, color")
      .maybeSingle();
    if (error || !data) return;
    const tag: Tag = data;
    setAll((t) => [...t, tag]);
    setNewName("");
    await apply(tag.id);
  }

  if (!ativo) return antes ? <div className="flex flex-wrap items-center gap-1.5">{antes}</div> : null;

  const appliedTags = all.filter((t) => applied.includes(t.id));
  const available = all.filter((t) => !applied.includes(t.id));

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {antes}
        {appliedTags.map((t) => (
          <span
            key={t.id}
            data-slot="painel-tag"
            className={cn(CHIP, "group gap-1.5")}
            // Na cor que a pessoa escolheu (24/11/2026, decisão do dono).
            style={{ background: coresDoRotulo(t.color).surface, color: coresDoRotulo(t.color).ink }}
          >
            <span className="truncate">{t.name}</span>
            <Button
              variant="nu"
              size="none"
              onClick={() => unapply(t.id)}
              aria-label={`Remover etiqueta ${t.name}`}
              className="opacity-55 hover:opacity-100 focus-visible:opacity-100"
            >
              <X size={12} />
            </Button>
          </span>
        ))}

        <Button
          variant="ghost"
          size="none"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={cn(
            CHIP,
            "border border-dashed border-line-strong text-ink-2 hover:border-ink hover:bg-transparent hover:text-ink",
            // 44px hit area on a phone without growing the chip.
            "max-md:relative max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-2",
          )}
        >
          + etiqueta
        </Button>
      </div>

      {open && (
        /* O seletor é um bloco DENTRO do cartão, então `bg-bloco` e raio
           interno. Era `bg-raised`, a mesma cor da coluna: sobre a lateral ele
           ficava sem caixa nenhuma, e só a borda dizia onde começava. */
        <div className="rounded-lg border border-line bg-bloco p-2.5">
          {available.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {available.map((t) => (
                <Button
                  key={t.id}
                  variant="ghost"
                  size="none"
                  onClick={() => apply(t.id)}
                  className={cn(
                    CHIP,
                    "gap-1.5 border border-line bg-raised text-ink hover:bg-[var(--active-bg)]",
                  )}
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ background: tagColor(t.color) }}
                    aria-hidden
                  />
                  <span className="truncate">{t.name}</span>
                </Button>
              ))}
            </div>
          )}
          <div className="flex gap-1">
            {TAG_COLOR_KEYS.map((c) => (
              <Button
                key={c}
                variant="ghost"
                size="none"
                onClick={() => setNewColor(c)}
                aria-label={`Cor ${c}`}
                className={cn(
                  "h-4 w-4 rounded-full transition-transform hover:bg-transparent",
                  newColor === c && "ring-2 ring-offset-1 ring-offset-bloco",
                )}
                style={{
                  background: tagColor(c),
                  boxShadow:
                    newColor === c ? `0 0 0 1px ${tagColor(c)}` : undefined,
                }}
              />
            ))}
          </div>
          <div className="mt-1.5 flex gap-1.5">
            <Input
              variant="limpo"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void createAndApply();
                }
              }}
              placeholder="Nova etiqueta"
              aria-label="Nome da nova etiqueta"
              className="w-auto flex-1 rounded-lg border border-[var(--input-line)] bg-[var(--input-bg)] px-2.5 py-1.5 text-legenda transition-colors"
            />
            <Button
              variant="brand"
              size="none"
              onClick={() => void createAndApply()}
              disabled={!newName.trim()}
              className="rounded-lg px-3 py-1.5 text-apoio font-semibold disabled:opacity-50"
            >
              Criar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
