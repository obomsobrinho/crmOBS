// FALHAS DO TURNO (01/12/2026, agente sólido A): nenhuma falha do turno do agente
// fica só no console. Cada etapa que pode falhar tem UMA linha aqui, com o que o
// turno faz no lugar (a degradação de propósito); a falha entra no diagnóstico do
// turno (`TurnDiagnostics.falhas`) e em `agent_turns.falhas`. As que acontecem
// depois da resposta (avisos, por `after`) completam a mesma linha do turno.
// O que derruba o turno de forma visível (erro HTTP ao n8n) continua sendo lançado
// em `processTurn`: o tenant, o histórico e o modelo. Puro: sem I/O.
// (why: docs/adr/2026-12-01-no-silent-failure-in-the-agent-turn.md)

/** Cada etapa do turno que pode falhar sem derrubá-lo, e o que o turno faz no lugar. */
export const ETAPAS_DO_TURNO = {
  origem: "a origem de campanha não foi lida: atende o agente padrão, sem a trava do robô e sem a seção ORIGEM",
  primeira_mensagem: "a primeira mensagem do contato não foi lida: a campanha não decide quem atende (agente padrão)",
  conversa: "a conversa não foi lida: o turno segue sem a orientação do time e sem saber do pedido aberto",
  pedidos_resolvidos: "os pedidos já resolvidos não foram lidos: o prompt vai sem a seção de pedidos resolvidos",
  fila_de_pedidos: "os pedidos em aberto não foram lidos: um pedido repetido pode entrar na fila (erra para a duplicata)",
  persona: "a montagem do prompt falhou: o turno serve o texto salvo ou o de reserva (personaOrigem diz qual)",
  agente_extra: "o prompt do agente da campanha não montou: atende o agente padrão",
  conhecimento: "a base de conhecimento não foi consultada: o modelo responde sem os trechos",
  midias: "o catálogo de mídias não foi lido: o turno vai sem mídias",
  midia_assinatura: "a mídia escolhida não foi assinada: as mensagens saem sem a mídia",
  agenda_leitura: "a agenda ligada não foi lida: o turno segue como empresa sem agenda (pede ajuda ao time para marcar)",
  agenda: "a agenda falhou ao consultar ou gravar: a resposta diz que o time vai confirmar o horário",
  guardrail: "o guardrail falhou ao checar a resposta: a resposta é retida e vira pedido de ajuda",
  orientacao: "a orientação usada não foi limpa: ela pode valer de novo no próximo turno",
  qualificacao: "a qualificação do turno não foi gravada: o resumo da IA não aparece",
  pedido_atualizar: "o pedido em aberto não recebeu a informação nova: o resumo antigo fica",
  pedido_abrir: "o pedido de ajuda não foi gravado: o aviso ao time sai sem o link do pedido",
  handoff_at: "a espera da conversa não foi marcada: a conversa pode não aparecer em Precisa de você",
  funil: "o card não andou no funil",
  robo: "não deu para saber se já pediu uma pessoa a este robô: pede de novo (uma vez a mais)",
  teto: "as respostas da última hora não foram contadas: o turno atende sem checar o teto por hora",
  consumo_leitura: "o consumo de IA do mês não foi lido: o turno atende sem checar o teto",
  consumo_soma: "o turno não somou no consumo de IA do mês",
  aviso_pedido: "o aviso de pedido de ajuda não saiu no WhatsApp do time",
  aviso_lead: "o aviso de lead da campanha não saiu no WhatsApp do time",
  aviso_agenda: "o aviso da agenda não saiu no WhatsApp do time",
  aviso_consumo: "o aviso de uso de IA não saiu",
  registro: "a linha do turno não foi gravada em agent_turns (só o diagnóstico devolvido diz)",
} as const;

export type EtapaDoTurno = keyof typeof ETAPAS_DO_TURNO;

export interface FalhaDoTurno {
  etapa: EtapaDoTurno;
  /** A mensagem do erro, sem dado do contato. */
  erro: string;
}

/** Quem anota uma falha: a etapa e o erro (qualquer coisa que foi lançada ou devolvida). */
export type AnotarFalha = (etapa: EtapaDoTurno, erro: unknown) => void;

/** Uma falha DEPOIS da resposta (`after`): anota e grava na linha do turno já registrada. */
export type AnotarFalhaTardia = (etapa: EtapaDoTurno, erro: unknown) => Promise<void>;

/** Tamanho máximo da mensagem de um erro guardada (a coluna é jsonb, sem texto do cliente). */
export const TAMANHO_DO_ERRO = 300;

/** No máximo isto de falhas por turno: um laço de erro não incha a linha. */
export const MAXIMO_DE_FALHAS = 20;

/** A mensagem de um erro qualquer (o do PostgREST não é `Error`). */
export function mensagemDoErro(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e !== null && "message" in e && typeof e.message === "string") return e.message;
  if (typeof e === "string") return e;
  return String(e);
}

/**
 * Tira do texto de um erro o que identifica um contato (06/12/2026): JID (`...@s.whatsapp.net`,
 * `@g.us`, `@lid`), telefone com ou sem formatação e qualquer sequência de 10 dígitos ou mais.
 * A Evolution repete o número no corpo do erro ("exists: false, jid: ..."), e `falhas` não guarda
 * dado do contato.
 */
export function semDadosDoContato(texto: string): string {
  return texto
    .replace(/[\w.+-]*@(?:s\.whatsapp\.net|c\.us|g\.us|lid)\b/gi, "[jid]")
    .replace(/\+?\d{2}[\s-]?\(?\d{2}\)?[\s-]?9?\d{4}[\s-]\d{4}/g, "[telefone]")
    .replace(/\(\d{2}\)\s?9?\d{4}[\s-]?\d{4}/g, "[telefone]")
    .replace(/\+?\d{10,}/g, "[telefone]");
}

/** Uma falha pronta para o diagnóstico: mensagem cortada, nunca vazia, sem telefone nem JID. */
export function falhaDoTurno(etapa: EtapaDoTurno, erro: unknown): FalhaDoTurno {
  const texto = semDadosDoContato(mensagemDoErro(erro)).trim() || "erro sem mensagem";
  return { etapa, erro: texto.slice(0, TAMANHO_DO_ERRO) };
}

/** O coletor de UM turno: anota em ordem, até `MAXIMO_DE_FALHAS`. */
export function coletorDeFalhas(): { anotar: AnotarFalha; lista: () => FalhaDoTurno[] } {
  const falhas: FalhaDoTurno[] = [];
  return {
    anotar: (etapa, erro) => {
      if (falhas.length < MAXIMO_DE_FALHAS) falhas.push(falhaDoTurno(etapa, erro));
    },
    lista: () => falhas.slice(),
  };
}

/** Uma linha do resumo diário (`falhas_do_dia`): a empresa, a etapa e quantas vezes. */
export interface FalhaDoDia {
  empresa: string;
  etapa: string;
  n: number;
}

/**
 * O RESUMO DIÁRIO das falhas no WhatsApp do dono (dono, 01/12/2026: "resumo diário", nada
 * na hora). Só sai em dia com falha (null = nada a mandar). Uma linha por empresa e etapa,
 * com o que o turno fez no lugar.
 */
export function textoDoResumoDeFalhas(linhas: FalhaDoDia[], dia: string): string | null {
  if (linhas.length === 0) return null;
  const total = linhas.reduce((s, l) => s + l.n, 0);
  return [
    `${total} ${total === 1 ? "falha" : "falhas"} no atendimento do agente em ${dia}.`,
    "",
    ...linhas.map((l) => {
      const oQue = l.etapa in ETAPAS_DO_TURNO ? ETAPAS_DO_TURNO[l.etapa as EtapaDoTurno] : l.etapa;
      return `- ${l.empresa}: ${l.n}x, ${oQue}`;
    }),
  ].join("\n");
}
