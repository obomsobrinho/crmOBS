"use client";

import { Switch, SwitchThumb, SwitchTrack } from "@/components/ui/switch";

/** A switch with a touch target of its own; the name of what it turns on is its accessible label. */
export function Chave({ ligada, rotulo, aoMudar }: { ligada: boolean; rotulo: string; aoMudar: (ligada: boolean) => void }) {
  return (
    <Switch
      checked={ligada}
      onCheckedChange={aoMudar}
      aria-label={rotulo}
      className="flex h-8 w-11 shrink-0 items-center justify-center max-md:h-11"
    >
      <SwitchTrack checked={ligada}>
        <SwitchThumb checked={ligada} />
      </SwitchTrack>
    </Switch>
  );
}
