import { buildFallbackPersona, compilarDoTenant, type LinhaDoTenant } from "@/lib/agent-prompt";
import type { PersonaOrigem } from "@/lib/agent-diagnostics";
import { mensagemDoErro } from "@/lib/falhas-do-turno";

// QUEM ATENDE ESTE TURNO (27/11/2026, docs/adr/2026-11-27-turn-agent-resolver.md).
// Regra pura, sem I/O: `processTurn` e a bancada leem os fatos e perguntam aqui.
// Ordem fixa: o agente da campanha que fez o contato nascer (ligado, não arquivado,
// compila) e, em qualquer outro caso, o agente padrão da empresa. O roteamento
// NUNCA silencia um turno: agente da campanha desligado cai no padrão.
//
// O padrão não tem prompt em `agentes`: ele vive em `clients` e é montado pelo
// código de antes (`personaDoPadrao`), que é como o Tony continua idêntico
// (docs/adr/2026-11-27-agent-as-entity-default-stays-in-clients.md).

/** Os motivos gravados em `agent_turns.agente_motivo` (o `check` do banco é a mesma lista). */
export const MOTIVOS_DO_AGENTE = [
  "padrao",
  "campanha",
  "campanha_desativado",
  "campanha_arquivado",
  "campanha_nao_compila",
  "reativacao",
  "lento",
  "erro",
] as const;
export type MotivoDoAgente = (typeof MOTIVOS_DO_AGENTE)[number];

/** Quanto o turno espera a leitura da origem antes de seguir com o padrão. */
export const TETO_DA_ORIGEM_MS = 500;

/** Uma linha de `agentes` como o turno a lê (pelo embed da campanha). */
export interface AgenteDaCampanha extends LinhaDoTenant {
  id: string;
  client_id: string;
  nome: string;
  padrao: boolean;
  ativo: boolean;
  arquivado_em: string | null;
  pode_agendar: boolean;
}

/**
 * O envio de campanha que fez o contato nascer: o mais recente desta empresa ao
 * telefone ANTES da primeira mensagem do contato nesta empresa, com o agente que a
 * campanha escolheu (null = o padrão).
 */
export interface NascimentoDaCampanha {
  campanhaId: string;
  enviadoEm: string;
  agente: AgenteDaCampanha | null;
}

export interface FatosDoTurno {
  clientId: string;
  /**
   * O que a leitura da origem trouxe (`origemDaCampanha`). null = não é lead desta
   * empresa. `nascimento: null` = o contato falou com a empresa antes do envio
   * (reativação); ausente = origem sem nascimento lido (a bancada): o padrão.
   */
  origem: { nascimento?: NascimentoDaCampanha | null } | null;
  /** A leitura da origem passou do teto (`TETO_DA_ORIGEM_MS`). */
  lento?: boolean;
  /** A leitura da origem falhou. */
  erro?: boolean;
  /** O prompt do agente da campanha compila (`personaDoAgente`); o chamador decide uma vez. */
  compila?: (a: AgenteDaCampanha) => boolean;
}

export interface AgenteEscolhido {
  /** O agente extra que atende; null = o padrão da empresa. */
  extra: AgenteDaCampanha | null;
  motivo: MotivoDoAgente;
}

const PADRAO = (motivo: MotivoDoAgente): AgenteEscolhido => ({ extra: null, motivo });

/** A regra: quem atende este turno e por quê. */
export function escolherAgente(f: FatosDoTurno): AgenteEscolhido {
  if (f.lento) return PADRAO("lento");
  if (f.erro) return PADRAO("erro");
  if (!f.origem || f.origem.nascimento === undefined) return PADRAO("padrao");
  const n = f.origem.nascimento;
  if (!n) return PADRAO("reativacao");
  const a = n.agente;
  // Sem agente escolhido, o padrão da empresa, ou agente de outra empresa (a chave
  // composta não deixa, mas a regra não confia nisso): o padrão.
  if (!a || a.padrao || a.client_id !== f.clientId) return PADRAO(a?.padrao ? "campanha" : "padrao");
  if (a.arquivado_em) return PADRAO("campanha_arquivado");
  if (!a.ativo) return PADRAO("campanha_desativado");
  if (f.compila && !f.compila(a)) return PADRAO("campanha_nao_compila");
  return { extra: a, motivo: "campanha" };
}

/**
 * O prompt montado e de onde veio. `erro` = a montagem do padrão falhou e o turno serve
 * a queda (`salva`/`fallback`); `erroDoExtra` = o agente da campanha não montou e o
 * padrão atende. Os dois vão ao diagnóstico do turno (lib/falhas-do-turno.ts).
 */
export interface PromptDoAgente {
  persona: string;
  origem: PersonaOrigem;
  erro?: string;
  erroDoExtra?: string;
}

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/**
 * O prompt do agente PADRÃO, montado da linha de `clients`: o `personaDoTenant` de
 * antes de 27/11/2026, sem mudar um byte (provado por `e2e/agente-do-turno.design.spec.ts`
 * e, contra a linha real da OBS, por `scripts/conferir-tony.mjs`).
 *
 * ⚠️ `clients.persona` é registro e QUEDA: se a montagem falhar, o pior caso é o texto
 * salvo, nunca um agente mudo. "longo" NÃO cai para a salva (servir um prompt de meses
 * atrás é pior que um comprido): vai montado, e a origem registra.
 */
function personaDoPadrao(
  client: LinhaDoTenant & { name?: unknown },
  agendaAtiva: boolean
): PromptDoAgente {
  const salva = texto(client.persona);
  const empresa = texto(client.name) ?? "";
  let erro: string;
  try {
    const r = compilarDoTenant(
      { persona: salva, agent_config: client.agent_config, prompt_mode: client.prompt_mode, regras_salvas: client.regras_salvas },
      undefined,
      agendaAtiva
    );
    if (r.ok) return { persona: r.persona, origem: "montada" };
    if (r.motivo === "longo") return { persona: r.persona, origem: "montada_longa" };
    erro = `a configuração não compila (${r.motivo})`;
  } catch (e) {
    // Montagem de texto nunca derruba atendimento: a queda é de propósito e o erro vai
    // ao diagnóstico do turno (`falhas`, etapa `persona`).
    erro = mensagemDoErro(e);
  }
  return salva ? { persona: salva, origem: "salva", erro } : { persona: buildFallbackPersona(empresa), origem: "fallback", erro };
}

/** O prompt de um agente extra, ou o erro quando não compila (o turno cai no padrão). */
function personaDoExtra(a: AgenteDaCampanha, agendaAtiva: boolean): PromptDoAgente | { erro: string } {
  try {
    const r = compilarDoTenant(a, undefined, agendaAtiva && a.pode_agendar);
    if (r.ok) return { persona: r.persona, origem: "montada" };
    if (r.motivo === "longo") return { persona: r.persona, origem: "montada_longa" };
    return { erro: `a configuração não compila (${r.motivo})` };
  } catch (e) {
    // Cai no padrão de propósito; o erro vai ao diagnóstico (etapa `agente_extra`).
    return { erro: mensagemDoErro(e) };
  }
}

/** O agente extra compila? O mesmo despacho do turno (`compilarDoTenant`). */
export const agenteCompila = (a: AgenteDaCampanha): boolean => "persona" in personaDoExtra(a, false);

/**
 * O prompt do agente escolhido: o extra pela linha dele, o padrão pela linha de
 * `clients`. Um extra que não compila cai no padrão (o resolvedor já devolve
 * `campanha_nao_compila` quando recebe `agenteCompila`).
 */
export function personaDoAgente(
  fonte: { padrao: LinhaDoTenant & { name?: unknown }; extra: AgenteDaCampanha | null },
  agendaAtiva = false
): PromptDoAgente {
  if (!fonte.extra) return personaDoPadrao(fonte.padrao, agendaAtiva);
  const doExtra = personaDoExtra(fonte.extra, agendaAtiva);
  if ("persona" in doExtra) return doExtra;
  const padrao = personaDoPadrao(fonte.padrao, agendaAtiva);
  return { ...padrao, erroDoExtra: doExtra.erro };
}

/** A agenda vale para este agente? O padrão segue a empresa; o extra precisa de `pode_agendar`. */
export const agentePodeAgendar = (extra: AgenteDaCampanha | null): boolean => !extra || extra.pode_agendar;
