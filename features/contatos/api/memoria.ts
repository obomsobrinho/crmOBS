// What the contact page's "Memória" block reads (T3-17): the latest summary,
// the open pending items and the active memories of THIS phone, through RLS
// with the user session (never the embedding column, TD15). Writes go through
// the owner route; this source only reads, 10 at a time.
import type { Supa } from "@/lib/supabase/tipos";

export type ResumoDaMemoria = { id: number; texto: string; ate_mensagem_id: number; criado_em: string };
export type PendenciaDaMemoria = {
  id: number;
  quer: string;
  ja_fez: string;
  falta: string;
  vale_ate: string | null;
};
export type MemoriaDoContato = {
  id: number;
  texto: string;
  categoria: string;
  quem_disse: string;
  dita_em: string | null;
  vale_ate: string | null;
  criado_em: string;
};

export const PAGINA_MEMORIAS = 10;

export interface FonteMemoria {
  resumo(clientId: string, phone: string): Promise<ResumoDaMemoria | null>;
  pendencias(clientId: string, phone: string): Promise<PendenciaDaMemoria[]>;
  memorias(clientId: string, phone: string, depoisId: number | null): Promise<MemoriaDoContato[]>;
}

export function fonteMemoriaDoBanco(supabase: Supa): FonteMemoria {
  return {
    async resumo(clientId, phone) {
      const { data, error } = await supabase
        .from("nucleo_resumos")
        .select("id, texto, ate_mensagem_id, criado_em")
        .eq("client_id", clientId)
        .eq("phone", phone)
        .order("id", { ascending: false })
        .limit(1);
      if (error) throw error;
      return (data?.[0] as ResumoDaMemoria | undefined) ?? null;
    },
    async pendencias(clientId, phone) {
      const agora = new Date().toISOString();
      const { data, error } = await supabase
        .from("nucleo_pendencias")
        .select("id, quer, ja_fez, falta, vale_ate")
        .eq("client_id", clientId)
        .eq("phone", phone)
        .is("resolvida_em", null)
        .or(`vale_ate.is.null,vale_ate.gt.${agora}`)
        .order("id", { ascending: true });
      if (error) throw error;
      return (data ?? []) as PendenciaDaMemoria[];
    },
    async memorias(clientId, phone, depoisId) {
      const agora = new Date().toISOString();
      let consulta = supabase
        .from("nucleo_memorias")
        .select("id, texto, categoria, quem_disse, dita_em, vale_ate, criado_em")
        .eq("client_id", clientId)
        .eq("phone", phone)
        .is("apagada_em", null)
        .is("substituida_por", null)
        .or(`vale_ate.is.null,vale_ate.gt.${agora}`)
        .order("id", { ascending: false })
        .limit(PAGINA_MEMORIAS);
      if (depoisId !== null) consulta = consulta.lt("id", depoisId);
      const { data, error } = await consulta;
      if (error) throw error;
      return (data ?? []) as MemoriaDoContato[];
    },
  };
}
