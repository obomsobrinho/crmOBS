import NavRail from "@/components/NavRail";
import AgentConfigForm from "@/components/AgentConfigForm";
import { Card } from "@/components/ui/card";
import { EMPTY_CONFIG, type AgentConfig } from "@/lib/agent-prompt";
import type { KnowledgeDoc } from "@/lib/crm";
import ListaDeAgentes from "@/components/agente/ListaDeAgentes";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import type { AgenteDaLista } from "@/lib/agentes";
import type { MidiaDaTela } from "@/lib/midias";

// Vários agentes (27/11/2026): `?agentes=lista` mostra a lista de /agente das empresas do
// dono do produto; `?agentes=extra` o formulário de um agente extra (sem conexão e avisos,
// com a chave e "Pode marcar na agenda" dele). Dados falsos, nada é gravado.
const AGENTES: AgenteDaLista[] = [
  { id: "a-padrao", nome: "Tony", padrao: true, ativo: true, podeAgendar: null, publicadoEm: "2026-11-24T17:12:00.000Z", campanhas: [], criadoEm: "2026-10-17T12:00:00.000Z" },
  { id: "a-chale", nome: "Site para chalé", padrao: false, ativo: true, podeAgendar: false, publicadoEm: "2026-11-27T19:40:00.000Z", campanhas: ["Chalés do Caparaó (rodando)"], criadoEm: "2026-11-27T12:00:00.000Z" },
  { id: "a-reativa", nome: "Reativação", padrao: false, ativo: false, podeAgendar: true, publicadoEm: null, campanhas: [], criadoEm: "2026-11-27T13:00:00.000Z" },
];

// Documentos e mídias por agente (01/12/2026): `?acesso=1` mostra "quem pode usar" em cada
// documento e o bloco "Mídias para enviar" (só nas empresas do dono do produto); `&midias=0`
// sem nenhuma mídia. Funciona no guiado, no avançado e no extra.
const AGENTES_PARA_ESCOLHER = AGENTES.map((a) => ({ id: a.id, nome: a.nome, padrao: a.padrao }));
const MIDIAS: MidiaDaTela[] = [
  {
    id: 1,
    chave: "video_como_funciona",
    tipo: "video",
    nomeArquivo: "",
    descricao: "Vídeo de 1 minuto mostrando o agente atendendo no WhatsApp.",
    quandoEnviar: "Quando perguntarem como funciona.",
    legenda: "",
    ativo: true,
    acesso: { todos: false, agentes: ["a-padrao"] },
  },
  {
    id: 2,
    chave: "planos_e_valores",
    tipo: "document",
    nomeArquivo: "Planos e valores.pdf",
    descricao: "PDF com os três planos de site para chalés e o valor de cada um.",
    quandoEnviar: "Quando a pessoa perguntar os planos ou quanto custa.",
    legenda: "Os planos do site para o seu chalé.",
    ativo: true,
    acesso: { todos: false, agentes: ["a-chale"] },
  },
  {
    id: 3,
    chave: "foto_fachada",
    tipo: "image",
    nomeArquivo: "",
    descricao: "Foto da fachada da loja.",
    quandoEnviar: "Quando pedirem o endereço ou como chegar.",
    legenda: "",
    ativo: false,
    acesso: { todos: true },
  },
];

// Preview de design do construtor do agente (dev-only, liberado pelo proxy).
// Renderiza o form real com um AgentConfig mock, sem banco e sem login.
export const dynamic = "force-dynamic";

const MOCK: AgentConfig = {
  ...EMPTY_CONFIG,
  companyName: "Ótica Vision",
  companyWhat:
    "é uma ótica no centro da cidade, com exame de vista gratuito e armações de várias marcas.",
  companyAddress: "Rua das Flores, 120 - Centro",
  companySite: "https://oticavision.com.br",
  hoursNote: "fechado em feriados",
  // Conta já configurada: o horário foi conferido (`hoursConfirmed`, 23/10/2026).
  hoursConfirmed: true,
  agentName: "Alê",
  agentRole: "atendente",
  tone: "amigavel",
  goals: ["duvidas", "qualificar", "agendar"],
  dontDo: ["Nunca prometer prazo de entrega", "Não dar desconto por conta própria"],
  escalateWhen: ["Quando pedirem receita médica"],
  handoffNotice: "Vou verificar isso com a equipe e já te confirmo por aqui.",
  details:
    "Fazemos exame de vista gratuito com hora marcada. Trabalhamos com as marcas Ray-Ban, Oakley e Chilli Beans. Lentes multifocais têm garantia de 1 ano. Promoção do mês: 2ª armação com 40% de desconto.",
};

// Base de conhecimento mock: 4 documentos, para o bloco compacto mostrar 3 mais
// o "Ver todos (4)". Um em processamento, porque é o estado que explica a frase
// "entra no ar quando termina de processar".
const DOCS: KnowledgeDoc[] = [
  {
    id: "d1",
    title: "tabela-de-precos.pdf",
    status: "ready",
    chunkCount: 12,
    byteSize: 184_320,
    error: null,
    createdAt: "2026-08-20T14:02:00.000Z",
  },
  {
    id: "d2",
    title: "perguntas-frequentes.docx",
    status: "ready",
    chunkCount: 8,
    byteSize: 41_984,
    error: null,
    createdAt: "2026-08-19T10:40:00.000Z",
  },
  {
    id: "d3",
    title: "contrato-padrao.pdf",
    status: "processing",
    chunkCount: 0,
    byteSize: 512_000,
    error: null,
    createdAt: "2026-08-18T09:15:00.000Z",
  },
  {
    id: "d4",
    title: "catalogo-armacoes.xlsx",
    status: "ready",
    chunkCount: 31,
    byteSize: 96_256,
    error: null,
    createdAt: "2026-08-15T16:28:00.000Z",
  },
];

// Regras salvas pelo time (P1 item 5): a lista que o /agente revisa e apaga.
// Só com `?regras=1`: o mock guiado está a ~100 caracteres do aviso de tamanho
// (13.600), e o teste do aviso (ajustes.design) usa a tela padrão.
const REGRAS = [
  "Frete grátis nas compras acima de R$ 200.",
  "Aos sábados, a entrega é só até as 13h.",
];

// Prompt escrito à mão para `?modo=avancado` (a lista de regras mora embaixo dele).
const PROMPT_AVANCADO = [
  "### IDENTIDADE",
  "Você é a Alê, atendente da Ótica Vision no WhatsApp.",
  "",
  "### A EMPRESA",
  "Ótica no centro da cidade, com exame de vista gratuito e armações de várias marcas.",
].join("\n");

export default async function DesignAgentePage({
  searchParams,
}: {
  // Next 16: os parâmetros de busca chegam como Promise.
  searchParams: Promise<{ estado?: string; modo?: string; regras?: string; agentes?: string; acesso?: string; midias?: string }>;
}) {
  // `?estado=montagem` mostra a tela para quem AINDA NÃO publicou. Esse estado
  // ficou raro depois que a montagem virou rota própria (só chega aqui quem
  // digita `/agente` antes de ativar, tipicamente para entrar no modo avançado),
  // mas é justamente por ser raro que ele precisa de preview: é o único lugar
  // onde o rodapé promete o contrário do de sempre.
  const { estado, modo, regras, agentes, acesso, midias } = await searchParams;
  const comAcesso = acesso === "1";
  const docs: KnowledgeDoc[] = comAcesso
    ? DOCS.map((d) => (d.id === "d1" ? { ...d, acesso: { todos: false, agentes: ["a-chale"] } } : { ...d, acesso: { todos: true } }))
    : DOCS;
  if (agentes === "lista") {
    return (
      <div className="flex h-dvh flex-col bg-canvas md:flex-row md:gap-3 md:p-3">
        <NavRail clientName="OBS" activeHref="/agente" role="dono" />
        <Card variant="pagina" className="flex min-h-0 min-w-0 flex-1 flex-col">
          <AreaRolavel className="min-h-0 flex-1 px-6 py-6 max-md:px-4 max-md:pt-2">
            <ListaDeAgentes clientId="preview" inicial={AGENTES} temMaisInicial={false} preview />
          </AreaRolavel>
        </Card>
      </div>
    );
  }
  const extra = agentes === "extra";
  const avancado = modo === "avancado";
  const jaPublicou = estado !== "montagem";

  return (
    <div className="flex h-dvh flex-col bg-canvas md:flex-row md:gap-3 md:p-3">
      <NavRail clientName="Ótica Vision" activeHref="/agente" role="dono" />
      {/* overflow-y-auto como na tela real: a rolagem é do cartão, uma só. E
          `px-6 pt-6` como lá, pelo mesmo motivo: o rodapé é sticky e `bottom: 0`
          cola no fim da content box, então padding embaixo deixa conteúdo
          aparecendo por baixo da faixa. */}
      <Card
        variant="pagina"
        className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pt-6 max-md:px-4 max-md:pt-2"
      >
        <AgentConfigForm
          clientId="preview"
          key={`${modo}-${regras}-${agentes}-${acesso}-${midias}`}
          initialMode={avancado ? "avancado" : "guiado"}
          initialConfig={MOCK}
          initialPersona={avancado ? PROMPT_AVANCADO : null}
          initialRegrasSalvas={regras === "1" ? REGRAS : []}
          hasManualPersona={false}
          initialNotifyJid="120363000000000001@g.us"
          stageNames={{ aguardando_humano: "Aguardando atendimento" }}
          knowledgeDocs={docs}
          knowledgeKeyConfigured
          agentEnabled={jaPublicou}
          // Por padrão, o modo EDIÇÃO (agente já no ar), que é o estado da maior
          // parte da vida da conta. A montagem tem preview próprio em
          // /design/montagem, porque virou outra ROTA do produto.
          jaPublicou={jaPublicou}
          blockers={jaPublicou ? [] : ["configurar o agente"]}
          temInstancia
          estadoWhatsAppForcado="open"
          preview
          agente={extra ? { id: "a-chale", nome: "Site para chalé", ativo: true, podeAgendar: false } : undefined}
          lista={extra ? { nome: "Site para chalé", outros: [AGENTES[0], AGENTES[2]] } : undefined}
          acessoPorAgente={comAcesso ? { agentes: AGENTES_PARA_ESCOLHER, midias: midias === "0" ? [] : MIDIAS } : undefined}
        />
      </Card>
    </div>
  );
}
