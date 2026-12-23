import Link from "next/link";
import MontagemWizard from "@/components/MontagemWizard";
import { AGENDA_PADRAO } from "@/lib/agenda";
import { EMPTY_CONFIG, type AgentConfig } from "@/lib/agent-prompt";
import { PASSOS_MONTAGEM, type PassoMontagem } from "@/lib/onboarding";
import type { KnowledgeDoc } from "@/lib/crm";

// Preview do ASSISTENTE DE MONTAGEM (dev-only, liberado pelo proxy).
//
// Renderiza o componente de verdade, com `preview` ligado: nada salva, nada
// publica, nada navega, e o rascunho do navegador é ignorado. `?passo=` abre um
// passo direto, que é como o e2e alcança cada um deles sem precisar de sessão.
//
// ⚠️ Importa `MontagemWizard` direto, e não o carregador `MontagemCliente`: sem
// rascunho para ler (`preview`), o pré-render não diverge, e assim o preview
// continua mostrando a tela mesmo antes de o JavaScript carregar.
export const dynamic = "force-dynamic";

// Conta nova de verdade: tudo vazio menos o nome, que vem do cadastro. É o que a
// pessoa vê no primeiro segundo.
const VAZIO: AgentConfig = { ...EMPTY_CONFIG, companyName: "Ótica Vision" };
const SEM_DOCS: KnowledgeDoc[] = [];

function ehPasso(v: string | undefined): v is PassoMontagem {
  return PASSOS_MONTAGEM.some((p) => p.key === v);
}

export default async function DesignMontagemPage({
  searchParams,
}: {
  // Next 16: os parâmetros de busca chegam como Promise.
  searchParams: Promise<{ passo?: string; conectado?: string; avisos?: string; horario?: string }>;
}) {
  const { passo, conectado, avisos, horario } = await searchParams;
  // `?horario=1` abre com o horário conferido, a outra metade do que libera o Ativar.
  const config: AgentConfig = horario === "1" ? { ...VAZIO, hoursConfirmed: true } : VAZIO;
  // `?avisos=1` abre com o destino dos avisos já salvo (um número de mentira),
  // que é o que libera o Ativar junto com a conexão (29/09/2026).
  const destinoAvisos = avisos === "1" ? "5511912345678@s.whatsapp.net" : null;
  // O padrão é o PRIMEIRO passo, que desde 24/09/2026 é "quem" (a ordem foi
  // invertida: conectar virou o último).
  const inicial: PassoMontagem = ehPasso(passo) ? passo : "quem";
  // `?conectado=1` abre o passo 4 já conectado (o Continuar liberado). O passo
  // 5 só existe conectado, então `?passo=avisos` também abre assim. Sem banco
  // não existe polling que diga isso.
  const jaConectado = conectado === "1" || passo === "avisos";

  return (
    <div className="bg-canvas">
      <MontagemWizard
        // A chave remonta o assistente ao trocar de passo pelos links abaixo:
        // o passo inicial é lido uma vez só, no primeiro render.
        key={`${passo ?? "abertura"}-${jaConectado}-${destinoAvisos}-${horario}`}
        clientId="preview"
        clientName="Ótica Vision"
        // Sem instância: o passo de conectar mostra o convite a gerar o código
        // em vez de ficar consultando o status de uma conexão que não existe.
        hasInstance={false}
        conectadoInicial={jaConectado}
        initialConfig={config}
        agentConfigUpdatedAt={null}
        initialNotifyJid={destinoAvisos}
        prefillCompanyName="Ótica Vision"
        knowledgeDocs={SEM_DOCS}
        knowledgeKeyConfigured
        stageNames={{ aguardando_humano: "Aguardando atendimento" }}
        passoDoServidor="quem"
        agendaInicial={{ config: AGENDA_PADRAO, servicos: [] }}
        passoInicial={inicial}
        // Sem `?passo=` o preview abre como uma conta nova: na abertura.
        aberturaInicial={!ehPasso(passo)}
        preview
      />

      {/* Barra de navegação do PREVIEW, fora do assistente. Não faz parte da
          tela real. */}
      <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-6 sm:px-6">
        <span className="text-rotulo uppercase text-ink-3">Abrir o passo</span>
        <Link
          href="/design/montagem"
          className={`text-legenda ${!ehPasso(passo) ? "font-semibold text-brand-ink" : "text-ink-2"
            }`}
        >
          0. Abertura
        </Link>
        {PASSOS_MONTAGEM.map((p, i) => (
          <Link
            key={p.key}
            href={`/design/montagem?passo=${p.key}`}
            className={`text-legenda ${p.key === inicial ? "font-semibold text-brand-ink" : "text-ink-2"
              }`}
          >
            {i + 1}. {p.titulo}
          </Link>
        ))}
        <Link
          href="/design/montagem?passo=conectar&conectado=1"
          className={`text-legenda ${jaConectado && passo === "conectar" ? "font-semibold text-brand-ink" : "text-ink-2"
            }`}
        >
          4b. Já conectado
        </Link>
      </div>
    </div>
  );
}
