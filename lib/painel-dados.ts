import type { Supa } from "@/lib/supabase/tipos";
import { foraDaLista } from "@/lib/inbox-lista";
import {
  agregadoDe,
  type AgregadoDoPainel,
  type JanelaAgregada,
  type LimitesDeJanela,
  type SeriesAgregadas,
} from "@/lib/painel-agregado";
import { UM_MINUTO } from "@/lib/valor";

const DIA_MS = 24 * 60 * 60 * 1000;

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * A metade `painel_janelas` da leitura do painel: UMA chamada de escalares para
 * todas as janelas (a janela 0 é o acumulado, as outras seguem a ordem de
 * `janelas`). A central do dono (`atendimentoDoCliente`) usa esta mesma função
 * com o service_role. Erro do banco LEVANTA, nunca vira zero.
 */
export async function carregarJanelasDoPainel(
  supabase: Supa,
  o: {
    clientId: string;
    /** `client.avisos`: o número de avisos do time fica fora de toda conta. */
    avisos: string | null | undefined;
    agora: number;
    janelas: LimitesDeJanela[];
  }
): Promise<JanelaAgregada[]> {
  const { data, error } = await supabase.rpc("painel_janelas", {
    p_client: o.clientId,
    p_fora: foraDaLista(o.avisos),
    p_agora: iso(o.agora),
    p_de: o.janelas.map((j) => iso(j.de)),
    p_ate: o.janelas.map((j) => iso(j.ate)),
    p_rapida_ms: UM_MINUTO,
  });
  if (error) throw new Error(`painel_janelas: ${error.message}`);
  return data ?? [];
}

/**
 * A metade `painel_series` da leitura do painel: o jsonb pequeno por data, por
 * hora e por dia da semana x minuto (sem baixar linha de mensagem). A central do
 * dono (`atendimentoDoCliente`) usa esta mesma função com o service_role, para
 * o gráfico de respostas por dia. Erro do banco LEVANTA, nunca vira zero.
 */
export async function carregarSeriesDoPainel(
  supabase: Supa,
  o: {
    clientId: string;
    avisos: string | null | undefined;
    agora: number;
    mes: { inicioMs: number; fimMs: number } | null;
  }
): Promise<SeriesAgregadas | null> {
  const { data, error } = await supabase.rpc("painel_series", {
    p_client: o.clientId,
    p_fora: foraDaLista(o.avisos),
    p_ate: iso(o.agora),
    // As colunas por hora só existem para a janela de 24 horas; dois dias
    // sobram para o esqueleto inteiro.
    p_horas_de: iso(o.agora - 2 * DIA_MS),
    p_mes_de: o.mes ? iso(o.mes.inicioMs) : null,
    p_mes_ate: o.mes ? iso(o.mes.fimMs) : null,
  });
  if (error) throw new Error(`painel_series: ${error.message}`);
  return data as SeriesAgregadas | null;
}

/**
 * Lê do banco o que o painel e a assinatura contam (R-04, R-06): UMA chamada de
 * escalares por janela (`painel_janelas`) e UMA de séries (`painel_series`),
 * ambas com a sessão do usuário (RLS) e sem baixar linha de mensagem.
 *
 * Fonte única das duas telas: `/painel` pede as janelas todas e o mês fechado;
 * o Perfil (passo de cancelar) pede só o acumulado (`janelas: []`, `mes: null`). Erro do banco
 * LEVANTA em vez de virar zero: um painel que mostra zero porque a consulta
 * estourou o tempo é número errado em silêncio, que era o defeito.
 */
export async function carregarAgregadoDoPainel(
  supabase: Supa,
  o: {
    clientId: string;
    /** `client.avisos`: o número de avisos do time fica fora de toda conta. */
    avisos: string | null | undefined;
    agora: number;
    janelas: LimitesDeJanela[];
    mes: { inicioMs: number; fimMs: number } | null;
  }
): Promise<AgregadoDoPainel> {
  const [janelas, series] = await Promise.all([
    carregarJanelasDoPainel(supabase, o),
    carregarSeriesDoPainel(supabase, o),
  ]);
  return agregadoDe(janelas, series);
}

/**
 * "Por que a IA te chamou" (06/10/2026, P1 item 4): pedidos de ajuda que
 * ABRIRAM em cada janela, por motivo, contados no banco (`painel_motivos`, no
 * máximo janelas x 10 linhas pequenas). Mesma regra das outras: o número de
 * avisos fica fora, e erro do banco levanta em vez de virar zero. A posição da
 * janela na lista vira o índice (1 = a primeira).
 */
export async function carregarMotivosDoPainel(
  supabase: Supa,
  o: { clientId: string; avisos: string | null | undefined; janelas: LimitesDeJanela[] }
): Promise<{ janela: number; motivo: string | null; n: number }[]> {
  if (o.janelas.length === 0) return [];
  const { data, error } = await supabase.rpc("painel_motivos", {
    p_client: o.clientId,
    p_fora: foraDaLista(o.avisos),
    p_de: o.janelas.map((j) => iso(j.de)),
    p_ate: o.janelas.map((j) => iso(j.ate)),
  });
  if (error) throw new Error(`painel_motivos: ${error.message}`);
  // O gerador tipa toda coluna de RPC como não nula; `motivo` volta NULL para
  // os pedidos de antes do motivo existir.
  return (data ?? []).map((r) => ({
    janela: Number(r.janela),
    motivo: r.motivo ?? null,
    n: Number(r.n) || 0,
  }));
}
