"use client";

import { useState } from "react";
import { CalendarCheck } from "lucide-react";
import { Switch, SwitchTrack, SwitchThumb } from "@/components/ui/switch";
import { Hint, SubBloco } from "./ui";

// AS CHAVES DE UM AGENTE EXTRA (27/11/2026, D3 e D8 de docs/plano-agentes-por-campanha.md).
// A chave do padrão segue sendo `AgentPowerToggle` (rota `publish`, `clients.agent_enabled`);
// a de um extra é a linha dele em `agentes`, pela rota `PATCH /api/clients/[id]/agentes`.
// O estado fica aqui (a rota devolve a linha): nada de reler a tela inteira.

type Acao = "ligar" | "desligar" | "permitir_agenda" | "tirar_agenda";

async function mudar(clientId: string, agenteId: string, acao: Acao): Promise<{ ativo: boolean; pode_agendar: boolean } | string> {
  try {
    const res = await fetch(`/api/clients/${clientId}/agentes`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agenteId, acao }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string; agente?: { ativo: boolean; pode_agendar: boolean } };
    if (!res.ok || !json.agente) return json.error ?? "Não foi possível salvar.";
    return json.agente;
  } catch {
    return "Falha de conexão. Tente de novo.";
  }
}

/** "Agente ativo" / "Desativado" de um agente extra, no cabeçalho do formulário. */
export function ChaveDoAgenteExtra({ clientId, agenteId, ativo: inicial }: { clientId: string; agenteId: string; ativo: boolean }) {
  const [ativo, setAtivo] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function alternar(proximo: boolean) {
    setErro(null);
    setSalvando(true);
    const r = await mudar(clientId, agenteId, proximo ? "ligar" : "desligar");
    setSalvando(false);
    if (typeof r === "string") setErro(r);
    else setAtivo(r.ativo);
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Switch
        checked={ativo}
        onCheckedChange={alternar}
        disabled={salvando}
        aria-label={ativo ? "Desativar agente" : "Ativar agente"}
        className="flex items-center gap-2 rounded-full border border-line bg-bloco px-3 py-1.5"
      >
        <span className={`text-apoio font-medium ${ativo ? "text-human-ink" : "text-ink-2"}`}>
          {salvando ? "Salvando…" : ativo ? "Agente ativo" : "Desativado"}
        </span>
        <SwitchTrack checked={ativo} tom="ativo">
          <SwitchThumb checked={ativo} />
        </SwitchTrack>
      </Switch>
      {erro && <p className="text-legenda text-danger-ink" role="alert">{erro}</p>}
    </div>
  );
}

/** "Pode marcar na agenda" (D3): a agenda é uma só da empresa; cada agente diz se marca. */
export function CampoPodeAgendar({ clientId, agenteId, podeAgendar: inicial }: { clientId: string; agenteId: string; podeAgendar: boolean }) {
  const [pode, setPode] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function alternar(proximo: boolean) {
    setErro(null);
    setSalvando(true);
    const r = await mudar(clientId, agenteId, proximo ? "permitir_agenda" : "tirar_agenda");
    setSalvando(false);
    if (typeof r === "string") setErro(r);
    else setPode(r.pode_agendar);
  }

  return (
    <SubBloco
      titulo="Pode marcar na agenda"
      icone={CalendarCheck}
      descricao="Desligado: quando a pessoa quiser marcar, ele pede ajuda ao time. A agenda continua uma só da empresa."
    >
      <div data-slot="pode-agendar" className="flex items-center justify-between gap-3">
        <Hint>{pode ? "Este agente pode marcar." : "Este agente não marca."}</Hint>
        <Switch checked={pode} onCheckedChange={alternar} disabled={salvando} aria-label="Pode marcar na agenda">
          <SwitchTrack checked={pode}>
            <SwitchThumb checked={pode} />
          </SwitchTrack>
        </Switch>
      </div>
      {erro && <p className="text-legenda text-danger-ink" role="alert">{erro}</p>}
    </SubBloco>
  );
}
