"use client";

import { PlayerAudio } from "@/components/ui/player-audio";
import { cn } from "@/lib/utils";
import { PELE_CLIENTE } from "./apoio";

/** Balão de mensagem de voz, do lado de quem mandou. Toca o próprio áudio. */
export function BalaoAudio({ url, segundos }: { url: string; segundos: number }) {
  return (
    <div data-slot="balao-audio" className={cn("max-w-full px-3 py-2.5", PELE_CLIENTE)}>
      <PlayerAudio src={url} segundos={segundos} />
    </div>
  );
}
