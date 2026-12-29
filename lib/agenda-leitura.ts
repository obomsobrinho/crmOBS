import type { Supa } from "@/lib/supabase/tipos";
import { normalizarConfigDaAgenda, type AgendaConfig, type ServicoDaAgenda } from "@/lib/agenda";
import type { AnotarFalha } from "@/lib/falhas-do-turno";

export interface AgendaDoTenant {
  config: AgendaConfig;
  servicos: ServicoDaAgenda[];
}

/**
 * Config e serviços ativos QUE ATENDEM NA AGENDA (`na_agenda`; o preço nunca sai daqui: é a
 * leitura do agente) de UMA empresa, ou null quando não há agenda (ou a
 * tabela não existe, ou a leitura foi recusada). UMA consulta para o servidor
 * (`agendaDoTenant`, com service_role) e o navegador (a tela da Agenda, pelo RLS:
 * `clients` e `agenda_servicos` têm leitura do tenant), para as duas nunca divergirem.
 */
export async function lerAgendaDoTenant(supabase: Supa, clientId: string, anotar?: AnotarFalha): Promise<AgendaDoTenant | null> {
  try {
    const [{ data: c, error: cErr }, { data: s, error: sErr }] = await Promise.all([
      supabase.from("clients").select("agenda_config").eq("id", clientId).maybeSingle(),
      supabase
        .from("agenda_servicos")
        .select("id, nome, duracao_min")
        .eq("client_id", clientId)
        .eq("ativo", true)
        .eq("na_agenda", true)
        .order("ordem")
        .order("id")
        .limit(50),
    ]);
    if (cErr || sErr) {
      // A falha da leitura volta ao turno do agente (etapa `agenda_leitura`); a tela trata o null.
      anotar?.("agenda_leitura", cErr ?? sErr);
      return null;
    }
    return {
      config: normalizarConfigDaAgenda(c?.agenda_config ?? null),
      // Na agenda a duração é obrigatória (constraint); sem ela o serviço fica de fora, nunca com uma inventada.
      servicos: (s ?? []).flatMap((x) => (x.duracao_min === null ? [] : [{ id: x.id, nome: x.nome, duracaoMin: x.duracao_min }])),
    };
  } catch (e) {
    anotar?.("agenda_leitura", e);
    return null;
  }
}
