import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireActiveTenant } from "@/lib/auth";
import AgentConfigForm from "@/components/AgentConfigForm";
import { Card } from "@/components/ui/card";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { normalizarRegras, validateConfig, type AgentConfig } from "@/lib/agent-prompt";
import { publishBlockers } from "@/lib/onboarding";
import { horarioCadastrado } from "@/lib/horarios";
import type { KnowledgeDoc } from "@/lib/crm";
import { envDoServidor } from "@/lib/env";
import { ehAdminPeloAmbiente, ehUuid } from "@/lib/admin-acesso";
import { createServiceClient } from "@/lib/supabase/service";
import { paginaDeAgentes } from "@/lib/agentes-servidor";
import ListaDeAgentes from "@/components/agente/ListaDeAgentes";
import { acessoDaLinha } from "@/lib/acesso-do-agente";
import { lerMidiasDaTela } from "@/lib/midias-servidor";
import type { MidiaDaTela } from "@/lib/midias";

export const dynamic = "force-dynamic";

type Mode = "guiado" | "avancado";

export default async function AgentePage({ searchParams }: { searchParams: Promise<{ agente?: string }> }) {
  const client = await requireActiveTenant();
  // Configurar o agente é só do dono. Atendente não vê nem acessa.
  if (!client || client.role !== "dono") redirect("/inbox");
  const supabase = await createClient();

  // VÁRIOS AGENTES (27/11/2026, D5 e D6 de docs/plano-agentes-por-campanha.md): só nas
  // empresas do dono do produto (`ADMIN_USER_IDS`, decidido aqui no servidor), /agente
  // abre na lista e `?agente=<id>` abre o formulário daquele agente. As outras empresas
  // seguem com o formulário de sempre e nunca veem a lista.
  const comLista = ehAdminPeloAmbiente(client!.userId);
  const { agente: agenteId } = await searchParams;
  if (comLista && !agenteId) {
    const svc = createServiceClient();
    const pagina = await paginaDeAgentes(svc, {
      clientId: client!.id,
      empresa: { agent_enabled: client!.agentEnabled, agent_published_at: client!.agentPublishedAt },
    });
    return (
      <Card variant="pagina" className="flex min-h-0 flex-1 flex-col">
        <AreaRolavel className="min-h-0 flex-1 px-6 py-6 max-md:px-4 max-md:pt-2">
          <ListaDeAgentes clientId={client!.id} inicial={pagina.agentes} temMaisInicial={pagina.temMais} />
        </AreaRolavel>
      </Card>
    );
  }
  // O agente aberto: o padrão segue o caminho de sempre (prompt em `clients`); um extra
  // lê a linha dele. Id que não é desta empresa, arquivado ou malformado volta à lista.
  let extra: { id: string; nome: string; ativo: boolean; pode_agendar: boolean; persona: string | null; agent_config: unknown; prompt_mode: string | null; regras_salvas: unknown } | null = null;
  let lista: { nome: string; outros: { id: string; nome: string; padrao: boolean }[] } | undefined;
  // Os agentes da empresa para "quem pode usar" cada documento e mídia (01/12/2026).
  let agentesDaEmpresa: { id: string; nome: string; padrao: boolean }[] | undefined;
  if (comLista && agenteId) {
    if (!ehUuid(agenteId)) redirect("/agente");
    const { data: todos } = await supabase
      .from("agentes")
      .select("id, nome, padrao")
      .eq("client_id", client!.id)
      .is("arquivado_em", null)
      .order("criado_em", { ascending: true })
      .limit(50);
    const aberto = (todos ?? []).find((a) => a.id === agenteId);
    if (!aberto) redirect("/agente");
    lista = { nome: aberto.nome, outros: (todos ?? []).filter((a) => a.id !== agenteId) };
    agentesDaEmpresa = [...(todos ?? [])].sort((x, y) => Number(y.padrao) - Number(x.padrao));
    if (!aberto.padrao) {
      const { data: linha } = await supabase
        .from("agentes")
        .select("id, nome, ativo, pode_agendar, persona, agent_config, prompt_mode, regras_salvas")
        .eq("id", agenteId)
        .eq("client_id", client!.id)
        .maybeSingle();
      if (!linha) redirect("/agente");
      extra = linha;
    }
  }
  // Os estágios vêm junto porque a bancada de teste mora nesta tela agora (era o
  // /playground): eles só rotulam o "estágio que moveria" no diagnóstico.
  //
  // Os documentos vêm junto porque a base de conhecimento passou a morar DENTRO
  // do grupo "O que ele sabe" (26/08/2026). O motivo é que o código já tratava
  // as duas coisas como uma: a seção FONTES E HONESTIDADE do prompt lista os
  // "detalhes do negócio" e os trechos da base na MESMA frase, como o que o
  // agente pode afirmar. Só o menu é que separava. Mesmo select da tela
  // /conhecimento, que segue existindo como rota (fora do menu).
  // As mídias do agente (cadastro pela tela, 01/12/2026) só nas empresas do dono do produto,
  // na MESMA leva de leituras (em paralelo, nunca em série).
  const [{ data }, { data: stages }, { data: docsRows }, midias] = await Promise.all([
    supabase
      .from("clients")
      .select(
        "persona, agent_config, prompt_mode, notify_group_jid, regras_salvas"
      )
      .eq("id", client!.id)
      .maybeSingle(),
    supabase.from("pipeline_stages").select("key, name").eq("client_id", client!.id),
    supabase
      .from("knowledge_documents")
      .select("id, title, status, chunk_count, byte_size, error, created_at, todos_os_agentes, knowledge_documento_agentes(agente_id)")
      .eq("client_id", client!.id)
      .order("created_at", { ascending: false }),
    agentesDaEmpresa ? lerMidiasDaTela(supabase, client!.id) : Promise.resolve<MidiaDaTela[]>([]),
  ]);

  const docs: KnowledgeDoc[] = (docsRows ?? []).map((d) => ({
    id: d.id,
    title: d.title,
    status: d.status as KnowledgeDoc["status"],
    chunkCount: d.chunk_count,
    byteSize: d.byte_size,
    error: d.error,
    createdAt: d.created_at,
    acesso: acessoDaLinha(d.todos_os_agentes, d.knowledge_documento_agentes),
  }));

  const stageNames: Record<string, string> = {};
  for (const s of stages ?? []) {
    stageNames[s.key] = s.name;
  }

  const fonte = extra ?? data;
  const persona = fonte?.persona ?? null;
  const promptMode = (fonte?.prompt_mode as Mode | null) ?? "guiado";
  const notifyGroup = data?.notify_group_jid ?? null;

  // Normaliza o agent_config guardado (pode ser null ou de outra versão).
  let initialConfig: AgentConfig | null = null;
  if (fonte?.agent_config) {
    const r = validateConfig(fonte.agent_config);
    if (r.ok) initialConfig = r.value;
  }

  const hasManualPersona =
    !fonte?.agent_config && !!persona && persona.trim().length > 0;

  // O cartão é o container de rolagem da tela: uma barra só, do cartão de
  // publicação até o fim do formulário. Antes era overflow-hidden aqui mais uma
  // rolagem própria dentro do formulário, o que dava duas barras e obrigava a
  // pessoa a descobrir qual era a certa.
  //
  // ⚠️ `px-6 pt-6` e NÃO `p-6`: o rodapé do formulário é `sticky bottom-0`, e
  // `bottom: 0` cola no fim da content box do container de rolagem. Com padding
  // embaixo, a faixa parava 24px acima do fim e dava para ver conteúdo passando
  // por baixo dela. O respiro de baixo vem do `py-3` do próprio rodapé.
  return (
    <Card
      variant="pagina"
      // eslint-disable-next-line no-restricted-syntax -- exceção documentada: o rodapé é `sticky`, então esta rolagem não tem máscara (.claude/rules/ui.md)
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pt-6 max-md:px-4 max-md:pt-2"
    >
      <AgentConfigForm
        clientId={client!.id}
        initialMode={promptMode}
        initialConfig={initialConfig}
        initialPersona={persona}
        // Regras salvas pelo time (clients.regras_salvas), nos dois modos.
        initialRegrasSalvas={normalizarRegras(fonte?.regras_salvas)}
        prefillCompanyName={initialConfig ? null : client?.name}
        agente={extra ? { id: extra.id, nome: extra.nome, ativo: extra.ativo, podeAgendar: extra.pode_agendar } : undefined}
        lista={lista}
        acessoPorAgente={agentesDaEmpresa ? { agentes: agentesDaEmpresa, midias } : undefined}
        hasManualPersona={hasManualPersona}
        initialNotifyJid={notifyGroup}
        stageNames={stageNames}
        knowledgeDocs={docs}
        knowledgeKeyConfigured={!!envDoServidor("OPENAI_API_KEY")}
        // Atendendo agora = já foi ao ar alguma vez E está ligado na chave.
        agentEnabled={!!client!.agentPublishedAt && client!.agentEnabled}
        // Só muda a frase do rodapé (salvar já publica, ou ainda não vai ao ar).
        // A montagem virou rota própria, mas esta tela CONTINUA aberta a quem
        // ainda não publicou (decisão do dono): é a única porta para o modo
        // avançado antes da primeira ativação. Quem cai aqui nesse estado veio de
        // link direto, porque `/` e o aviso mandam para `/montagem`.
        jaPublicou={!!client!.agentPublishedAt}
        temInstancia={!!client!.evolution_instance}
        blockers={publishBlockers({
          hasInstance: !!client!.evolution_instance,
          agentConfigured: client!.montagem.feito.configurar,
          tested: client!.montagem.feito.testar,
          published: !!client!.agentPublishedAt,
          hasNotify: !!client!.avisos,
          hasHours: horarioCadastrado(data?.agent_config) !== null,
        })}
      />
    </Card>
  );
}
