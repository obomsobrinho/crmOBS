import { createClient } from "@/lib/supabase/client";
import { foraDaLista } from "@/lib/inbox-lista";
import { fonteDoBancoFinanceiro, type FonteFinanceiro } from "./fonte";

/** The browser source of the Financeiro (RLS), leaving the notices number out of the lists. */
export function fonteDoFinanceiroDoNavegador(clientId: string, numeroAvisos: string | null): FonteFinanceiro {
  return fonteDoBancoFinanceiro(createClient(), clientId, foraDaLista(numeroAvisos));
}
