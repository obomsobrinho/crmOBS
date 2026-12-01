import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { acessoDaLinha } from "@/lib/acesso-do-agente";
import { MAX_MIDIAS_DA_EMPRESA, TIPOS_DE_MIDIA, type MidiaDaTela, type TipoDeMidia } from "@/lib/midias";

// As mídias do agente para a TELA do `/agente` (01/12/2026): colunas explícitas, a ligação de
// quem pode usar na mesma leitura, no máximo `MAX_MIDIAS_DA_EMPRESA` (o turno não lê mais que
// isso, e a rota de cadastro recusa a próxima). Serve à página (sessão do usuário, RLS) e às
// rotas (service_role, depois de conferir dono e empresa).

const COLUNAS = "id, chave, tipo, nome_arquivo, descricao, quando_enviar, legenda, ativo, todos_os_agentes, agent_midia_agentes(agente_id)";

type Cliente = SupabaseClient<Database>;
type Linha = {
  id: number;
  chave: string;
  tipo: string;
  nome_arquivo: string;
  descricao: string;
  quando_enviar: string;
  legenda: string;
  ativo: boolean;
  todos_os_agentes: boolean;
  agent_midia_agentes: { agente_id: string }[] | null;
};

function paraTela(l: Linha): MidiaDaTela | null {
  if (!(TIPOS_DE_MIDIA as readonly string[]).includes(l.tipo)) return null;
  return {
    id: l.id,
    chave: l.chave,
    tipo: l.tipo as TipoDeMidia,
    nomeArquivo: l.nome_arquivo,
    descricao: l.descricao,
    quandoEnviar: l.quando_enviar,
    legenda: l.legenda,
    ativo: l.ativo,
    acesso: acessoDaLinha(l.todos_os_agentes, l.agent_midia_agentes),
  };
}

/** As mídias da empresa, na ordem do cadastro. Falha lança (a página mostra o erro do bloco). */
export async function lerMidiasDaTela(db: Cliente, clientId: string): Promise<MidiaDaTela[]> {
  const { data, error } = await db
    .from("agent_midias")
    .select(COLUNAS)
    .eq("client_id", clientId)
    .order("created_at", { ascending: true })
    .limit(MAX_MIDIAS_DA_EMPRESA);
  if (error) throw error;
  return (data ?? []).map(paraTela).filter((m): m is MidiaDaTela => m !== null);
}

/** Uma mídia, relida depois de gravar (a resposta da rota). null se sumiu. */
export async function lerMidiaDaTela(db: Cliente, clientId: string, id: number): Promise<MidiaDaTela | null> {
  const { data } = await db.from("agent_midias").select(COLUNAS).eq("client_id", clientId).eq("id", id).maybeSingle();
  return data ? paraTela(data) : null;
}
