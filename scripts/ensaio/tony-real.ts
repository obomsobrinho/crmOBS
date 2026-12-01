import { createHash } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";
import { buildFallbackPersona, compilarDoTenant } from "@/lib/agent-prompt";

// `scripts/conferir-tony.mjs`: o prompt MONTADO do agente padrão de uma empresa
// (por padrão a OBS, o Tony), lido da linha real de `clients`, e o md5 dele nas
// duas formas do turno (agenda ligada e desligada). Só leitura; o texto nunca sai
// daqui, só o hash e o tamanho (docs/plano-agentes-por-campanha.md, seção 8).
//
// `antes` é o caminho do turno como era em `72644cf` (`personaDoTenant`, copiado
// aqui de propósito: é a referência congelada). `depois` é o caminho que o turno
// usa hoje para o agente padrão. Os dois têm de dar o mesmo md5.

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/** `personaDoTenant` de `lib/agent-turn.ts` em 72644cf, sem mudar uma vírgula do resultado. */
function antes(client: { persona?: unknown; agent_config?: unknown; prompt_mode?: unknown; regras_salvas?: unknown; name?: unknown }, agendaAtiva: boolean): string {
  const salva = texto(client.persona);
  const empresa = texto(client.name) ?? "";
  try {
    const r = compilarDoTenant(
      { persona: salva, agent_config: client.agent_config, prompt_mode: client.prompt_mode, regras_salvas: client.regras_salvas },
      undefined,
      agendaAtiva
    );
    if (r.ok) return r.persona;
    if (r.motivo === "longo") return r.persona;
  } catch {
    // igual ao turno
  }
  return salva ?? buildFallbackPersona(empresa);
}

const md5 = (s: string) => createHash("md5").update(s, "utf8").digest("hex");

export interface ConferenciaDoTony {
  ok: boolean;
  empresa: string;
  antes: { semAgenda: string; comAgenda: string; tamanho: number };
  depois: { semAgenda: string; comAgenda: string } | null;
  erro?: string;
}

export async function conferirTony(
  nome = "OBS",
  depois?: (row: Record<string, unknown>, agendaAtiva: boolean) => string
): Promise<ConferenciaDoTony> {
  const svc = createServiceClient();
  const { data, error } = await svc
    .from("clients")
    .select("persona, agent_config, prompt_mode, regras_salvas, name")
    .eq("name", nome)
    .maybeSingle();
  if (error || !data) return { ok: false, empresa: nome, antes: { semAgenda: "", comAgenda: "", tamanho: 0 }, depois: null, erro: error?.message ?? "empresa não encontrada" };
  const a = { semAgenda: md5(antes(data, false)), comAgenda: md5(antes(data, true)), tamanho: antes(data, true).length };
  if (!depois) return { ok: true, empresa: nome, antes: a, depois: null };
  const d = { semAgenda: md5(depois(data, false)), comAgenda: md5(depois(data, true)) };
  return { ok: a.semAgenda === d.semAgenda && a.comAgenda === d.comAgenda, empresa: nome, antes: a, depois: d };
}
