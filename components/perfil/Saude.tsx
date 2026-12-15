"use client";

import { useState } from "react";
import { Switch, SwitchThumb, SwitchTrack } from "@/components/ui/switch";
import { ConfirmModal } from "@/components/agente/ui";

/**
 * Phase 3, T3-16 (D1, O3): the health-data switch (owner only; the route
 * enforces it). Turning it off asks first, because the health memories
 * already kept are erased in the same call.
 */
export default function Saude({ empresaId, inicial }: { empresaId: string; inicial: boolean }) {
  const [guarda, setGuarda] = useState(inicial);
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function salvar(proxima: boolean) {
    setSalvando(true);
    setErro(null);
    try {
      const res = await fetch(`/api/clients/${empresaId}/saude`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guarda: proxima }),
      });
      const corpo = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(corpo?.error ?? "não foi possível salvar");
      setGuarda(proxima);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não foi possível salvar");
    } finally {
      setSalvando(false);
      setConfirmando(false);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-apoio text-ink-2">Guardar dados de saúde nas lembranças da IA</span>
        <Switch
          checked={guarda}
          disabled={salvando}
          onCheckedChange={(v) => {
            if (v) void salvar(true);
            else setConfirmando(true);
          }}
          aria-label="Guardar dados de saúde nas lembranças da IA"
        >
          <SwitchTrack checked={guarda}>
            <SwitchThumb checked={guarda} />
          </SwitchTrack>
        </Switch>
      </div>
      <p className="mt-2 text-apoio text-ink-2">
        {guarda
          ? "Ligado: a IA pode guardar o que o cliente disse sobre a saúde dele."
          : "Desligado: nenhum detalhe de saúde fica nas lembranças, no resumo ou nas pendências."}
      </p>
      {erro && (
        <p className="mt-2 text-apoio" role="alert">
          {erro}
        </p>
      )}
      <ConfirmModal
        aberto={confirmando}
        title="Desligar os dados de saúde?"
        body="As lembranças de saúde que a IA já guardou desta empresa serão apagadas agora. Se ligar de novo, a IA volta a lembrar de saúde do zero."
        confirmLabel="Desligar e apagar"
        onCancel={() => setConfirmando(false)}
        onConfirm={() => void salvar(false)}
      />
    </div>
  );
}
