"use client";

import { CheckCheck, FileText, Image as Imagem, Mic, MoreVertical, Paperclip, Phone, Smile, Video } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { AreaRolavel, DISSOLVER_PADRAO } from "@/components/ui/dissolver-rolagem";
import { formatTime } from "@/lib/format";
import { avatarPair, initials } from "@/lib/inbox";
import type { ParteDoLead, TipoDeParte } from "@/features/campanhas/sequencia";

// A PRÉVIA DA SEQUÊNCIA NUM CELULAR (pedido do dono, 02/12/2026): como a conversa fica no
// WhatsApp de quem envia, com o lead de exemplo no topo e as partes saindo em ordem, à
// direita, na pele do balão "você" da conversa (`BubbleView`). Só desenho: nada aqui é
// clicável, e o arquivo aparece pelo nome (o conteúdo de verdade sai no envio).

const ICONE: Record<Exclude<TipoDeParte, "texto">, typeof FileText> = {
  audio: Mic,
  imagem: Imagem,
  video: Video,
  documento: FileText,
};
const ROTULO: Record<Exclude<TipoDeParte, "texto">, string> = {
  audio: "Áudio",
  imagem: "Imagem",
  video: "Vídeo",
  documento: "Documento",
};
/** O "digitando" do cron fica entre 3 e 8 s por parte: a hora de cada balão anda um pouco. */
const ENTRE_PARTES_MS = 6_000;

function extensao(nome: string | null, mime: string | null): string | null {
  const daExtensao = nome?.match(/\.([a-z0-9]{2,5})$/i)?.[1];
  if (daExtensao) return daExtensao.toUpperCase();
  const doMime = mime?.split("/")[1]?.split(";")[0];
  return doMime ? doMime.toUpperCase() : null;
}

export default function CelularDaPrevia({ lead, partes, em }: { lead: string; partes: ParteDoLead[]; em: number }) {
  return (
    <div
      className="mx-auto flex h-[600px] w-full max-w-[320px] flex-col overflow-hidden rounded-[2.25rem] border-[7px] border-line-strong bg-raised shadow-[var(--panel-shadow)]"
      data-slot="editor-previa"
      aria-label={`Prévia no WhatsApp: como chega para ${lead}`}
      role="figure"
    >
      <div className="flex items-center gap-2.5 border-b border-line-soft px-3 py-2.5">
        <Avatar size="sm" style={avatarPair(lead)}>
          <AvatarFallback>{initials(lead) ?? "?"}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-apoio font-semibold text-ink">{lead}</p>
          <p className="text-legenda text-ink-3">online</p>
        </div>
        <div className="flex items-center gap-3 text-ink-3" aria-hidden>
          <Video size={17} />
          <Phone size={16} />
          <MoreVertical size={16} />
        </div>
      </div>

      <AreaRolavel tamanho={DISSOLVER_PADRAO} className="min-h-0 flex-1 bg-msg">
        <ol className="flex flex-col gap-2 px-3 py-4">
          {partes.length === 0 && <li className="self-center text-legenda text-ink-3">Nenhuma mensagem ainda.</li>}
          {partes.map((p, i) => {
            const hora = formatTime(new Date(em + i * ENTRE_PARTES_MS).toISOString());
            return (
              <li
                key={i}
                data-slot="previa-balao"
                data-tipo={p.tipo}
                className="max-w-[85%] self-end rounded-[16px_4px_16px_16px] border border-human-line bg-[var(--bubble-you-bg)] px-2.5 pb-1 pt-2 text-apoio text-[var(--bubble-you-fg)]"
              >
                {p.tipo === "texto" ? (
                  <p className="whitespace-pre-wrap break-words">{p.texto.trim() ? p.texto : <span className="italic opacity-70">(texto vazio)</span>}</p>
                ) : (
                  <ArquivoNoBalao parte={p} />
                )}
                <span className="mt-0.5 flex items-center justify-end gap-1 text-legenda text-[var(--bubble-you-hora)]">
                  {hora}
                  <CheckCheck size={14} aria-hidden />
                </span>
              </li>
            );
          })}
        </ol>
      </AreaRolavel>

      <div className="flex items-center gap-2 bg-msg px-2.5 pb-3 pt-1" aria-hidden>
        <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-raised px-3 text-ink-3">
          <Smile size={16} />
          <span className="flex-1 truncate text-legenda">Mensagem</span>
          <Paperclip size={15} />
        </div>
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--send-fill)] text-[var(--send-on)]">
          <Mic size={16} />
        </div>
      </div>
    </div>
  );
}

function ArquivoNoBalao({ parte }: { parte: Exclude<ParteDoLead, { tipo: "texto" }> }) {
  const Icone = ICONE[parte.tipo];
  const pronto = !!(parte.link || parte.arquivoPath);
  const nome = parte.nome ?? (pronto ? ROTULO[parte.tipo] : `${ROTULO[parte.tipo]} ainda não escolhido`);
  const ext = extensao(parte.nome, parte.mime);
  return (
    <div className="flex items-center gap-2.5 rounded-lg bg-raised/70 px-2.5 py-2">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-bloco text-ink-2">
        <Icone size={18} aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium">{nome}</span>
        <span className="block text-legenda opacity-75">{[ROTULO[parte.tipo], ext].filter(Boolean).join(" · ")}</span>
      </span>
    </div>
  );
}
