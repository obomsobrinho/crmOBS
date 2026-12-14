// The companies of the paid cases. OBS is read READ-ONLY from production (persona and knowledge, SELECT and
// match_* RPC only, through the service client of the caller, which the launcher swaps for the read-only
// one). The law office of C02, C04, C05, C07, C12, C13, C16 is a FIXTURE written here: the real one belongs
// to a tenant that must never be read for tests (docs/nucleo-casos-de-teste.md, owner 2026-12-10).
import { AGENDA_PADRAO, type AgendaConfig } from "@/lib/agenda";
import { compilarDoTenant, compilePersona, type BusinessHours, type DayKey } from "@/lib/agent-prompt";
import { horarioCadastrado } from "@/lib/horarios";
import { embedTexts, toVector } from "@/lib/rag";
// eslint-disable-next-line no-restricted-imports -- test runner outside the app: the launcher swaps this client for the read-only one (scripts/ensaio/servico-somente-leitura.ts)
import type { createServiceClient } from "@/lib/supabase/service";
import type { AgendaDaCaso, Empresa } from "./motor";

type Svc = ReturnType<typeof createServiceClient>;

const DIAS: DayKey[] = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];

/** Monday to Friday between two times, weekend closed. */
export function segASex(de: string, ate: string): BusinessHours {
  return Object.fromEntries(
    DIAS.map((d) => [d, { open: d !== "sab" && d !== "dom", from: de, to: ate }]),
  ) as BusinessHours;
}

export function agendaDe(servico: { id: number; nome: string; duracaoMin: number }, horario: BusinessHours, extra: Partial<AgendaConfig> = {}): AgendaDaCaso {
  return {
    config: { ...AGENDA_PADRAO, ativa: true, antecedenciaMin: 120, horario, ...extra },
    servicos: [servico],
  };
}

const PERSONA_DO_ESCRITORIO = [
  "### IDENTIDADE",
  "Você é a assistente do Escritório Exemplo Advocacia no WhatsApp. Você atende em nome da advogada, com conversa natural.",
  "",
  "### SOBRE A EMPRESA",
  "Escritório de advocacia. Atuamos em Direito Previdenciário, Família, Ambiental, regularização de imóveis e inventários.",
  "Atendimento de segunda a sexta, das 8h às 18h.",
  "",
  "### O QUE VOCÊ FAZ",
  "Cumprimenta, entende em poucas palavras o que a pessoa precisa e passa para a advogada quando o assunto é jurídico.",
  "Você não dá parecer jurídico, não diz prazos nem direitos, e não informa valores de honorários, multas ou custas.",
  "Quando a pessoa pede documentos ou uma informação do caso dela, quem responde é a equipe.",
  "",
  "### TOM E ESTILO",
  "- Português brasileiro, conversa de WhatsApp. Frases curtas e educadas.",
].join("\n");

export function escritorioDeTeste(): Empresa {
  return {
    nome: "Escritório Exemplo (fixture)",
    clientId: "fixture-escritorio",
    persona: (agendaAtiva) => {
      const r = compilePersona({ mode: "avancado", persona: PERSONA_DO_ESCRITORIO, handoffNotice: "Vou verificar isso com a equipe e já te retorno.", agendaAtiva });
      if (!r.ok) throw new Error(`persona do escritório de teste não compila (${r.motivo})`);
      return r.persona;
    },
    horario: segASex("08:00", "18:00"),
    buscar: async () => [],
    origem: "fixture",
  };
}

/** Only for the dry run without database: a stand-in so every grader can run. Never used in a paid run. */
export function obsDeFixture(): Empresa {
  const texto = [
    "### IDENTIDADE",
    "Você é o Tony, atendente da OBS no WhatsApp.",
    "### SOBRE A EMPRESA",
    "A OBS faz atendimento inteligente pelo WhatsApp. Teste grátis em https://exemplo.invalid/teste",
    "### PREÇO",
    "A partir de R$ 197 por mês, com 7 dias grátis.",
  ].join("\n");
  return {
    nome: "OBS (fixture do modo seco)",
    clientId: "fixture-obs",
    persona: (agendaAtiva) => {
      const r = compilePersona({ mode: "avancado", persona: texto, agendaAtiva });
      if (!r.ok) throw new Error("persona de fixture não compila");
      return r.persona;
    },
    horario: segASex("13:00", "18:00"),
    buscar: async () => [],
    origem: "fixture",
  };
}

/**
 * The OBS tenant, read only. Exactly one `clients` row named "OBS" or an error (never another company).
 * `embutir` false (dry run) skips the embedding call: the knowledge search answers nothing.
 */
export async function carregarObs(svc: Svc, apiKey: string, embutir: boolean): Promise<Empresa> {
  const { data, error } = await svc
    .from("clients")
    .select("id, name, persona, agent_config, prompt_mode, regras_salvas")
    .eq("name", "OBS")
    .limit(2);
  if (error) throw error;
  if (!data || data.length !== 1 || data[0].name !== "OBS") throw new Error("Não achei UMA empresa chamada OBS.");
  const linha = data[0];
  const id = linha.id;
  const compilar = (agendaAtiva: boolean) => {
    const r = compilarDoTenant(linha, undefined, agendaAtiva);
    if (!r.ok && r.motivo !== "longo") throw new Error(`a persona da OBS não compila (${r.motivo})`);
    return r.persona as string;
  };
  compilar(false);

  const [{ count: trechos, error: e1 }, { count: restritos, error: e2 }] = await Promise.all([
    svc.from("knowledge_chunks").select("id", { count: "exact", head: true }).eq("client_id", id),
    svc.from("knowledge_documents").select("id", { count: "exact", head: true }).eq("client_id", id).eq("todos_os_agentes", false),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;

  const buscar = async (pergunta: string): Promise<string[]> => {
    if (!embutir || (trechos ?? 0) === 0 || !pergunta.trim()) return [];
    const [vetor] = await embedTexts(apiKey, [pergunta.slice(0, 2000)], undefined, 5_000);
    const busca = { p_client_id: id, p_query_embedding: toVector(vetor), p_match_count: 5 };
    const { data: achados, error: erro } =
      (restritos ?? 0) > 0 ? await svc.rpc("match_knowledge_chunks_do_agente", busca) : await svc.rpc("match_knowledge_chunks", busca);
    if (erro) throw erro;
    return (achados ?? []).map((m) => m.content).filter((t) => t.trim() !== "");
  };

  return {
    nome: `OBS (${trechos ?? 0} trechos de conhecimento)`,
    clientId: id,
    persona: compilar,
    horario: horarioCadastrado(linha.agent_config),
    buscar,
    origem: "banco",
  };
}
