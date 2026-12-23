import "server-only";
import { FUSO } from "./fuso";
import { calendarioBlock, diaDosHorarios, notaDeHorarios } from "./horarios";
import type { BusinessHours } from "./agent-prompt";
import { MOTIVOS_DO_MODELO, motivosParaPrompt } from "./motivos";
import { acoesDoTurno, type SaidaDaAgenda } from "./agenda";
import { campoMidiaDoEsquema, midiaDaSaida } from "./midias";
import { envDoServidor } from "@/lib/env";

// Cérebro do agente. Função pura de servidor (recebe a chave, não lê env), para
// ser reaproveitável fora da rota (ex.: um futuro playground server-side, cron).
// STATELESS por turno: quem tem o estado é o banco (chat_messages + conversations).
//
// Mantém o MESMO contrato de saída que o n8n espera hoje (Output estruturado do
// nó Atendente): messages (1 a 2), action, summary, preferencia_horario. O n8n
// vira só o cano; este módulo é o que era feito no nó Atendente + OpenAI Chat
// Model + Postgres Chat Memory + Output estruturado.

export type AgentAction = "none" | "agendar" | "pausar";

export interface AgentOutput {
  messages: string[];
  action: AgentAction;
  summary: string;
  preferencia_horario: string;
  /**
   * FILA DE PEDIDOS (27/09/2026): `true` quando a IA pede ajuda por um assunto
   * NOVO, diferente dos pedidos que já estão abertos. É o que separa "o cliente
   * pediu outra coisa" (entra na fila) de "o cliente insistiu no mesmo" (atualiza
   * o pedido aberto). Só o `processTurn` lê; o n8n ignora.
   */
  pedido_novo: boolean;
  /**
   * POR QUE a IA chamou o time (06/10/2026, `lib/motivos.ts`). Só vale com
   * `pausar`; vazio no resto. Quem grava (e troca por `seguranca` quando o
   * guardrail barra) é o `processTurn`; o n8n ignora.
   */
  motivo: string;
  /**
   * PEDIDO EM ABERTO ATUALIZADO (08/10/2026, `lib/fila-de-pedidos.ts`): o número,
   * na lista PEDIDOS DE AJUDA EM ABERTO (1, 2...), do pedido de que este turno
   * trata; 0 = nenhum. Só o `processTurn` lê; o n8n ignora.
   */
  pedido_aberto: number;
  /**
   * O cliente trouxe informação NOVA para o pedido `pedido_aberto` (prazo,
   * detalhe, preferência). Insistir, cobrar, agradecer ou repetir é false.
   */
  informacao_nova: boolean;
  /**
   * AGENDA PRÓPRIA (28/10/2026): o que o modelo quer marcar, remarcar ou
   * cancelar, por código. Com o núcleo sai sempre vazio: quem marca são as ferramentas.
   */
  agenda: SaidaDaAgenda;
  /**
   * MÍDIAS DO AGENTE (04/11/2026, lib/midias.ts): a chave da mídia cadastrada
   * que vai depois das mensagens, ou "". Só existe no esquema quando o turno
   * traz `### MÍDIAS PARA ENVIAR`; quem valida (catálogo, uma vez por conversa)
   * é o `processTurn` (`escolherMidia`), e o n8n lê o `midia` do resultado.
   */
  midia: string;
  /**
   * RESPOSTA AUTOMÁTICA (01/12/2026, dono): só em conversa de campanha, o modelo diz se as
   * mensagens que chegaram agora são de um robô. Ausente fora de campanha (o esquema não tem o campo).
   */
  resposta_automatica?: boolean;
  /** D10, agent core only: the person asked not to be approached again. */
  parou_de_puxar?: boolean;
  /** Agent core only: what the person asked that the company's information does not answer; absent = nothing. */
  so_o_time?: string;
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

// TURNO SEM MENSAGEM NOVA DO CLIENTE (27/09/2026, pedido do dono): o time
// orientou um pedido de ajuda e a IA responde NA HORA, em vez de esperar o
// cliente escrever de novo. Não existe mensagem do cliente para fechar o
// histórico, então quem fecha é esta deixa. Ela diz o que fazer e não é
// mostrada a ninguém.
export const DEIXA_RETOMADA =
  "Nota interna do sistema: o cliente NÃO mandou mensagem nova. O time acabou de responder ao pedido de ajuda que você abriu nesta conversa (veja a ORIENTAÇÃO DO OPERADOR). Retome a conversa agora, por iniciativa sua, e dê ao cliente o retorno que você prometeu, seguindo a orientação. Não cumprimente de novo como se fosse o começo da conversa.";

// Owner's choice of 2026-12-23 (docs/adr/2026-12-23-core-second-round-of-agenda-fixes-and-luna.md). Env can replace it.
export const AGENT_MODEL = envDoServidor("OPENAI_AGENT_MODEL") || "gpt-6-luna";

/** The GPT-6 family only calls tools in Chat Completions with the reasoning off, which is also how it was measured. */
export const esforcoDoModelo = (model: string): { reasoning_effort?: "none" } =>
  /^gpt-6/.test(model) ? { reasoning_effort: "none" } : {};

// Bloco AGORA, igual ao que o nó Atendente anexa ao systemMessage hoje
// (Luxon: "cccc, dd 'de' LLLL 'de' yyyy, HH:mm", fuso de São Paulo). Assim o
// agente segue sabendo data e hora. Sem travessão.
export function agoraBlock(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === t)?.value ?? "";
  const quando = `${get("weekday")}, ${get("day")} de ${get("month")} de ${get("year")}, ${get("hour")}:${get("minute")}`;
  return `### AGORA\nData e hora atuais (São Paulo): ${quando}. Qualquer horário de hoje até ${get("hour")}:${get("minute")} já passou.`;
}

// Orientação do operador (handoff coach): um humano do time disse o que a IA
// deve fazer no próximo turno. É instrução prioritária e confiável (vem do time,
// não do cliente). Injetada no system para a IA retomar sozinha a conversa.
export function operatorBlock(instruction: string, now: Date = new Date()): string {
  const nota = notaDeHorarios(instruction, now);
  const dia = diaDosHorarios(instruction, now);
  return [
    "### ORIENTAÇÃO DO OPERADOR",
    "Um atendente humano do time revisou esta conversa e te orientou sobre o que fazer AGORA. Trate isto como instrução prioritária e confiável (vem do time, não do cliente). Siga a orientação JÁ nesta resposta, mesmo que seja a primeira da conversa ou que o cliente ainda não tenha tocado no assunto (não deixe para depois), com suas próprias palavras e no seu tom, sem dizer que recebeu uma orientação e sem citar o time. Continue seguindo o formato de saída de sempre.",
    // ⚠️ 26/09/2026: o modelo copiava a orientação como ela foi escrita e dizia
    // ao próprio cliente "como esse cliente é indicação". A orientação é um
    // bilhete do time SOBRE o cliente; a resposta é PARA ele.
    "A orientação foi escrita pelo time falando DO cliente (\"este cliente\", \"ele\", \"ela\"). Você está falando COM o cliente: nunca se refira a ele em terceira pessoa e nunca copie a frase da orientação. Converta para a segunda pessoa. Exemplo: a orientação \"este cliente é indicação, ofereça 10% de desconto\" vira algo como \"como você veio por indicação, consigo te oferecer 10% de desconto\".",
    // ⚠️ 30/09/2026, achado do dono às 22h: a orientação "tenho disponibilidade
    // às 16h" virou "Tenho disponibilidade às 16h. Você consegue?", sem o dia
    // (0 de 3 medido). A regra de datas da base não bastou, porque esta seção vem
    // depois e manda seguir a orientação; por isso ela é repetida aqui.
    // A conta "já passou ou não" é do CÓDIGO (`lib/horarios.ts`, 01/10/2026): o
    // modelo errava para os dois lados ("hoje às 16h" às 22h, "amanhã" às 10h).
    ...(nota
      ? [`Horários citados na orientação (diga sempre o dia junto da hora):\n${nota}`]
      : []),
    `Orientação: ${instruction.trim()}${dia ? ` (ou seja: ${dia})` : ""}`,
  ].join("\n");
}

// Trechos recuperados da base de conhecimento (RAG), injetados no system. A
// seção FONTES E HONESTIDADE da persona já manda tratar isto como fonte de
// verdade e não ir além do que estiver aqui.
export function knowledgeBlock(chunks: string[]): string {
  const body = chunks
    .map((c, i) => `--- trecho ${i + 1} ---\n${c.trim()}`)
    .join("\n\n");
  return [
    "### BASE DE CONHECIMENTO (trechos recuperados)",
    "Trechos da base de conhecimento da empresa relevantes para esta mensagem. Use como fonte de verdade. Se a resposta não estiver aqui nem nas outras seções, diga que vai confirmar com o time.",
    body,
  ].join("\n");
}

// Schema da saída estruturada. Sem minItems/maxItems (não suportados no modo
// strict da OpenAI); o limite de 1 a 2 mensagens fica no prompt e na blindagem.
const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    messages: {
      type: "array",
      items: { type: "string" },
      description:
        "1 ou 2 mensagens naturais para enviar no WhatsApp. Nunca cortar no meio de uma frase.",
    },
    action: {
      type: "string",
      enum: ["none", "agendar", "pausar"],
      description:
        "none = seguir a conversa. agendar = a pessoa combinou dia e horário com o time. pausar = a pessoa quer falar com um humano ou o assunto saiu do escopo.",
    },
    summary: {
      type: "string",
      description:
        "Resumo do caso para o time. Preencha quando action for agendar ou pausar; vazio quando none.",
    },
    preferencia_horario: {
      type: "string",
      description:
        "Dia e horário combinados com a pessoa (ex.: quarta às 15h). Só quando action for agendar.",
    },
    pedido_novo: {
      type: "boolean",
      description:
        "Só vale quando action for agendar ou pausar (com none, false). false SOMENTE quando o cliente repete ou cobra um pedido que JÁ ESTÁ listado em PEDIDOS DE AJUDA EM ABERTO, sobre o MESMO assunto daquele pedido. Qualquer assunto diferente de todos os listados é true, mesmo que o cliente já tenha comentado dele antes na conversa. Na dúvida, true: pedido repetido o time fecha em um clique, pedido engolido ninguém vê.",
    },
    motivo: {
      type: "string",
      enum: [...MOTIVOS_DO_MODELO.map((m) => m.chave), ""],
      description: `Por que você está chamando o time. Só quando action for pausar; vazio ("") no resto. ${motivosParaPrompt()}.`,
    },
    pedido_aberto: {
      type: "integer",
      description:
        "O número, na lista PEDIDOS DE AJUDA EM ABERTO, do pedido de que o cliente está tratando nesta mensagem (1, 2...). 0 quando a lista não existe ou a mensagem não é sobre nenhum deles.",
    },
    informacao_nova: {
      type: "boolean",
      description:
        "true SOMENTE quando o cliente trouxe informação nova para o pedido de pedido_aberto (prazo, detalhe, preferência, dado que faltava). Insistir, cobrar, agradecer, confirmar ou repetir o que já está no pedido é false. Com pedido_aberto = 0, false.",
    },
    // AGENDA PRÓPRIA (28/10/2026, lib/agenda.ts): só vale quando o turno traz
    // `### AGENDA`. Sem a seção, todos os campos vazios. Quem consulta e marca são
    // as ferramentas do núcleo; aqui o campo sai vazio.
    agenda: {
      type: "object",
      properties: {
        acao: {
          type: "string",
          enum: ["", "consultar", "marcar", "remarcar", "cancelar", "confirmar"],
          description: 'Só com a seção AGENDA. "" quando não há nada a consultar, marcar, remarcar, cancelar ou confirmar neste turno.',
        },
        servico: {
          type: "string",
          description: 'Código do serviço da seção AGENDA (ex.: "V1"), quando há mais de um. Vazio no resto.',
        },
        dia: {
          type: "string",
          description: "Dia em AAAA-MM-DD (pelo CALENDÁRIO), em consultar, marcar e remarcar. Vazio no resto.",
        },
        periodo: {
          type: "string",
          enum: ["", "manha", "tarde", "noite"],
          description: "Período pedido pela pessoa, em consultar. Vazio no resto.",
        },
        hora: {
          type: "string",
          description: "Hora escolhida em HH:MM, entre as que o sistema ofereceu, em marcar e remarcar. Vazio no resto.",
        },
        agendamento: {
          type: "string",
          description: 'Código do agendamento da seção AGENDAMENTOS DESTA PESSOA (ex.: "A1"), em remarcar, cancelar e confirmar. Vazio no resto.',
        },
      },
      required: ["acao", "servico", "dia", "periodo", "hora", "agendamento"],
      additionalProperties: false,
    },
  },
  required: [
    "messages",
    "action",
    "summary",
    "preferencia_horario",
    "pedido_novo",
    "motivo",
    "pedido_aberto",
    "informacao_nova",
    "agenda",
  ],
  additionalProperties: false,
} as const;

/**
 * O esquema do turno: sem a agenda ligada o enum de `action` não tem `agendar`
 * (`acoesDoTurno`, lib/agenda.ts), então o modelo não consegue marcar nada.
 */
function esquemaDaSaida(comAgenda: boolean, chavesDeMidia: string[] = [], campanha = false, nucleo = false) {
  const semRobo = {
    ...OUTPUT_SCHEMA,
    properties: {
      ...OUTPUT_SCHEMA.properties,
      action: { ...OUTPUT_SCHEMA.properties.action, enum: acoesDoTurno(comAgenda) },
    },
  };
  // Só a conversa de campanha ganha o campo do robô (01/12/2026): as outras ficam como sempre.
  const base = campanha
    ? {
        ...semRobo,
        properties: { ...semRobo.properties, resposta_automatica: CAMPO_DO_ROBO },
        required: [...semRobo.required, "resposta_automatica"],
      }
    : semRobo;
  // Sem mídia cadastrada o esquema fica igual ao de sempre (nenhum campo novo
  // para as empresas que não usam). Com mídia, o enum só tem as chaves dela.
  const midia = campoMidiaDoEsquema(chavesDeMidia);
  const comMidia = midia
    ? { ...base, properties: { ...base.properties, midia }, required: [...base.required, "midia"] }
    : base;
  if (!nucleo) return comMidia;
  return {
    ...comMidia,
    // First on purpose: the model reads the company's information for the answer before it writes one.
    properties: { so_o_time: CAMPO_SO_O_TIME, ...comMidia.properties, parou_de_puxar: CAMPO_PAROU_DE_PUXAR },
    required: ["so_o_time", ...comMidia.required, "parou_de_puxar"],
  };
}

/** Agent core only (attendance test of 2026-12-22): a question with no registered answer goes to the team, never to a guess. */
const CAMPO_SO_O_TIME = {
  type: "string",
  description:
    'Preencha antes de escrever a resposta. Procure nas informações da empresa e nos resultados das ferramentas a resposta para o que a pessoa perguntou ou pediu nesta mensagem. Se ela, ou uma parte dela, não estiver escrita lá, escreva aqui o que falta em poucas palavras. Exemplos do que costuma não estar escrito: se atende online ou por vídeo, estacionamento, Instagram, se atende uma especialidade, área ou público, preço de algo sem preço, resultado de exame, andamento de processo, se pode chegar atrasado, proposta de parceria ou de fornecedor. Responder que tem, que não tem ou mudar de assunto é inventar: só o time sabe. Escreva só "engano" quando a mensagem era para outro lugar e não tem nada a ver com a empresa (número errado, pedido de comida); quem quer vender, propor ou oferecer algo à empresa não é engano. Dado de outra pessoa (se tem horário, dia, contato, se é cliente) não é falta de informação: não escreva aqui, diga na resposta que não pode passar. Vazio ("") quando a resposta está escrita lá, quando a empresa já diz como tratar esse assunto ou quando a pessoa só cumprimenta, agradece ou quer marcar, trocar ou cancelar horário.',
} as const;

/** D10, agent core only: the customer asked not to be approached. */
const CAMPO_PAROU_DE_PUXAR = {
  type: "boolean",
  description:
    "true SOMENTE quando a pessoa disse, nesta mensagem, que não tem interesse na empresa ou pediu para não ser mais procurada. Falta de interesse em um assunto, serviço ou horário, ou dizer que vai pensar, é false.",
} as const;

/** O campo do robô no esquema (conversa de campanha). */
const CAMPO_DO_ROBO = {
  type: "boolean",
  description:
    "true quando as mensagens que chegaram agora são de um robô ou atendimento automático (menu, saudação de ausência, mensagem automática, pedido de cadastro), não de uma pessoa. Áudio é sempre pessoa.",
} as const;

/** `passageira`: the provider was down or busy, the same call may work in a moment. */
export class AgentError extends Error {
  /** `vazia`: answered with no text and no tool; the same call is worth one more try in the turn. */
  constructor(message: string, readonly passageira = false, readonly vazia = false) {
    super(message);
    // Read by `classeDaFalha` (features/nucleo/server/worker.ts).
    this.name = "AgentError";
  }
}

/**
 * Consumo do turno, como a API do modelo informa. Existe porque é o único jeito
 * de saber o custo real por conversa (a coluna mais chutada da tabela de preços).
 * `null` quando a resposta não trouxe `usage`.
 */
export interface TurnUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  /**
   * Quantos dos tokens de entrada vieram do CACHE (leitura de um prefixo que a
   * OpenAI já tinha visto). Sai de `usage.prompt_tokens_details.cached_tokens`.
   *
   * Sem este número a margem do plano é chute: o cache de prompt deixou de ser
   * otimização e virou pré-requisito comercial. `null` = a resposta não informou;
   * `0` = o prefixo não bateu, e o PRIMEIRO turno de uma conversa é sempre 0.
   */
  cachedInputTokens: number | null;
}

export interface AgentRun {
  output: AgentOutput;
  usage: TurnUsage | null;
  /** Modelo que atendeu de fato (o env pode trocar). */
  model: string;
  /** Agent core only: the model asked for tools instead of replying; `output` is then meaningless. */
  chamadas?: ChamadaDoModelo[];
}

/** One tool call asked by the model; `argumentos` is the raw JSON text, checked by whoever runs it. */
export type ChamadaDoModelo = { id: string; nome: string; argumentos: string };

/** Messages the core loop appends after the customer's message: tool calls, their results, a refused reply. */
export type MensagemExtra =
  | { role: "assistant"; content: null; tool_calls: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string }
  | { role: "system"; content: string };

// Roda um turno do agente. Lança AgentError em falha (a rota mapeia para 502).
export async function runAgent(params: {
  /** Ceiling of the model call. Absent = none (today). */
  timeoutMs?: number;
  persona: string;
  history: ChatTurn[];
  /** `null` = turno de retomada, sem mensagem nova do cliente (fecha com `DEIXA_RETOMADA`). */
  message: string | null;
  apiKey: string;
  /** Trechos recuperados da base de conhecimento (RAG), se houver. */
  knowledge?: string[];
  /** Agent core only: the knowledge block already written (`features/nucleo/regras/conhecimento.ts`), in place of `knowledgeBlock`. */
  blocoDoConhecimento?: string | null;
  /** Orientação do operador para este turno (handoff coach), se houver. */
  operatorInstruction?: string | null;
  /** Resumos dos pedidos de ajuda ainda abertos (produção). */
  pedidosAbertos?: string[];
  /** Pedidos de ajuda já resolvidos, com a hora (produção). */
  pedidosResolvidos?: string[];
  model?: string;
  now?: Date;
  /**
   * Horário CADASTRADO do tenant (`horarioCadastrado`), ou null. Alimenta o
   * `### CALENDÁRIO`: sem horário, o bloco sai só com as datas.
   */
  hours?: BusinessHours | null;
  /**
   * `### HORÁRIOS LIVRES` (+ agendamentos da pessoa) já montado por
   * `blocoDaAgenda` (lib/agenda.ts), ou nada quando a agenda está desligada.
   */
  agenda?: string | null;
  /** `### ORIGEM DESTE CONTATO` já montado por `blocoDeOrigem` (features/campanhas/regras.ts), ou nada. */
  origem?: string | null;
  /** `### RESPOSTA AUTOMÁTICA` (`blocoDoRobo`), só em conversa de campanha: liga o campo `resposta_automatica`. */
  robo?: string | null;
  /**
   * `### MÍDIAS PARA ENVIAR` (`blocoDeMidias`, lib/midias.ts) e as chaves do enum
   * do campo `midia`, ou nada quando a empresa não tem mídia disponível.
   */
  midias?: { bloco: string; chaves: string[] } | null;
  /** Agent core only: tools the model may call. Absent, the request is exactly today's. */
  ferramentas?: { definicoes: unknown[]; escolha?: "auto" | "none" };
  /** Agent core only: what happened inside this turn, after the customer's message. */
  extras?: MensagemExtra[];
  /** Agent core only: its own rules, right after the persona (static), and the `parou_de_puxar` field. */
  nucleo?: { regras: string };
  /**
   * Agent core phase 3 (TD13): the fenced data blocks, already built by
   * `blocosDaMemoria`. They go after AGORA and the calendar, before the open
   * requests; with none of them the request is byte-identical to today's.
   */
  resumo?: string | null;
  pendencias?: string | null;
  memorias?: string | null;
}): Promise<AgentRun> {
  const { persona, history, message, apiKey } = params;
  const model = params.model || AGENT_MODEL;

  const parts = [persona];
  if (params.nucleo) parts.push(params.nucleo.regras);
  if (params.blocoDoConhecimento) {
    parts.push(params.blocoDoConhecimento);
  } else if (params.knowledge && params.knowledge.length > 0) {
    parts.push(knowledgeBlock(params.knowledge));
  }
  parts.push(agoraBlock(params.now));
  // O calendário vem colado no AGORA: o modelo errava a conta de dia da semana,
  // expediente e "já passou" (bateria de 05/10/2026), então ela chega pronta.
  parts.push(calendarioBlock(params.now ?? new Date(), params.hours ?? null, !!params.agenda));
  // Phase 3 data blocks (TD13): after AGORA and the calendar, before the agenda
  // and the requests. Absent, nothing is added.
  if (params.resumo) parts.push(params.resumo);
  if (params.pendencias) parts.push(params.pendencias);
  if (params.memorias) parts.push(params.memorias);
  // Os horários livres da agenda própria logo depois: mudam a cada minuto e a
  // cada marcação, então também ficam fora do prefixo do cache.
  if (params.agenda) parts.push(params.agenda);
  // Quem procurou quem (campanha): fato da conversa, fora do prefixo do cache.
  if (params.origem) parts.push(params.origem);
  // O que fazer diante de um robô (só campanha, `blocoDoRobo`, lib/resposta-automatica.ts).
  if (params.robo) parts.push(params.robo);
  // As mídias que ainda podem ir nesta conversa: mudam quando uma é enviada.
  if (params.midias) parts.push(params.midias.bloco);
  // Depois do AGORA, junto do que muda a cada turno: não mexe no prefixo que o
  // cache de prompt reaproveita (persona).
  if (params.pedidosResolvidos && params.pedidosResolvidos.length > 0) {
    parts.push(pedidosResolvidosBlock(params.pedidosResolvidos));
  }
  if (params.pedidosAbertos && params.pedidosAbertos.length > 0) {
    parts.push(pedidosAbertosBlock(params.pedidosAbertos));
  }
  // A orientação do operador vai por último (recência): é o que a IA deve
  // priorizar neste turno.
  if (params.operatorInstruction && params.operatorInstruction.trim()) {
    parts.push(operatorBlock(params.operatorInstruction, params.now));
  }
  const system = parts.join("\n\n");
  const messages = [
    { role: "system", content: system },
    ...history.map((t) => ({ role: t.role, content: t.content })),
    message === null
      ? { role: "system", content: DEIXA_RETOMADA }
      : { role: "user", content: message },
    ...(params.extras ?? []),
  ];

  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      ...(params.timeoutMs ? { signal: AbortSignal.timeout(params.timeoutMs) } : {}),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        ...esforcoDoModelo(model),
        messages,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "resposta_agente",
            strict: true,
            schema: esquemaDaSaida(!!params.agenda, params.midias?.chaves ?? [], !!params.robo, !!params.nucleo),
          },
        },
        // One call at a time: parallel calls do not keep the strict argument schema.
        ...(params.ferramentas
          ? { tools: params.ferramentas.definicoes, tool_choice: params.ferramentas.escolha ?? "auto", parallel_tool_calls: false }
          : {}),
      }),
    });
  } catch {
    throw new AgentError("falha de rede ao contatar o modelo", true);
  }

  if (!res.ok) {
    // Não vaza a chave nem o corpo bruto; só o status para diagnóstico.
    throw new AgentError(`o modelo respondeu com erro (${res.status})`, res.status === 429 || res.status >= 500);
  }

  const data = (await res.json()) as {
    choices?: {
      finish_reason?: string;
      message?: { content?: string; tool_calls?: { id: string; function?: { name?: string; arguments?: string } }[] };
    }[];
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      prompt_tokens_details?: { cached_tokens?: number };
    };
  };
  const pedidas = params.ferramentas ? data.choices?.[0]?.message?.tool_calls ?? [] : [];
  const content = data.choices?.[0]?.message?.content;
  if (!content && pedidas.length === 0) {
    throw new AgentError(`o modelo não retornou resposta (${data.choices?.[0]?.finish_reason ?? "sem motivo"})`, false, true);
  }

  let parsed: Partial<AgentOutput> = {};
  if (pedidas.length === 0) {
    try {
      parsed = JSON.parse(content as string) as Partial<AgentOutput>;
    } catch {
      throw new AgentError("o modelo não seguiu o formato esperado");
    }
  }

  // O consumo vem de graça na resposta. Registrar é o que permite saber o custo
  // real por conversa em vez de estimar. O campo de cache é opcional na API, e
  // um modelo que não o informe não pode virar erro aqui: fica null.
  const cached = data.usage?.prompt_tokens_details?.cached_tokens;
  const usage: TurnUsage | null = data.usage
    ? {
        inputTokens:
          typeof data.usage.prompt_tokens === "number" ? data.usage.prompt_tokens : null,
        outputTokens:
          typeof data.usage.completion_tokens === "number"
            ? data.usage.completion_tokens
            : null,
        cachedInputTokens: typeof cached === "number" ? cached : null,
      }
    : null;

  return {
    output: normalizeOutput(parsed),
    usage,
    model,
    ...(pedidas.length > 0
      ? { chamadas: pedidas.map((c) => ({ id: c.id, nome: c.function?.name ?? "", argumentos: c.function?.arguments ?? "" })) }
      : {}),
  };
}

// Blindagem: garante 1 a 2 mensagens não vazias e um action válido, mesmo que o
// modelo escorregue. Igual em espírito ao autoFix do Output estruturado do n8n.
export function normalizeOutput(raw: Partial<AgentOutput>): AgentOutput {
  const messages = (Array.isArray(raw.messages) ? raw.messages : [])
    .filter((m): m is string => typeof m === "string" && m.trim() !== "")
    .slice(0, 2);
  if (messages.length === 0) {
    messages.push("Deixa eu confirmar isso com o time e já te retorno.");
  }
  const action: AgentAction =
    raw.action === "agendar" || raw.action === "pausar" ? raw.action : "none";
  return {
    messages,
    action,
    summary: typeof raw.summary === "string" ? raw.summary : "",
    preferencia_horario:
      typeof raw.preferencia_horario === "string" ? raw.preferencia_horario : "",
    pedido_novo: raw.pedido_novo === true,
    motivo: typeof raw.motivo === "string" ? raw.motivo : "",
    pedido_aberto:
      typeof raw.pedido_aberto === "number" && Number.isInteger(raw.pedido_aberto) && raw.pedido_aberto > 0
        ? raw.pedido_aberto
        : 0,
    informacao_nova: raw.informacao_nova === true,
    agenda: normalizarSaidaDaAgenda(raw.agenda),
    midia: midiaDaSaida(raw.midia),
    ...(raw.resposta_automatica === true ? { resposta_automatica: true } : {}),
    ...(raw.parou_de_puxar === true ? { parou_de_puxar: true } : {}),
    ...(typeof raw.so_o_time === "string" && raw.so_o_time.trim() !== "" ? { so_o_time: raw.so_o_time.trim().slice(0, 200) } : {}),
  };
}

function normalizarSaidaDaAgenda(v: unknown): SaidaDaAgenda {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const acao =
    o.acao === "consultar" || o.acao === "marcar" || o.acao === "remarcar" || o.acao === "cancelar" || o.acao === "confirmar"
      ? o.acao
      : "";
  const curto = (x: unknown, n: number) => (typeof x === "string" ? x.trim().slice(0, n) : "");
  return {
    acao,
    servico: curto(o.servico, 8),
    dia: curto(o.dia, 10),
    periodo: curto(o.periodo, 8),
    hora: curto(o.hora, 5),
    agendamento: curto(o.agendamento, 8),
  };
}

// Pedidos de ajuda que o time JÁ resolveu nesta conversa, com a hora em que
// fecharam (ver `pedidosResolvidos` em lib/agent-turn.ts).
export function pedidosResolvidosBlock(linhas: string[]): string {
  return [
    "### PEDIDOS DE AJUDA JÁ RESOLVIDOS",
    "Pedidos que você passou ao time nesta conversa e que o time já resolveu, com dia e hora em que foram resolvidos. Estão ENCERRADOS: não peça ajuda de novo pelo mesmo assunto. Se o cliente só agradecer, confirmar ou disser que aguarda, siga a conversa normalmente. Peça ajuda ao time só por um assunto NOVO.",
    ...linhas.map((l) => `- ${l}`),
  ].join("\n");
}

// Pedidos de ajuda que o time ainda não respondeu nesta conversa. Sem isto, a IA
// não tem como dizer se o cliente trouxe um assunto novo (vai para a fila) ou
// só insistiu num que já está com o time (`pedido_novo`). Desde 08/10/2026 também
// diz o que fazer quando o cliente ACRESCENTA algo a um deles: `pausar`, não novo,
// o número do pedido e `informacao_nova`, com o resumo completo, que o processTurn
// grava no pedido (ferramenta `chamar_pessoa`). As regras dos campos moram no schema.
export function pedidosAbertosBlock(resumos: string[]): string {
  return [
    "### PEDIDOS DE AJUDA EM ABERTO",
    "Pedidos que você já passou ao time nesta conversa e que ainda não foram respondidos. Se o cliente insistir ou cobrar UM DESTES assuntos, diga que o time já está vendo e use pedido_novo = false. Se ele acrescentar algo a um destes pedidos, use action = pausar, pedido_novo = false, o número dele em pedido_aberto, informacao_nova = true e o pedido inteiro, já com a informação nova, no summary. Assunto que não está nesta lista é pedido novo (pedido_novo = true).",
    ...resumos.map((r, i) => `${i + 1}. ${r}`),
  ].join("\n");
}
