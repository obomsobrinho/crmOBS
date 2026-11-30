import { agenteCompila, type AgenteDaCampanha } from "@/lib/agente-do-turno";

// AGENTES DE UMA EMPRESA (27/11/2026, entrega 2 de docs/plano-agentes-por-campanha.md).
// Regras puras da lista: nome, as ações do menu "⋯" e o que cada uma pode fazer. A
// rota `POST/PATCH /api/clients/[id]/agentes` grava; a tela (lista em `/agente`)
// mostra. O padrão nunca arquiva e a chave dele é `clients.agent_enabled` (a rota
// `publish` de sempre), nunca esta.

export const MAX_NOME_DO_AGENTE = 60;

/** As ações do menu de um agente extra. */
export const ACOES_DO_AGENTE = ["renomear", "ligar", "desligar", "arquivar", "permitir_agenda", "tirar_agenda"] as const;
export type AcaoDoAgente = (typeof ACOES_DO_AGENTE)[number];

/** O nome aparado, ou a frase do erro. */
export function nomeDoAgente(v: unknown): { ok: true; nome: string } | { ok: false; error: string } {
  const nome = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  if (!nome) return { ok: false, error: "Dê um nome ao agente." };
  if (nome.length > MAX_NOME_DO_AGENTE) return { ok: false, error: `O nome passa de ${MAX_NOME_DO_AGENTE} caracteres.` };
  return { ok: true, nome };
}

/** A linha de `agentes` que as ações leem. */
export type LinhaDoAgente = AgenteDaCampanha & { publicado_em: string | null };

export type MudancaDoAgente =
  | { ok: true; mudar: Partial<Pick<LinhaDoAgente, "nome" | "ativo" | "publicado_em" | "arquivado_em" | "pode_agendar">> | null }
  | { ok: false; status: number; error: string };

/**
 * O que uma ação muda numa linha (null = nada a mudar, sucesso). `agora` em ISO.
 * `empresaNoAr` = a montagem da empresa terminou (`clients.agent_published_at`):
 * nenhum agente atende antes disso.
 */
export function mudancaDoAgente(
  a: LinhaDoAgente,
  acao: AcaoDoAgente,
  o: { nome?: unknown; agora: string; empresaNoAr: boolean }
): MudancaDoAgente {
  if (a.padrao && acao !== "renomear")
    return { ok: false, status: 409, error: "O agente padrão liga e desliga pela chave do agente, e nunca é arquivado." };
  if (a.arquivado_em) return { ok: false, status: 409, error: "Esse agente está arquivado." };
  switch (acao) {
    case "renomear": {
      const n = nomeDoAgente(o.nome);
      if (!n.ok) return { ok: false, status: 400, error: n.error };
      return { ok: true, mudar: n.nome === a.nome ? null : { nome: n.nome } };
    }
    case "ligar":
      if (a.ativo) return { ok: true, mudar: null };
      if (!o.empresaNoAr) return { ok: false, status: 409, error: "Termine a montagem da empresa antes de ligar um agente." };
      if (!agenteCompila(a)) return { ok: false, status: 409, error: "Termine de configurar esse agente antes de ligar." };
      return { ok: true, mudar: { ativo: true, ...(a.publicado_em ? {} : { publicado_em: o.agora }) } };
    case "desligar":
      return { ok: true, mudar: a.ativo ? { ativo: false } : null };
    // "Pode marcar na agenda" (D3): a agenda é da empresa; o padrão segue a empresa.
    case "permitir_agenda":
      return { ok: true, mudar: a.pode_agendar ? null : { pode_agendar: true } };
    case "tirar_agenda":
      return { ok: true, mudar: a.pode_agendar ? { pode_agendar: false } : null };
    case "arquivar":
      // Arquivar desliga junto: arquivado nunca atende (`escolherAgente`).
      return { ok: true, mudar: { arquivado_em: o.agora, ativo: false } };
  }
}

/**
 * O nome do agente nos avisos (D7, 27/11/2026): só numa empresa com algum agente extra
 * não arquivado (empresa com só o padrão não vê mudança nenhuma); o extra que atendia
 * pelo id, senão o padrão.
 */
export function agenteNoAviso(
  agentes: { id: string; nome: string; padrao: boolean; arquivado_em: string | null }[],
  agenteId: string | null
): string | null {
  const vivos = agentes.filter((a) => !a.arquivado_em);
  if (!vivos.some((a) => !a.padrao)) return null;
  const quem = (agenteId && agentes.find((a) => a.id === agenteId)) || vivos.find((a) => a.padrao);
  return quem?.nome ?? null;
}

/** Um agente como a lista de `/agente` o recebe (sem prompt). */
export interface AgenteDaLista {
  id: string;
  nome: string;
  padrao: boolean;
  /** O padrão: `clients.agent_enabled` com a empresa no ar; o extra: `agentes.ativo`. */
  ativo: boolean;
  /** O padrão segue a agenda da empresa (null); o extra diz se marca. */
  podeAgendar: boolean | null;
  /** Primeira ativação (o padrão: `clients.agent_published_at`). */
  publicadoEm: string | null;
  /** As campanhas não apagadas que escolheram este agente, com a situação já em texto. */
  campanhas: string[];
  criadoEm: string;
}

/** As linhas do cartão de um agente na lista (desenho aprovado em 27/11/2026). */
export function linhasDoCartao(a: AgenteDaLista, formatarData: (iso: string) => string): { rotulo: string; valor: string }[] {
  const atende = a.padrao
    ? "Quem não veio de campanha"
    : !a.ativo
      ? "Ninguém (desativado)"
      : a.campanhas.length > 0
        ? "Leads das campanhas abaixo"
        : "Ninguém ainda (nenhuma campanha o escolheu)";
  return [
    { rotulo: "Atende", valor: atende },
    { rotulo: "Campanhas", valor: a.campanhas.length > 0 ? a.campanhas.join(", ") : "Nenhuma" },
    { rotulo: "Agenda", valor: a.podeAgendar === null ? "A da empresa" : a.podeAgendar ? "Pode marcar" : "Não marca" },
    { rotulo: "Publicado", valor: a.publicadoEm ? formatarData(a.publicadoEm) : "Nunca" },
  ];
}

/** Nome sugerido para a cópia de um agente ("Tony (cópia)"), dentro do limite. */
export function nomeDaCopia(nome: string): string {
  const sufixo = " (cópia)";
  return nome.slice(0, MAX_NOME_DO_AGENTE - sufixo.length).trimEnd() + sufixo;
}
