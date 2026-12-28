import { createClient } from "@/lib/supabase/client";
import { foraDaLista } from "@/lib/inbox-lista";
import { fonteDaAgendaDoNavegador } from "@/features/agenda/api/navegador";
import { fonteDoBancoFinanceiro, type FonteFinanceiro } from "./fonte";

/** The browser source of the Financeiro (RLS), leaving the notices number out of the lists. */
export function fonteDoFinanceiroDoNavegador(clientId: string, numeroAvisos: string | null): FonteFinanceiro {
  return fonteDoBancoFinanceiro(createClient(), clientId, foraDaLista(numeroAvisos));
}

/** The contact search of "Nova cobrança": the Contatos list's server search, 8 at most. */
export function buscarContatosDoFinanceiro(clientId: string, numeroAvisos: string | null) {
  return fonteDaAgendaDoNavegador(clientId, numeroAvisos).buscarContatos;
}
