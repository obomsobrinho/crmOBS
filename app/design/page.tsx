import NavRail from "@/components/NavRail";
import { VazioDaConversa } from "@/features/conversas/components/SemConversaAberta";
import ContactSidebar from "@/features/conversas/components/ContactSidebar";
import { Card } from "@/components/ui/card";
import ConversationView from "@/features/conversas/components/ConversationView";
import type { Member } from "@/lib/team";
import type { ChatRow, InboxItem } from "@/lib/types";
import type { ArquivoDoContato } from "@/lib/arquivos";
import { JANELA_PADRAO } from "@/lib/inbox";
import { PAGINA_INBOX, inicioDaJanela, type ItemLista } from "@/lib/inbox-lista";
import { fonteDaMemoria } from "@/features/conversas/api/fonte";
import { agoraMs } from "@/lib/periodo";
import { ProvedorDeDados } from "@/lib/query/provedor";
import { diaIsoSP } from "@/lib/fuso";

// Página de PREVIEW de design (só em desenvolvimento — bloqueada em produção
// pelo proxy). Renderiza os componentes reais com dados fake, sem exigir login,
// para inspeção visual (Playwright) da UI e dos temas.
export const dynamic = "force-dynamic";

const T = (h: number, m: number, day = 28) =>
  new Date(2026, 6, day, h, m).toISOString();

function row(p: Partial<ChatRow> & { id: number }): ChatRow {
  return {
    phone: "553584774753@s.whatsapp.net",
    nomewpp: null,
    user_message: null,
    bot_message: null,
    message_type: null,
    active: null,
    created_at: T(11, 0),
    ...p,
  };
}

const OPEN: ChatRow[] = [
  row({ id: 1, nomewpp: "Franck Antonny", user_message: "Olá", created_at: T(11, 48, 27) }),
  row({ id: 2, user_message: "Novo teste", created_at: T(11, 55, 27) }),
  row({ id: 3, bot_message: "Não consegui entender direito, pode repetir? | Se preferir, me manda um áudio.", message_type: "text", created_at: T(11, 55) }),
  row({ id: 4, user_message: "vi aqui que o horário de quinta não está disponível, pode ser na sexta?", created_at: T(17, 18) }),
  row({ id: 5, bot_message: "vi aqui que o horário de quinta não está disponível, pode ser na sexta-feira?", message_type: "manual", created_at: T(17, 18) }),
  row({ id: 6, user_message: "Ok, pode ser na sexta à tarde", created_at: T(17, 19) }),
  row({ id: 7, bot_message: "excelente, combinado!", message_type: "text", created_at: T(17, 19) }),
  row({ id: 8, bot_message: "excelente, combinado!", message_type: "manual", created_at: T(17, 19) }),
];

function mensagensLongas(n: number): ChatRow[] {
  const base = new Date(2026, 6, 20, 8, 0).getTime();
  return Array.from({ length: n }, (_, i) => {
    const texto = `Mensagem de teste ${i + 1}. ${"Texto para dar altura ao balão. ".repeat(1 + ((i * 7) % 5))}`;
    const created_at = new Date(base + i * 60_000).toISOString();
    return i % 2 === 0
      ? row({ id: 1000 + i, nomewpp: "Franck Antonny", user_message: texto, created_at })
      : row({ id: 1000 + i, bot_message: texto, message_type: "text", created_at });
  });
}

const ME = "00000000-0000-0000-0000-000000000001";
const MEMBERS: Member[] = [
  { userId: ME, email: "ana@obm.com", role: "dono" },
  { userId: "u2", email: "carlos@obm.com", role: "atendente" },
];

// ⚠️ AS DATAS DA LISTA SÃO RELATIVAS A AGORA desde 19/09/2026, e as da CONVERSA
// continuam fixas em julho. Não é inconsistência: a lista passou a ter recorte de
// tempo (Hoje / 7 dias / Tudo, padrão Hoje), e com data fixa o preview abriria
// permanentemente vazio, que é o oposto de um preview. A conversa aberta não tem
// recorte nenhum, então as marcações de dia dela podem continuar fixas.
const AGORA = Date.now();
const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;

/**
 * Meia-noite de HOJE em America/Sao_Paulo.
 *
 * ⚠️ Ancorar no DIA CIVIL, e não em "x horas atrás", não é preciosismo: a janela
 * da lista compara dia civil de São Paulo, então "duas horas atrás" cai em ONTEM
 * se o preview for aberto (ou o teste rodar) às 01h. O fuso é fixo em -03:00
 * desde que o Brasil acabou com o horário de verão, em 2019.
 */
const MEIA_NOITE = Date.parse(
  `${diaIsoSP(AGORA)}T00:00:00-03:00`
);
/**
 * Hoje, às `h` horas de São Paulo, nunca depois de agora: o `Math.min` evita o
 * preview aberto de manhã mostrar mensagem das 21h, que ainda não aconteceu.
 */
const HOJE = (h: number) =>
  new Date(Math.min(MEIA_NOITE + h * HORA, AGORA)).toISOString();
/** `d` dias atrás, ao meio-dia de São Paulo. */
const DIAS_ATRAS = (d: number) =>
  new Date(MEIA_NOITE - d * DIA + 12 * HORA).toISOString();

// Handoff em aberto, e ele é de ONTEM de propósito: é o único jeito de o preview
// mostrar a regra que mais importa do recorte de tempo, que é "quem espera por
// você nunca some pelo filtro". Esta conversa aparece mesmo em "Hoje".
const ESPERANDO_DESDE_ONTEM = DIAS_ATRAS(1);

const LIST: InboxItem[] = [
  { phone: "553584774753@s.whatsapp.net", name: "Franck Antonny", lastPreview: "Não consegui entender direito…", lastFrom: "out", lastMessageAt: HOJE(11.9), unread: 0, assignedUserId: ME, stage: null, handoffAt: null },
  // Handoff aberto e ninguém respondeu ainda: é o caso de "Precisa de você".
  { phone: "553384266039@s.whatsapp.net", name: null, lastPreview: "Blz", lastFrom: "in", lastMessageAt: ESPERANDO_DESDE_ONTEM, unread: 2, assignedUserId: null, stage: null, handoffAt: ESPERANDO_DESDE_ONTEM },
  { phone: "553391589932@s.whatsapp.net", name: null, lastPreview: "ou usa esse sistema na sua…", lastFrom: "out", lastMessageAt: HOJE(21.5), unread: 0, assignedUserId: "u2", stage: null, handoffAt: null },
  { phone: "553384339086@s.whatsapp.net", name: null, lastPreview: "Olá, vim pelo qr code!", lastFrom: "in", lastMessageAt: HOJE(17.3), unread: 1, assignedUserId: null, stage: null, handoffAt: null },
  // Fora de "Hoje" e dentro de "7 dias": é ela que prova que o recorte recorta.
  { phone: "553384486180@s.whatsapp.net", name: null, lastPreview: "Por exemplo: advocacia, sa…", lastFrom: "out", lastMessageAt: DIAS_ATRAS(3), unread: 0, assignedUserId: null, stage: null, handoffAt: null },
  // Fora dos dois: só aparece em "Tudo".
  { phone: "553399412233@s.whatsapp.net", name: null, lastPreview: "Obrigado, era só isso mesmo", lastFrom: "in", lastMessageAt: DIAS_ATRAS(20), unread: 0, assignedUserId: null, stage: null, handoffAt: null },
];

// Imagens do preview do bloco Arquivos: quadros lisos em SVG, sem foto de ninguém.
const quadro = (cor: string, rotulo: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="${cor}"/><text x="240" y="190" font-family="sans-serif" font-size="28" fill="#ffffff" text-anchor="middle">${rotulo}</text></svg>`
  )}`;

// Três imagens, um vídeo (sem arquivo de verdade: a miniatura fica lisa com o
// botão de tocar), um PDF (com prévia) e um .docx (sem prévia: só abrir e baixar).
const ARQUIVOS_PREVIEW: ArquivoDoContato[] = [
  { id: 906, caminho: "/design/video-exemplo.mp4", tipo: "video", nome: null, criadoEm: HOJE(11.7) },
  { id: 905, caminho: "/design/documento-exemplo.pdf", tipo: "document", nome: "comprovante-pix.pdf", criadoEm: HOJE(11.6) },
  { id: 904, caminho: quadro("#5b7bd5", "Foto 3"), tipo: "image", nome: null, criadoEm: HOJE(11.5) },
  { id: 903, caminho: quadro("#3d9a7a", "Foto 2"), tipo: "image", nome: null, criadoEm: HOJE(11.4) },
  { id: 902, caminho: "/design/proposta-exemplo.txt", tipo: "document", nome: "proposta-assinada.docx", criadoEm: DIAS_ATRAS(1) },
  { id: 901, caminho: quadro("#b36b3c", "Foto 1"), tipo: "image", nome: null, criadoEm: DIAS_ATRAS(1) },
];

export default async function DesignPreview({
  searchParams,
}: {
  searchParams: Promise<{ entendimento?: string; lista?: string; handoff?: string; mensagens?: string; paginada?: string; arquivos?: string; atende?: string; campanha?: string }>;
}) {
  // ⚠️ DOIS ESTADOS DA FAIXA "O cliente quer", e o preview mostra os dois
  // (21/09/2026). Desde que ela some quando a IA ainda não entendeu nada, o
  // estado ausente é tão parte do desenho quanto o presente, e sem uma porta
  // para ele não há como conferir nenhum dos dois: o preview não tem banco.
  // `?entendimento=nao` abre a conversa sem qualificação nenhuma.
  const { entendimento, lista, handoff, mensagens, paginada, arquivos, atende, campanha } = await searchParams;
  // `?atende=ninguem` (23/12/2026): IA pausada e ninguém assumiu, a faixa com as duas saídas.
  const ninguem = atende === "ninguem";
  // `?arquivos=nenhum` (27/10/2026): a ficha sem imagem nem documento.
  const arquivosPreview = arquivos === "nenhum" ? [] : ARQUIVOS_PREVIEW;
  // `?mensagens=N` (05/10/2026): conversa longa, para medir a rolagem (a barra
  // da conversa saltava com a roda do mouse). Mensagens de tamanhos variados,
  // minuto a minuto, antes das fixas.
  const extras = Math.min(Math.max(Number(mensagens) || 0, 0), 500);
  // Abre com as 30 mais recentes, como a rota real; as anteriores o teste serve
  // pela rede (a pagina de /design nao tem banco).
  // Sem `?paginada=1` abre tudo de uma vez (nao ha banco para buscar as antigas).
  const linhasConversa = extras
    ? [...(paginada ? mensagensLongas(extras).slice(-30) : mensagensLongas(extras)), ...OPEN]
    : OPEN;
  // `?handoff=aberto|resolvido` (27/09/2026): a FILA de pedidos de ajuda. Aberto
  // são dois pedidos (a caixa de escrita em modo pedido, "1 de 2"); resolvido
  // são os dois fechados, como linhas de histórico na conversa.
  const handoffsPreview =
    handoff === "aberto"
      ? [
          { id: 1, openedAt: HOJE(11.95), summary: "Cliente quer falar com o dono sobre o valor do plano anual", instruction: null, closedAt: null, solucao: null },
          { id: 2, openedAt: HOJE(12.0), summary: "Quer saber se dá para parcelar no cartão", instruction: null, closedAt: null, solucao: null },
        ]
      : handoff === "resolvido"
        ? [
            { id: 1, openedAt: HOJE(11.95), summary: "Cliente quer falar com o dono sobre o valor do plano anual", instruction: "O plano anual sai por R$ 1.800. Pode passar o valor.", closedAt: HOJE(12.05), solucao: "orientou_ia" as const },
            { id: 2, openedAt: HOJE(12.0), summary: "Quer saber se dá para parcelar no cartão", instruction: null, closedAt: HOJE(12.1), solucao: "time_resolveu" as const },
          ]
        : undefined;
  // `?lista=1` abre SEM conversa (a tela de /inbox), que no celular é outra
  // tela: só a lista (plano do mobile, fase 1).
  const soLista = lista === "1";
  const semEntendimento = entendimento === "nao";
  const items = LIST;
  // Os TRÊS estados de "quem atende" (`quemAtende`, lib/crm), porque o indicador
  // no avatar depende deles e um mock com um estado só não prova nada:
  //
  // 1. pausada COM responsável -> pessoa atendendo, mostrada pelo avatar do
  //    responsável. É a conversa atribuída à pessoa logada: você assumiu, a IA saiu.
  // 2. pausada SEM responsável -> ninguém atende, e aí sim é alerta. É o estado
  //    dos contatos que ficaram travados pelo handoff antigo.
  // 3. não pausada -> a IA atende (todas as outras).
  const initialIa: Record<string, string | null> = {
    "553584774753@s.whatsapp.net": "pause",
    "553384339086@s.whatsapp.net": "pause",
  };
  // A lista paginada (01/10/2026) roda aqui sobre a memória, com a MESMA regra
  // do banco (`fonteDaMemoria`). A primeira página sai do servidor, como na rota.
  const todos: ItemLista[] = items.map((it, i) => ({
    ...it,
    id: i + 1,
    grupo: 0,
    ia: initialIa[it.phone] ?? null,
    resumo: it.handoffAt ? "Cliente quer falar com o dono sobre o valor do plano anual" : null,
    trecho: null,
  }));
  const previewMensagens = [
    { phone: "553584774753@s.whatsapp.net", texto: "Vocês parcelam o plano anual no cartão?" },
  ];
  const fontePreview = fonteDaMemoria(todos, previewMensagens);
  const paramsPreview = {
    inicio: inicioDaJanela(JANELA_PADRAO, agoraMs()),
    filtro: "all" as const,
    busca: "",
    eu: ME,
    fora: [],
  };
  const [paginaPreview, contagensPreview] = await Promise.all([
    fontePreview.pagina(paramsPreview, null),
    fontePreview.contagens(paramsPreview),
  ]);

  return (
    <ProvedorDeDados identidade="design-conversas">
    <div className="flex h-dvh flex-col bg-canvas md:flex-row md:gap-3 md:p-3">
      {/* Com conversa aberta o preview finge estar em /inbox/[id]: é o que
          esconde a barra de abas no celular, como na rota real. */}
      <NavRail
        clientName="O Bom Sobrinho"
        activeHref={soLista ? "/inbox" : "/inbox/preview"}
        role="dono"
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Card variant="pagina" data-tela="conversas" className="flex min-h-0 flex-1 overflow-hidden">
          <ContactSidebar
            previewEquipe={MEMBERS}
            inicial={{
              itens: paginaPreview,
              contagens: contagensPreview,
              temMais: paginaPreview.length === PAGINA_INBOX,
            }}
            previewTodos={todos}
            previewMensagens={previewMensagens}
            activePhone={soLista ? undefined : "553584774753@s.whatsapp.net"}
            myUserId={ME}
          />
          <main className="flex min-w-0 flex-1 overflow-hidden max-md:has-[[data-inbox-vazio]]:hidden">
            {soLista ? (
              <VazioDaConversa itens={todos} esperando={contagensPreview.esperando} />
            ) : (
            <ConversationView
              phone="553584774753@s.whatsapp.net"
              name="Franck Antonny"
              // ⚠️ "pause", e não "ativa". Esta conversa está atribuída (o mock
              // manda `assignedUserId={ME}`), e desde 19/09/2026 IA e pessoa não
              // coexistem: atribuir pausa a IA, religar a IA larga o
              // responsável. Com "ativa" o preview mostrava um estado que o
              // produto não produz mais, e ainda discordava da própria lista ao
              // lado, que já pintava este contato como "Você assumiu · IA
              // pausada" (ver `initialIa` acima).
              atendimentoIa="pause"
              initialRows={linhasConversa}
              // `?campanha=1`: o que uma campanha mandou, antes da primeira mensagem do contato.
              campanhas={campanha ? [{ campanha_id: "c1", enviado_em: T(9, 0, 28), texto: "Bom dia, Clínica Exemplo! Tudo bem?\n\nQueria falar com quem cuida do WhatsApp aí. É com você?" }] : undefined}
              temAntigas={!!paginada && extras > 30}
              firstMessageAt={T(9, 0, 20)}
              messageCount={68}
              assignedUserId={ninguem ? null : ME}
              members={MEMBERS}
              myUserId={ME}
              conversationId={1}
              pendingInstruction={null}
              handoffsPreview={handoffsPreview}
              clientId="00000000-0000-0000-0000-0000000000cc"
              displayName={null}
              customFields={{ Origem: "QR Code", Interesse: "Plano anual" }}
                contactExists
                // ⚠️ Desde 21/09/2026 a faixa "O cliente quer" SOME quando não há
                // entendimento, e o preview não tem banco: sem isto ele mostraria
                // só o estado vazio, que é justamente o menos interessante de
                // conferir. O texto imita o que a IA grava de verdade em
                // `conversation_qualifications.summary`.
                arquivosPreview={arquivosPreview}
                qualificacaoPreview={
                  semEntendimento
                    ? undefined
                    : {
                        action: "agendar",
                        summary: "Remarcar de quinta para sexta à tarde",
                        preferenciaHorario: "sexta à tarde",
                        createdAt: HOJE(11.9),
                      }
                }
              />
            )}
          </main>
        </Card>
      </div>
    </div>
    </ProvedorDeDados>
  );
}
