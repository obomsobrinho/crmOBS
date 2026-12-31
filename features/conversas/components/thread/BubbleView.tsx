"use client";

import { Bell, Bot, CheckCheck, Megaphone } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTime } from "@/lib/format";
import type { Bubble } from "@/lib/types";
import { transcricaoDoAudio } from "./bolhas";
import { MediaView } from "./MediaView";

// As peles (fundo, tinta e tinta da hora) moram em `.balao-*` (app/globals.css), iguais
// na bancada e na prévia da campanha: cliente cinza, IA lilás, time grafite.
const PELE = {
  cliente: "balao-cliente",
  ia: "balao-ia",
  voce: "balao-time",
  falha: "balao-falha",
} as const;

export function BubbleView({
  b,
  inicio,
  fim,
  inicial,
}: {
  b: Bubble;
  /** Primeiro balão da sequência: respira mais do anterior. */
  inicio: boolean;
  /** Último da sequência: leva o canto de 4px e o avatar de quem falou. */
  fim: boolean;
  /** A letra do avatar do time. */
  inicial: string;
}) {
  const out = b.side === "out";
  const failed = b.status === "failed";
  const audio = transcricaoDoAudio(b);
  const autor = b.campanha ? "Campanha" : b.lembrete ? "Lembrete automático" : b.author === "ia" ? "IA" : b.author === "voce" ? "Você" : null;

  return (
    <div className={cn("msg-in flex items-end gap-2", inicio ? "mt-3" : "mt-1", out && "justify-end")}>
      <div
        data-slot="conversa-balao"
        data-autor={failed ? "falha" : b.author}
        data-lado={out ? "out" : "in"}
        data-fim={fim ? "sim" : undefined}
        data-campanha={b.campanha ? "sim" : undefined}
        data-lembrete={b.lembrete ? "sim" : undefined}
        className={cn("balao text-mensagem", PELE[failed ? "falha" : b.author], b.status === "pending" && "opacity-60")}
      >
        {!out && <span className="sr-only">Cliente: </span>}
        {b.mediaUrl && <MediaView url={b.mediaUrl} type={b.mediaType ?? null} />}
        {audio ? (
          // O texto de um áudio recebido é o que a máquina ouviu, não o que a pessoa escreveu:
          // menor e com o nome, para não passar por mensagem digitada (dono, 24/12/2026).
          <div data-slot="conversa-balao-transcricao" className="max-w-80 text-legenda text-ink-2">
            {audio.texto ? (
              <>
                <span className="block font-semibold">Transcrição</span>
                {audio.texto}
              </>
            ) : (
              "Não foi possível transcrever este áudio."
            )}
          </div>
        ) : (
          b.content
        )}
        <span
          data-slot="conversa-balao-hora"
          className={cn("mt-[3px] flex items-center gap-[5px] text-legenda tabular-nums text-[var(--balao-hora)]", out && "justify-end")}
          suppressHydrationWarning
        >
          {b.campanha && <Megaphone size={12} aria-hidden />}
          {b.lembrete && <Bell size={12} aria-hidden />}
          <span>
            {autor && `${autor} · `}
            {b.status === "pending" ? "enviando…" : failed ? "falhou" : formatTime(b.created_at)}
          </span>
          {/* ⚠️ ISTO É "SAIU", NÃO "FOI LIDA": o recibo de leitura não é gravado em
              `chat_messages`, então nada aqui pode sugerir que a pessoa leu. */}
          {out && !failed && b.status !== "pending" && <CheckCheck size={14} aria-label="enviada" />}
        </span>
      </div>
      {/* O avatar fica só no fim da sequência; antes dele, o lugar vazio alinha os balões. */}
      {out && (
        <span
          aria-hidden
          data-slot="conversa-balao-autor"
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-full text-legenda font-bold max-md:hidden",
            fim && (b.author === "ia" ? "bg-brand-surface text-brand-ink" : "bg-team text-[var(--team-on)]")
          )}
        >
          {fim && (b.campanha ? <Megaphone size={14} /> : b.author === "ia" ? <Bot size={14} /> : inicial)}
        </span>
      )}
    </div>
  );
}
