// PÁGINA DE PEDIDOS ABERTOS (29/09/2026, docs/plano-pedidos.md).
//
// Módulo PURO: o servidor monta a primeira lista, o browser remonta a cada
// evento de realtime, e o /design desenha com dado falso, os três pela mesma
// função. Nada aqui fecha pedido: quem fecha são as rotas de sempre
// (orientar, resolve e send), todas por `fecharPedido` (lib/handoffs.ts).

import { nomeDoContato } from "@/lib/inbox";
import type { LinhaRpc } from "@/lib/supabase/schema";
import { semNumeroDeAvisos } from "@/lib/avisos";
import { SOLUCAO_DA_PORTA, solucaoDoBanco, type Solucao } from "@/lib/solucoes";

export interface PedidoLinha {
  id: number;
  phone: string;
  opened_at: string;
  summary: string | null;
  /** Chave de lib/motivos.ts; null = pedido de antes do motivo existir. */
  motivo?: string | null;
  /** Quando o cliente acrescentou algo e o resumo foi reescrito; null = nunca. */
  atualizado_em?: string | null;
}

export interface ContatoLinha {
  telefone: string;
  nomewpp: string | null;
  display_name?: string | null;
  foto_path?: string | null;
}

export interface PedidoAberto {
  id: number;
  phone: string;
  openedAt: string;
  summary: string | null;
  /** Por que a IA chamou o time (lib/motivos.ts); null = "Sem motivo". */
  motivo: string | null;
  /** Quando o resumo foi reescrito pela informação nova do cliente; null = nunca. */
  atualizadoEm: string | null;
  /** Nome do contato, ou null (a tela mostra o telefone). */
  nome: string | null;
  /** Foto guardada do contato (lib/fotos.ts), ou null (a tela mostra iniciais). */
  fotoPath: string | null;
  /** Posição na fila DA CONVERSA (1 = o mais antigo dela). */
  posicao: number;
  /** Quantos pedidos abertos a conversa tem. */
  total: number;
}

/**
 * A fila da página: todos os pedidos abertos de todas as conversas, do MAIS
 * ANTIGO para o mais novo (decisão do dono, 29/09/2026: quem espera há mais
 * tempo fica no topo, a mesma ordem da fila "1 de 2" da caixa de escrita).
 * O número de avisos fica fora, como em toda lista (lib/avisos.ts).
 */
export function montarFila(
  pedidos: PedidoLinha[],
  contatos: ContatoLinha[],
  avisos: string | null
): PedidoAberto[] {
  const nomes = new Map<string, string | null>();
  const fotos = new Map<string, string | null>();
  for (const c of contatos) {
    nomes.set(c.telefone, nomeDoContato(c));
    fotos.set(c.telefone, c.foto_path ?? null);
  }
  const ordenados = semNumeroDeAvisos(pedidos, avisos, (p) => p.phone).sort(
    (a, b) => Date.parse(a.opened_at) - Date.parse(b.opened_at) || a.id - b.id
  );
  const total = new Map<string, number>();
  for (const p of ordenados) total.set(p.phone, (total.get(p.phone) ?? 0) + 1);
  const vistos = new Map<string, number>();
  return ordenados.map((p) => {
    const posicao = (vistos.get(p.phone) ?? 0) + 1;
    vistos.set(p.phone, posicao);
    return {
      id: p.id,
      phone: p.phone,
      openedAt: p.opened_at,
      summary: p.summary,
      motivo: p.motivo ?? null,
      atualizadoEm: p.atualizado_em ?? null,
      nome: nomes.get(p.phone) ?? null,
      fotoPath: fotos.get(p.phone) ?? null,
      posicao,
      total: total.get(p.phone) ?? 1,
    };
  });
}

// ---------------------------------------------------------------------------
// HISTÓRICO DE RESOLVIDOS (30/09/2026, docs/plano-fechar-p0.md, itens 1 e 2).
// ---------------------------------------------------------------------------

/** Quantos dias de resolvidos a página mostra (D5 do dono, 30/09/2026). */
export const DIAS_DE_RESOLVIDOS = 30;

/** O instante mais antigo de resolução que a página traz. */
export function inicioDosResolvidos(agora: number): string {
  return new Date(agora - DIAS_DE_RESOLVIDOS * 86_400_000).toISOString();
}

export interface PedidoResolvidoLinha {
  id: number;
  phone: string;
  opened_at: string;
  summary: string | null;
  instruction: string | null;
  closed_at: string;
  /** Chave de lib/solucoes.ts, gravada no fechamento. */
  solucao: string | null;
  closed_by: string | null;
  motivo?: string | null;
  atualizado_em?: string | null;
}

export interface PedidoResolvido {
  id: number;
  phone: string;
  openedAt: string;
  closedAt: string;
  summary: string | null;
  /** Por que a IA chamou o time (lib/motivos.ts); null = "Sem motivo". */
  motivo: string | null;
  atualizadoEm: string | null;
  nome: string | null;
  fotoPath: string | null;
  /** O que resolveu, gravado no fechamento (lib/solucoes.ts); null = sem registro. */
  solucao: Solucao | null;
  /** A orientação que o time deu, quando foi por ela. */
  orientacao: string | null;
  /** Quem fechou (user id), para a tela nomear pelo membro. */
  porQuem: string | null;
}

/**
 * Os resolvidos, do MAIS RECENTE para o mais antigo (é histórico: o que acabou
 * de acontecer vem primeiro, ao contrário da fila dos abertos). O número de
 * avisos fica fora, como em toda lista.
 */
export function montarResolvidos(
  linhas: PedidoResolvidoLinha[],
  contatos: ContatoLinha[],
  avisos: string | null
): PedidoResolvido[] {
  const nomes = new Map<string, string | null>();
  const fotos = new Map<string, string | null>();
  for (const c of contatos) {
    nomes.set(c.telefone, nomeDoContato(c));
    fotos.set(c.telefone, c.foto_path ?? null);
  }
  return semNumeroDeAvisos(linhas, avisos, (p) => p.phone)
    .sort((a, b) => Date.parse(b.closed_at) - Date.parse(a.closed_at) || b.id - a.id)
    .map((p) => ({
      id: p.id,
      phone: p.phone,
      openedAt: p.opened_at,
      closedAt: p.closed_at,
      summary: p.summary,
      motivo: p.motivo ?? null,
      atualizadoEm: p.atualizado_em ?? null,
      nome: nomes.get(p.phone) ?? null,
      fotoPath: fotos.get(p.phone) ?? null,
      solucao: solucaoDoBanco(p.solucao),
      orientacao: p.instruction?.trim() || null,
      porQuem: p.closed_by,
    }));
}

function normalizar(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Busca por cliente (nome ou telefone) e pelo que foi pedido. */
export function casaBuscaPedido(
  p: { nome: string | null; phone: string; summary: string | null },
  q: string
): boolean {
  const nq = normalizar(q.trim());
  if (!nq) return true;
  if (normalizar([p.nome, p.summary].filter(Boolean).join(" ")).includes(nq)) return true;
  const dq = q.replace(/\D/g, "");
  return dq.length >= 2 && p.phone.replace(/\D/g, "").includes(dq);
}

/**
 * Filtro por motivo (06/10/2026, lib/motivos.ts). `null` = todos. É o mesmo
 * `p_motivo` de `pedidos_pagina`/`pedidos_contagens`: mudou um, muda o outro.
 */
export function casaMotivo(p: { motivo: string | null }, motivo: string | null | undefined): boolean {
  return !motivo || p.motivo === motivo;
}

// ---------------------------------------------------------------------------
// PAGINAÇÃO (02/10/2026, auditoria F3, R-07; docs/plano-carregamento.md).
// A página lê `public.pedidos_pagina` (10 por vez, busca no banco) por UMA fonte
// (`features/pedidos/api/fonte.ts`). Aqui moram as peças puras: a linha do banco virando
// pedido, a ORDEM e o encaixe da linha que o realtime acabou de mexer.
//
// ⚠️ A ordem existe em dois lugares: aqui (`ordemAbertos`, `ordemResolvidos`) e
// no `order by` de `pedidos_pagina`. Mudou uma, muda a outra. A busca também:
// `casaBuscaPedido` e o `where` do SQL são a mesma regra.
// ---------------------------------------------------------------------------

export const PAGINA_PEDIDOS = 10;

/** A linha que `pedidos_pagina` devolve. `posicao` e `total` só vêm nos abertos. */
export type LinhaPedidoBanco = LinhaRpc<
  "pedidos_pagina",
  | "summary"
  | "instruction"
  | "closed_at"
  | "solucao"
  | "atualizado_em"
  | "closed_by"
  | "nomewpp"
  | "display_name"
  | "foto_path"
  | "motivo"
  | "posicao"
  | "total"
>;

export type PedidoItem = PedidoAberto | PedidoResolvido;

export function ehAberto(p: PedidoItem): p is PedidoAberto {
  return "posicao" in p;
}

export function paraPedido(l: LinhaPedidoBanco): PedidoItem {
  const nome = nomeDoContato(l);
  if (l.closed_at == null) {
    return {
      id: l.id,
      phone: l.phone,
      openedAt: l.opened_at,
      summary: l.summary,
      motivo: l.motivo ?? null,
      atualizadoEm: l.atualizado_em ?? null,
      nome,
      fotoPath: l.foto_path ?? null,
      posicao: Number(l.posicao) || 1,
      total: Number(l.total) || 1,
    };
  }
  return {
    id: l.id,
    phone: l.phone,
    openedAt: l.opened_at,
    closedAt: l.closed_at,
    summary: l.summary,
    motivo: l.motivo ?? null,
    atualizadoEm: l.atualizado_em ?? null,
    nome,
    fotoPath: l.foto_path ?? null,
    solucao: solucaoDoBanco(l.solucao),
    orientacao: l.instruction?.trim() || null,
    porQuem: l.closed_by,
  };
}

/**
 * A orientação deste pedido pode virar regra do agente? (P1 item 5.) Só um
 * pedido RESOLVIDO pela orientação do time (`orientou_ia`) e com o texto dela.
 * A rota `agent-rules` marca o pedido com o MESMO critério, no `where`.
 */
export function podeVirarRegra(p: PedidoItem): p is PedidoResolvido & { orientacao: string } {
  return !ehAberto(p) && p.solucao === SOLUCAO_DA_PORTA.orientar && !!p.orientacao;
}

/** Abertos: do mais antigo para o mais novo (a mesma do SQL). */
export function ordemAbertos(a: PedidoAberto, b: PedidoAberto): number {
  return Date.parse(a.openedAt) - Date.parse(b.openedAt) || a.id - b.id;
}

/** Resolvidos: do mais recente para o mais antigo (a mesma do SQL). */
export function ordemResolvidos(a: PedidoResolvido, b: PedidoResolvido): number {
  return Date.parse(b.closedAt) - Date.parse(a.closedAt) || b.id - a.id;
}

function inserirOrdenado<T>(lista: T[], item: T, cmp: (a: T, b: T) => number, temMais: boolean): T[] {
  const ultimo = lista[lista.length - 1];
  // Abaixo do último da tela ele chega pela rolagem; inserir agora o faria
  // aparecer duas vezes e deixaria um buraco no meio.
  if (temMais && ultimo && cmp(item, ultimo) > 0) return lista;
  const pos = lista.findIndex((i) => cmp(item, i) < 0);
  return pos < 0 ? [...lista, item] : [...lista.slice(0, pos), item, ...lista.slice(pos)];
}

/**
 * Troca a fila ABERTA de uma conversa pelo que o banco devolveu agora (posição
 * e total refeitos). O realtime mexe numa linha, mas "1 de 2" muda nas duas.
 * Quem não casa com a busca de agora fica de fora.
 */
export function encaixarAbertosDaConversa(
  lista: PedidoItem[],
  phone: string,
  novos: PedidoAberto[],
  busca: string,
  temMais: boolean
): PedidoItem[] {
  let acc = lista.filter((p) => p.phone !== phone);
  const ordenados = novos.filter((p) => casaBuscaPedido(p, busca)).sort(ordemAbertos);
  for (const n of ordenados) {
    acc = inserirOrdenado(acc, n, (a, b) => ordemAbertos(a as PedidoAberto, b as PedidoAberto), temMais);
  }
  return acc;
}

/**
 * Encaixa (ou tira) UM pedido na lista de resolvidos. `item` nulo, aberto, fora
 * da busca ou fora da janela de 30 dias = sai da lista.
 */
export function encaixarResolvido(
  lista: PedidoItem[],
  id: number,
  item: PedidoItem | null,
  busca: string,
  temMais: boolean,
  agora: number
): PedidoItem[] {
  const sem = lista.filter((p) => p.id !== id);
  const vale =
    item != null &&
    !ehAberto(item) &&
    Date.parse(item.closedAt) >= Date.parse(inicioDosResolvidos(agora)) &&
    casaBuscaPedido(item, busca);
  if (!vale) return sem;
  return inserirOrdenado(sem, item, (a, b) => ordemResolvidos(a as PedidoResolvido, b as PedidoResolvido), temMais);
}

/** Empresa no núcleo: a ordem do time entrou na fila e o pedido só fecha depois de executada (Q3). */
export const TEXTO_ORIENTACAO_NA_FILA = "Orientação recebida, na fila.";
