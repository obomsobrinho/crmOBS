import type { Supa } from "@/lib/supabase/tipos";

/**
 * O preço (centavos) de cada serviço que atende na agenda, por id, para as telas da agenda. Leitura
 * À PARTE de `lerAgendaDoTenant`: aquela é a do agente, que nunca vê dinheiro. Null = a leitura falhou
 * (a tela não pode tratar como "sem preço").
 */
export async function lerPrecosDosServicos(supabase: Supa, clientId: string): Promise<Record<number, number | null> | null> {
  const { data, error } = await supabase
    .from("agenda_servicos")
    .select("id, preco")
    .eq("client_id", clientId)
    .eq("ativo", true)
    .eq("na_agenda", true)
    .limit(50);
  if (error) return null;
  return Object.fromEntries((data ?? []).map((s) => [s.id, s.preco]));
}
