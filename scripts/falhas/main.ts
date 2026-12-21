// CONFERÊNCIA DAS FALHAS DO TURNO (01/12/2026, agente sólido A, B e C): roda
// `processTurn` de verdade contra um banco, uma Evolution e um modelo de mentira
// (nada sai da máquina), um cenário por etapa que pode falhar, e imprime em JSON o
// que o turno fez: as falhas no diagnóstico, as gravadas em `agent_turns`, quantas
// mensagens saíram e o silêncio. Lido por `e2e/falhas-do-turno.design.spec.ts`.
import { processTurn } from "@/lib/agent-turn";
import { SAIDA_DA_AGENDA_VAZIA } from "@/lib/agenda";
import type { AgentOutput } from "@/lib/agent";
import type { AgenteDaCampanha } from "@/lib/agente-do-turno";
import { consultas, definirRegra, type Consulta, type Resposta } from "./svc-falso";
import { rodarDepois } from "./next-server-falso";
import { envio } from "./evolution-falsa";
import { espera } from "@/lib/aviso-envio";

// Sem espera de verdade entre as tentativas do aviso: a conferência roda em milissegundos.
espera.ms = [0, 0];

const CID = "00000000-0000-4000-8000-000000000001";
const FONE = "5531999990000@s.whatsapp.net";
const HORA = 60 * 60_000;

const CLIENTE = {
  persona: "### IDENTIDADE\nVocê é o Tony, da OBS.\n\n### A EMPRESA\nVende o Atenda.",
  agent_config: { agentName: "Tony" } as Record<string, unknown>,
  agenda_config: null as unknown,
  prompt_mode: "avancado",
  regras_salvas: [],
  name: "OBS",
  subscription_status: "active",
  trial_ends_at: null,
  grace_until: null,
  agent_published_at: "2026-10-01T00:00:00Z",
  agent_enabled: true,
  notify_group_jid: "120363000000000000@g.us",
  evolution_instance: "obs",
  ia_limite_tokens: null as number | null,
  billing_plan: null,
  vitalicio_desde: "2026-10-01T00:00:00Z",
  bloqueado_em: null,
  desativada_em: null,
};

const SAIDA: AgentOutput = {
  messages: ["Oi! Como posso ajudar?"],
  action: "none",
  summary: "",
  preferencia_horario: "",
  pedido_novo: false,
  motivo: "",
  pedido_aberto: 0,
  informacao_nova: false,
  agenda: SAIDA_DA_AGENDA_VAZIA,
  midia: "",
};
const PAUSAR: Partial<AgentOutput> = { messages: ["Vou verificar com o time."], action: "pausar", summary: "Quer falar de preço.", pedido_novo: true, motivo: "preco" };

const erro = (tabela: string): Resposta => ({ error: { message: `falso: ${tabela}` } });
const eh = (c: Consulta, tabela: string, op: Consulta["op"], trecho?: string) =>
  c.tabela === tabela && c.op === op && (!trecho || c.colunas.includes(trecho) || JSON.stringify(c.valores ?? "").includes(trecho));

// Uma campanha mandada há 30 min a este telefone (a origem e a primeira resposta).
const ENVIADO = new Date(Date.now() - HORA / 2).toISOString();
const campanha = (c: Consulta): Resposta | undefined => {
  if (eh(c, "prospeccao_leads", "select")) return { data: [{ id: 1, nome: "Pousada Teste", cidade: null, parou_em: null, prospeccao_buscas: null }] };
  if (eh(c, "prospeccao_campanha_leads", "select"))
    return { data: { lead_id: 1, variante: 0, enviado_em: ENVIADO, texto: "Bom dia! Sou o Tony, da OBS.", prospeccao_campanhas: { id: "c1", client_id: CID, prospeccao_variantes: [], agentes: null } } };
  return undefined;
};

// A SEQUÊNCIA AINDA SAINDO (02/12/2026): o cron reservou o lead há 20 s (`texto` nulo) e a
// mensagem do contato já está gravada. `terminaNa` = em qual releitura da origem a
// sequência acabou (o texto aparece); sem ele, ela segue saindo.
const MENU_DE_ROBO = "Olá! Digite 1 para orçamento ou 2 para falar com o financeiro.";
const PESSOA = "Oi, aqui é a Ana, dona da pousada. Pode falar.";
const sequenciaSaindo = (mensagem: string, terminaNa?: number) => {
  const reservado = new Date(Date.now() - 20_000).toISOString();
  let leituras = 0;
  return (c: Consulta): Resposta | undefined => {
    if (eh(c, "prospeccao_leads", "select")) return { data: [{ id: 1, nome: "Pousada Teste", cidade: null, parou_em: null, prospeccao_buscas: null }] };
    if (eh(c, "prospeccao_campanha_leads", "select")) {
      leituras++;
      const texto = terminaNa !== undefined && leituras >= terminaNa ? "Bom dia! Sou o Tony, da OBS." : null;
      // Sem texto gravado, a origem usa o texto da variante (o que vai sair).
      const variantes = [{ ordem: 0, texto: "Bom dia, {empresa}! Sou o Tony, da OBS." }];
      return { data: { lead_id: 1, variante: 0, enviado_em: reservado, texto, prospeccao_campanhas: { id: "c1", client_id: CID, prospeccao_variantes: variantes, agentes: null } } };
    }
    if (eh(c, "chat_messages", "select", "bot_message"))
      return { data: [{ user_message: mensagem, bot_message: null, created_at: new Date().toISOString(), media_url: null, message_type: "conversation" }] };
    return undefined;
  };
};

// UM PEDIDO JÁ ABERTO (06/12/2026): a fila traz o pedido com o `avisado_em` dado e a conversa já tem
// `handoff_at`. `avisadoHaMin` nulo = o aviso nunca saiu (pendente).
const pedidoAberto = (avisadoHaMin: number | null) => (c: Consulta): Resposta | undefined => {
  if (eh(c, "handoffs", "select", "avisado_em"))
    return { data: [{ id: 5, summary: "Quer falar de preço.", motivo: null, avisado_em: avisadoHaMin === null ? null : new Date(Date.now() - avisadoHaMin * 60_000).toISOString() }] };
  if (eh(c, "conversations", "select", "pending_instruction")) return { data: { pending_instruction: null, handoff_at: new Date(Date.now() - HORA).toISOString() } };
  return undefined;
};
const ATUALIZAR: Partial<AgentOutput> = { messages: ["Anotei."], action: "pausar", summary: "Quer o preço até sexta.", pedido_novo: false, pedido_aberto: 1, informacao_nova: true, motivo: "preco" };

interface Cenario {
  nome: string;
  /** A etapa que deve aparecer nas falhas (ou null quando o cenário prova outra coisa). */
  etapa: string | null;
  regra?: (c: Consulta) => Resposta | undefined;
  cliente?: Partial<typeof CLIENTE>;
  saida?: Partial<AgentOutput>;
  evolutionAceita?: boolean;
  dryRun?: boolean;
  agenteDaBancada?: AgenteDaCampanha;
  mensagem?: string;
}

const CENARIOS: Cenario[] = [
  { nome: "nada falha", etapa: null },
  { nome: "origem de campanha", etapa: "origem", regra: (c) => (eh(c, "prospeccao_leads", "select") ? erro("prospeccao_leads") : undefined) },
  { nome: "primeira mensagem do contato", etapa: "primeira_mensagem", regra: (c) => campanha(c) ?? (eh(c, "chat_messages", "select") && c.colunas === "created_at" ? erro("chat_messages") : undefined) },
  { nome: "conversa", etapa: "conversa", regra: (c) => (eh(c, "conversations", "select", "pending_instruction") ? erro("conversations") : undefined) },
  { nome: "pedidos resolvidos", etapa: "pedidos_resolvidos", regra: (c) => (eh(c, "handoffs", "select", "closed_at") ? erro("handoffs") : undefined) },
  { nome: "fila de pedidos", etapa: "fila_de_pedidos", regra: (c) => (eh(c, "handoffs", "select", "motivo") ? erro("handoffs") : undefined) },
  { nome: "persona não compila", etapa: "persona", cliente: { prompt_mode: "guiado", agent_config: {}, persona: null as unknown as string } },
  { nome: "agente da bancada não compila", etapa: "agente_extra", dryRun: true, agenteDaBancada: { id: "a2", client_id: CID, nome: "Chalés", padrao: false, ativo: true, arquivado_em: null, pode_agendar: false, persona: null, agent_config: {}, prompt_mode: "guiado", regras_salvas: [] } as unknown as AgenteDaCampanha },
  { nome: "base de conhecimento", etapa: "conhecimento", regra: (c) => (eh(c, "knowledge_chunks", "select") ? erro("knowledge_chunks") : undefined) },
  { nome: "catálogo de mídias", etapa: "midias", regra: (c) => (eh(c, "agent_midias", "select") ? erro("agent_midias") : undefined) },
  {
    nome: "assinatura da mídia",
    etapa: "midia_assinatura",
    saida: { midia: "video_planos" },
    regra: (c) =>
      eh(c, "agent_midias", "select")
        ? { data: [{ chave: "video_planos", tipo: "video", path: `${CID}/biblioteca/planos.mp4`, mime: "video/mp4", nome_arquivo: "planos.mp4", descricao: "Vídeo dos planos", quando_enviar: "Quando perguntarem dos planos", legenda: null }] }
        : c.tabela === "storage:whatsapp-media"
          ? erro("storage")
          : undefined,
  },
  { nome: "agenda ligada não lida", etapa: "agenda_leitura", cliente: { agenda_config: { ativa: true } }, regra: (c) => (eh(c, "clients", "select") && c.colunas === "agenda_config" ? erro("clients") : undefined) },
  {
    nome: "orientação não limpa",
    etapa: "orientacao",
    regra: (c) =>
      eh(c, "conversations", "select", "pending_instruction")
        ? { data: { pending_instruction: "Ofereça o plano anual.", handoff_at: null } }
        : eh(c, "conversations", "update", "pending_instruction")
          ? erro("conversations")
          : undefined,
  },
  { nome: "qualificação", etapa: "qualificacao", saida: PAUSAR, regra: (c) => (eh(c, "conversation_qualifications", "insert") ? erro("conversation_qualifications") : undefined) },
  { nome: "pedido não gravado", etapa: "pedido_abrir", saida: PAUSAR, regra: (c) => (eh(c, "handoffs", "insert") ? erro("handoffs") : undefined) },
  { nome: "espera não marcada", etapa: "handoff_at", saida: PAUSAR, regra: (c) => (eh(c, "conversations", "update", "handoff_at") ? erro("conversations") : undefined) },
  { nome: "funil", etapa: "funil", saida: PAUSAR, regra: (c) => (eh(c, "pipeline_stages", "select") ? erro("pipeline_stages") : undefined) },
  { nome: "consumo do mês não lido", etapa: "consumo_leitura", regra: (c) => (eh(c, "consumo_ia_mensal", "select") ? erro("consumo_ia_mensal") : undefined) },
  { nome: "consumo do turno não somado", etapa: "consumo_soma", regra: (c) => (c.tabela === "rpc:somar_consumo_ia" ? erro("somar_consumo_ia") : undefined) },
  { nome: "registro do turno", etapa: "registro", regra: (c) => (eh(c, "agent_turns", "insert") ? erro("agent_turns") : undefined) },
  { nome: "aviso de pedido recusado (depois da resposta)", etapa: "aviso_pedido", saida: PAUSAR, evolutionAceita: false },
  { nome: "pedido aberto sem aviso: sai no próximo turno do contato", etapa: null, mensagem: "Obrigada!", regra: pedidoAberto(null) },
  { nome: "pedido aberto sem aviso, recusado de novo: continua pendente", etapa: "aviso_pedido", mensagem: "Obrigada!", evolutionAceita: false, regra: pedidoAberto(null) },
  { nome: "pedido já avisado e o contato só agradece: nenhum aviso", etapa: null, mensagem: "Obrigada!", regra: pedidoAberto(600) },
  { nome: "pedido atualizado 10 min depois do aviso: sem aviso", etapa: null, saida: ATUALIZAR, regra: pedidoAberto(10) },
  { nome: "pedido atualizado 40 min depois do aviso: avisa de novo", etapa: null, saida: ATUALIZAR, regra: pedidoAberto(40) },
  { nome: "aviso de lead da campanha recusado (depois da resposta)", etapa: "aviso_lead", evolutionAceita: false, mensagem: "Oi, quem fala?", regra: campanha },
  {
    nome: "aviso de uso de IA não reivindicado (depois da resposta)",
    etapa: "aviso_consumo",
    cliente: { ia_limite_tokens: 100 },
    regra: (c) =>
      c.tabela === "rpc:somar_consumo_ia"
        ? { data: [{ tokens_entrada: 90, tokens_cache: 0, tokens_saida: 0, aviso_80_em: null, aviso_100_em: null }] }
        : c.tabela === "rpc:reivindicar_aviso_consumo"
          ? erro("reivindicar_aviso_consumo")
          : undefined,
  },
  { nome: "frase fixa em campanha: silêncio", etapa: null, mensagem: "Oi, quem fala?", saida: { messages: ["Não consegui entender direito, pode repetir?"] }, regra: campanha },
  { nome: "frase fixa fora de campanha: sai", etapa: null, saida: { messages: ["Não consegui entender direito, pode repetir?"] } },
  { nome: "frase fixa para áudio em campanha: sai", etapa: null, mensagem: "[Áudio enviado. Não foi possível transcrever.]", saida: { messages: ["Não consegui entender direito, pode repetir?"] }, regra: campanha },
  {
    nome: "robô em campanha, primeira vez: pede uma pessoa",
    etapa: null,
    mensagem: "Olá! Digite 1 para orçamento ou 2 para falar com o financeiro.",
    saida: { messages: ["Oi! Consegue me passar para alguém da equipe? É sobre o atendimento de vocês no WhatsApp."], resposta_automatica: true },
    regra: campanha,
  },
  {
    nome: "robô em campanha, já pediu: silêncio",
    etapa: null,
    mensagem: "Olá! Digite 1 para orçamento ou 2 para falar com o financeiro.",
    saida: { messages: ["Oi de novo!"], resposta_automatica: true },
    regra: (c) => campanha(c) ?? (eh(c, "agent_turns", "select") ? { data: [{ id: 99 }] } : undefined),
  },
  {
    nome: "pessoa em campanha depois do pedido: atende e avisa o dono",
    etapa: null,
    mensagem: "Oi, aqui é a Ana, dona da pousada. Pode falar.",
    regra: (c) => campanha(c) ?? (eh(c, "agent_turns", "select") ? { data: [{ id: 99 }] } : undefined),
  },
  { nome: "SAIR em campanha: silêncio sem modelo", etapa: null, mensagem: "Sair", regra: campanha },
  { nome: "SAIR fora de campanha: a IA responde", etapa: null, mensagem: "Sair" },
  {
    nome: "vídeo já enviado e pedido de novo: vai de novo",
    etapa: null,
    mensagem: "cade o video de apresentacao?",
    saida: { messages: ["Te mando de novo."], midia: "video_planos" },
    regra: (c) =>
      eh(c, "agent_midias", "select")
        ? { data: [{ chave: "video_planos", tipo: "video", path: `${CID}/biblioteca/planos.mp4`, mime: "video/mp4", nome_arquivo: "planos.mp4", descricao: "Vídeo dos planos", quando_enviar: "Quando perguntarem dos planos", legenda: null }] }
        : eh(c, "chat_messages", "select") && c.colunas === "media_url"
          ? { data: [{ media_url: `${CID}/biblioteca/planos.mp4` }] }
          : undefined,
  },
  { nome: "robô no meio da sequência: silêncio sem espera", etapa: null, mensagem: MENU_DE_ROBO, saida: { resposta_automatica: true }, regra: sequenciaSaindo(MENU_DE_ROBO) },
  { nome: "pessoa no meio da sequência: espera e atende", etapa: null, mensagem: PESSOA, regra: sequenciaSaindo(PESSOA, 2) },
];

/** A query or a send as one line, without clock values. */
const semRelogio = (v: unknown): string => JSON.stringify(v ?? null).replace(/\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})?/g, "T");
const linhaDaConsulta = (q: Consulta) => `${q.tabela}:${q.op}:${q.colunas}:${q.head ? "head:" : ""}${q.unico ? "unico:" : ""}${semRelogio(q.filtros ?? [])}:${semRelogio(q.valores)}`;

export async function conferir(): Promise<Record<string, unknown>[]> {
  const resultados: Record<string, unknown>[] = [];
  const fetchDeVerdade = globalThis.fetch;
  for (const c of CENARIOS) {
    const cliente = { ...CLIENTE, ...c.cliente };
    const saida = { ...SAIDA, ...c.saida };
    let chamadasAoModelo = 0;
    const pedidos: string[] = [];
    globalThis.fetch = (async (url: unknown, init?: { body?: unknown }) => {
      pedidos.push(`${String(url)} ${String(init?.body ?? "")}`);
      chamadasAoModelo++;
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(saida) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;
    envio.aceita = c.evolutionAceita ?? true;
    envio.enviados = 0;
    envio.chamadas.length = 0;
    definirRegra((q) => {
      const r = c.regra?.(q);
      if (r) return r;
      if (eh(q, "clients", "select", "persona")) return { data: cliente };
      if (eh(q, "agent_turns", "insert")) return { data: { id: 7 } };
      return undefined;
    });
    let r;
    // Golden trace (docs/nucleo-plano-fase-1.md, C): what the turn did before the response, then each after() callback.
    const depois: { consultas: string[]; envios: string[] }[] = [];
    let antes = { consultas: [] as string[], envios: [] as string[] };
    let lidas = 0;
    let enviadas = 0;
    const fatia = () => {
      const parte = { consultas: consultas.slice(lidas).map(linhaDaConsulta), envios: envio.chamadas.slice(enviadas).map(semRelogio) };
      lidas = consultas.length;
      enviadas = envio.chamadas.length;
      return parte;
    };
    const inicio = Date.now();
    try {
      r = await processTurn({
        clientId: CID,
        phone: FONE,
        message: c.mensagem ?? "Quanto custa o plano?",
        apiKey: "sk-falso",
        dryRun: c.dryRun,
        agenteDaBancada: c.agenteDaBancada,
      });
      antes = fatia();
      await rodarDepois(() => depois.push(fatia()));
    } catch (e) {
      resultados.push({ nome: c.nome, etapa: c.etapa, lancou: e instanceof Error ? e.message : String(e) });
      continue;
    }
    const linha = consultas.find((q) => eh(q, "agent_turns", "insert"))?.valores as Record<string, unknown> | undefined;
    const tardias = consultas.filter((q) => eh(q, "agent_turns", "update")).map((q) => (q.valores as { falhas: unknown }).falhas);
    resultados.push({
      nome: c.nome,
      etapa: c.etapa,
      falhas: r.diagnostics.falhas ?? [],
      gravadas: linha?.falhas ?? null,
      tardias: tardias.at(-1) ?? null,
      silenced: linha?.silenced ?? null,
      mensagens: r.output.messages.length,
      fraseFixaEmCampanha: r.diagnostics.fraseFixaEmCampanha ?? false,
      robo: linha?.robo ?? null,
      ...(r.output.midia ? { midia: r.output.midia } : {}),
      avisos: envio.enviados,
      marcasDeAviso: consultas.filter((q) => eh(q, "handoffs", "update", "avisado_em")).length,
      pedidoAtualizado: r.diagnostics.pedidoAtualizado ?? false,
      chamadasAoModelo,
      ...(process.env.TRACO
        ? { traco: { antes, depois, pedidos: pedidos.map((p) => p.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z?/g, "T")), retorno: { output: r.output, diagnostics: r.diagnostics, midia: r.midia ?? null } } }
        : {}),
      duracaoMs: Date.now() - inicio,
    });
  }
  globalThis.fetch = fetchDeVerdade;
  return resultados;
}
