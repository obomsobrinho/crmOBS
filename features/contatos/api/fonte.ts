import type { Supa } from "@/lib/supabase/tipos";
import type { LinhaRpc } from "@/lib/supabase/schema";
import { nomeDoContato } from "@/lib/inbox";
import { inicioDeDias } from "@/lib/inbox-lista";
import {
  LIMIAR_FRIO_DIAS,
  casaBusca,
  montarClientes,
  passaFiltro,
  type ClienteItem,
  type FiltroClientes,
} from "@/lib/clientes";

// DE ONDE A TELA DE CLIENTES TIRA OS DADOS (fase 3 do plano de carregamento).
// O banco (`clientes_pagina`/`clientes_contagens`, 10 por vez, busca e filtro
// lá) ou a memória, só para o preview /design. A regra de busca e de filtro do
// SQL é a de `casaBusca`/`passaFiltro` (lib/clientes.ts); a de memória usa as
// próprias funções.

export const PAGINA_CLIENTES = 10;

export interface ParamsClientes {
  filtro: FiltroClientes;
  busca: string;
  fora: string[];
  /** Meia-noite de hoje em SP: "em conversa" é mensagem daí em diante. */
  hoje: string;
  /** Antes disso, a última mensagem tem 60+ dias civis: contato frio. */
  frioAntes: string;
}

export interface ContagensClientes {
  todos: number;
  conversa: number;
  frio: number;
  nunca: number;
  incompleto: number;
  aberto: number;
  atrasado: number;
}

export const CONTAGENS_CLIENTES_VAZIAS: ContagensClientes = {
  todos: 0,
  conversa: 0,
  frio: 0,
  nunca: 0,
  incompleto: 0,
  aberto: 0,
  atrasado: 0,
};

export function paramsClientes(
  filtro: FiltroClientes,
  busca: string,
  fora: string[],
  agora: number
): ParamsClientes {
  return {
    filtro,
    busca,
    fora,
    hoje: inicioDeDias(1, agora),
    frioAntes: inicioDeDias(LIMIAR_FRIO_DIAS, agora),
  };
}

/** A linha que `clientes_pagina` devolve. */
type LinhaCliente = LinhaRpc<
  "clientes_pagina",
  | "nomewpp"
  | "display_name"
  | "atendimento_ia"
  | "email"
  | "birth_date"
  | "foto_path"
  | "conversa_id"
  | "last_message_at"
  | "assigned_user_id"
>;

function paraCliente(l: LinhaCliente): ClienteItem {
  return {
    id: l.id,
    phone: l.telefone,
    name: nomeDoContato(l),
    nomeCadastrado: !!l.display_name?.trim(),
    lastMessageAt: l.last_message_at,
    conversationId: l.conversa_id,
    pausada: l.atendimento_ia === "pause",
    temAtendente: !!l.assigned_user_id,
    // `tags` é jsonb: o SQL monta [{ name, color }] (ou null sem tags).
    tags: (l.tags as ClienteItem["tags"] | null) ?? [],
    campos: Object.values(l.custom_fields ?? {})
      .map((v) => (v == null ? "" : String(v)))
      .filter(Boolean),
    email: l.email,
    birthDate: l.birth_date,
    fotoPath: l.foto_path,
    ordem: l.k,
  };
}

/** One contact, by phone (realtime) or by id (a write of this tab). */
export type QualContato = { phone: string } | { id: number };

export interface FonteClientes {
  /** By cursor (the agenda search). */
  pagina(p: ParamsClientes, depois: ClienteItem | null, n?: number): Promise<ClienteItem[]>;
  /** One numbered page of the table (from 1) and the total of the same filter and search. */
  tabela(p: ParamsClientes, pagina: number): Promise<{ itens: ClienteItem[]; total: number }>;
  total(p: ParamsClientes): Promise<number>;
  /** The row of one contact; `null` when it does not exist. */
  linha(qual: QualContato, fora: string[]): Promise<ClienteItem | null>;
  contagens(p: ParamsClientes): Promise<ContagensClientes>;
}

export function fonteClientesDoBanco(supabase: Supa, clientId: string): FonteClientes {
  const filtros = (p: ParamsClientes) => ({
    p_client: clientId,
    p_filtro: p.filtro,
    p_busca: p.busca.trim() || null,
    p_fora: p.fora,
    p_hoje: p.hoje,
    p_frio_antes: p.frioAntes,
  });
  async function total(p: ParamsClientes): Promise<number> {
    const { data, error } = await supabase.rpc("clientes_total", filtros(p));
    if (error) throw error;
    return Number(data) || 0;
  }
  return {
    async pagina(p, depois, n = PAGINA_CLIENTES) {
      const { data, error } = await supabase.rpc("clientes_pagina", {
        ...filtros(p),
        p_cursor_em: depois ? depois.ordem ?? "-infinity" : null,
        p_cursor_id: depois?.id ?? null,
        p_limite: n,
      });
      if (error) throw error;
      return (data ?? []).map(paraCliente);
    },
    async tabela(p, pagina) {
      const [{ data, error }, quantos] = await Promise.all([
        supabase.rpc("clientes_pagina", { ...filtros(p), p_limite: PAGINA_CLIENTES, p_pular: (pagina - 1) * PAGINA_CLIENTES }),
        total(p),
      ]);
      if (error) throw error;
      return { itens: (data ?? []).map(paraCliente), total: quantos };
    },
    total,
    async linha(qual, fora) {
      const consulta = supabase
        .from("dados_cliente")
        .select("id, telefone, nomewpp, display_name, atendimento_ia, custom_fields, email, birth_date, created_at, foto_path")
        .eq("client_id", clientId);
      const { data: contato, error } = await ("id" in qual ? consulta.eq("id", qual.id) : consulta.eq("telefone", qual.phone)).maybeSingle();
      if (error) throw error;
      if (!contato) return null;
      const { data: conversa, error: e1 } = await supabase
        .from("conversations")
        .select("id, phone, last_message_at, assigned_user_id")
        .eq("client_id", clientId)
        .eq("phone", contato.telefone)
        .maybeSingle();
      if (e1) throw e1;
      const tags = conversa
        ? await supabase.from("conversation_tags").select("conversation_id, tags(name, color)").eq("conversation_id", conversa.id)
        : null;
      if (tags?.error) throw tags.error;
      const linhas = [...(tags?.data ?? [])].sort((a, b) => (a.tags?.name ?? "").localeCompare(b.tags?.name ?? ""));
      const item = montarClientes(
        [{ ...contato, custom_fields: Object.fromEntries(Object.entries(contato.custom_fields ?? {})) }],
        conversa ? [conversa] : [],
        linhas,
        null,
      )[0];
      // The notices number is never a contact of the list.
      return item && !fora.includes(item.phone.replace(/@.*$/, "")) ? item : null;
    },
    async contagens(p) {
      const { data, error } = await supabase.rpc("clientes_contagens", {
        p_client: clientId,
        p_fora: p.fora,
        p_hoje: p.hoje,
        p_frio_antes: p.frioAntes,
      });
      if (error) throw error;
      const c = (data ?? [])[0];
      if (!c) return CONTAGENS_CLIENTES_VAZIAS;
      return {
        todos: Number(c.todos) || 0,
        conversa: Number(c.conversa) || 0,
        frio: Number(c.frio) || 0,
        nunca: Number(c.nunca) || 0,
        incompleto: Number(c.incompleto) || 0,
        aberto: Number(c.aberto) || 0,
        atrasado: Number(c.atrasado) || 0,
      };
    },
  };
}

// --- Preview: as funções puras de lib/clientes.ts sobre a lista na memória ---

function k(c: ClienteItem): number {
  const t = c.lastMessageAt ? Date.parse(c.lastMessageAt) : NaN;
  return Number.isFinite(t) ? t : -Infinity;
}

function antes(a: ClienteItem, b: ClienteItem): number {
  return k(b) - k(a) || b.id - a.id;
}

export function fonteClientesDaMemoria(todos: ClienteItem[], agora: number): FonteClientes {
  const ordenados = [...todos].sort(antes);
  const doRecorte = (p: ParamsClientes) => ordenados.filter((c) => passaFiltro(c, p.filtro, agora) && casaBusca(c, p.busca));
  return {
    async tabela(p, pagina) {
      const lista = doRecorte(p);
      return { itens: lista.slice((pagina - 1) * PAGINA_CLIENTES, pagina * PAGINA_CLIENTES), total: lista.length };
    },
    async total(p) {
      return doRecorte(p).length;
    },
    async linha(qual) {
      return todos.find((c) => ("id" in qual ? c.id === qual.id : c.phone === qual.phone)) ?? null;
    },
    async pagina(p, depois, n = PAGINA_CLIENTES) {
      const lista = doRecorte(p);
      const ini = depois ? lista.findIndex((c) => antes(c, depois) > 0) : 0;
      return ini < 0 ? [] : lista.slice(ini, ini + n);
    },
    async contagens() {
      return {
        todos: todos.length,
        conversa: todos.filter((c) => passaFiltro(c, "conversa", agora)).length,
        frio: todos.filter((c) => passaFiltro(c, "frio", agora)).length,
        nunca: todos.filter((c) => passaFiltro(c, "nunca", agora)).length,
        incompleto: todos.filter((c) => passaFiltro(c, "incompleto", agora)).length,
        aberto: todos.filter((c) => passaFiltro(c, "aberto", agora)).length,
        atrasado: todos.filter((c) => passaFiltro(c, "atrasado", agora)).length,
      };
    },
  };
}
