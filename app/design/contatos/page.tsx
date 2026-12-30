import NavRail from "@/components/NavRail";
import BannerLimiteIa from "@/components/BannerLimiteIa";
import FichaDeMemoria from "./FichaDeMemoria";
import ListaClientes from "@/features/contatos/components/ListaClientes";
import { Card } from "@/components/ui/card";
import { fonteDaMemoriaFinanceiro } from "@/features/financeiro/api/memoria";
import { diaIsoSP, inicioDoDiaSP } from "@/lib/fuso";
import { agoraMs } from "@/lib/periodo";
import { ProvedorDeDados } from "@/lib/query/provedor";
import { diasSemContato, montarClientes, type ContatoClienteRow, type ConversaClienteRow, type TagClienteRow } from "@/lib/clientes";

// Preview da tela de CONTATOS (dev-only, liberado pelo proxy). Sem banco.
// `?cenario=historico|nova|vazia` troca a conta; `?sel={id}` abre uma ficha
// (without `sel` the list has the whole width); `&superficie=conversa` shows the stacked card.
// `?ia=parada` mostra a faixa do teto de IA do mês (P1 item 6), como no app.
// Timeline of the open contact: `?vazio=1`, `?pior=1`, `?muitos=1`, `?leitura=1`, `?papel=atendente`,
// `?empresa=advocacia`, `?falha=leitura:linhaDoTempo` (or `pagina:linhaDoTempo`).
export const dynamic = "force-dynamic";

const D = 86_400_000;

export default async function DesignContatosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  const { cenario = "historico", sel, ia } = query;
  const opcoes = {
    empresa: query.empresa === "advocacia" ? ("advocacia" as const) : ("clinica" as const),
    vazio: query.vazio === "1",
    pior: query.pior === "1",
    muitos: query.muitos === "1",
    leitura: query.leitura === "1",
    dono: query.papel !== "atendente",
    falha: query.falha,
    empilhada: query.superficie === "conversa",
  };
  const agora = agoraMs();
  const iso = (ms: number) => new Date(agora - ms).toISOString();
  // Os contatos de minutos atrás continuam no dia de hoje logo depois da meia-noite, na mesma ordem.
  const MINUTOS_ATRAS = 0.0104;
  const parteDeHoje = Math.min(1, (agora - inicioDoDiaSP(diaIsoSP(agora))) / (MINUTOS_ATRAS * D));
  const atras = (dias: number) => iso(dias * D * (dias < MINUTOS_ATRAS ? parteDeHoje : 1));

  const c = (
    id: number,
    telefone: string,
    nome: string | null,
    extra: Partial<ContatoClienteRow> = {}
  ): ContatoClienteRow => ({
    id,
    telefone,
    nomewpp: null,
    display_name: nome,
    atendimento_ia: "ativa",
    custom_fields: {},
    email: null,
    birth_date: null,
    created_at: iso(90 * D),
    ...extra,
  });

  const todos: ContatoClienteRow[] = [
    c(1, "5535984774753", "Franck Antonny", { custom_fields: { Origem: "QR Code", Interesse: "Plano anual" } }),
    c(2, "5511981234402", "Marina Souza", { email: "marina.souza@gmail.com", birth_date: "1988-03-14", custom_fields: { Empresa: "Souza Advocacia" }, foto_path: "preview/fotos/2-abc123.jpg" }),
    c(3, "553384266039", null, { atendimento_ia: "pause" }),
    c(4, "5531998127731", "João Pereira", { custom_fields: { Origem: "Instagram" } }),
    c(5, "5541993341200", "Pedro Albuquerque", { email: "pedro@albuquerque.com.br" }),
    c(6, "5519988773321", "Helena Castro", { email: "helena@castro.com.br", birth_date: "1975-11-02" }),
    c(7, "5535991013382", null, { nomewpp: "Loja do Zé" }),
    c(8, "5562981402276", "Rafael Nogueira"),
    c(9, "5585997210034", "Juliana Farias", { birth_date: "1992-07-23", email: "ju.farias@hotmail.com" }),
    c(10, "5535984021177", "Antônio Silva"),
    c(11, "5511973026650", "Fernanda Dias"),
    c(12, "5521960147788", null),
    c(13, "5521977452010", "Beatriz Lima", { custom_fields: { Interesse: "Plano anual" } }),
    c(14, "5547991875502", "Lucas Tavares"),
    c(15, "553532210090", null, { nomewpp: "Ótica Central" }),
    c(16, "5511966200187", "Carlos Mendes", { email: "carlos.mendes@outlook.com" }),
    // Nunca escreveu (cadastrado à mão, fatia B). NÃO é frio, é outro estado.
    c(17, "5511955118890", "Ana Clara Ribeiro", { email: "anaclara.r@gmail.com" }),
  ];
  const ultimos = [0.005, 2, 0.01, 3, 5, 8, 10, 1, 25, 40, 70, 75, 100, 120, 135, 150];
  const conversas: ConversaClienteRow[] = todos.filter((t) => t.id !== 17).map((t, i) => ({
    id: 100 + t.id,
    phone: t.telefone,
    last_message_at: atras(ultimos[i]),
    assigned_user_id: t.id === 3 ? "u1" : null,
  }));
  const tags: TagClienteRow[] = [
    { conversation_id: 101, tags: { name: "Plano anual", color: "purple" } },
    { conversation_id: 102, tags: { name: "Fechado", color: "green" } },
    { conversation_id: 102, tags: { name: "Indicação", color: "blue" } },
    { conversation_id: 104, tags: { name: "Qualificado", color: "purple" } },
    { conversation_id: 105, tags: { name: "Orçamento", color: "amber" } },
    { conversation_id: 106, tags: { name: "Fechado", color: "green" } },
  ];

  const contatos = cenario === "vazia" ? [] : cenario === "nova" ? todos.filter((t) => [1, 3, 8].includes(t.id)) : todos;
  // Everyone has the example's money in the card, less these, who were never charged.
  const semCobranca = new Set([3, 4, 7, 8, 10, 12]);
  const deve = async (phone: string) =>
    (
      await fonteDaMemoriaFinanceiro({ ...opcoes, agora, telefoneDoContato: phone, historico: true }).abertos([phone])
    )[phone];
  const itens = await Promise.all(
    montarClientes(contatos, conversas, tags, null).map(async (i) => ({ ...i, deve: semCobranca.has(i.id) ? undefined : await deve(i.phone) }))
  );
  // A lista lê pelo cache sobre a memória (a mesma fonte de busca e filtro que o
  // banco espelha), como a página de verdade lê do banco (passo 3b).
  const aberto = contatos.find((t) => t.id === Number(sel)) ?? null;
  const base = `/design/contatos?cenario=${cenario}&sel={id}`;

  return (
    <div className="flex h-dvh flex-col bg-canvas md:flex-row md:gap-3 md:p-3">
      <NavRail clientName="O Bom Sobrinho" activeHref="/contatos" role="dono" />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col md:gap-3">
      {ia === "parada" && <BannerLimiteIa />}
      <div className="flex min-h-0 min-w-0 flex-1 md:gap-3">
        <ProvedorDeDados identidade={`design-contatos:${cenario}`}>
          <ListaClientes previewTodos={itens} selecionadoId={aberto?.id ?? null} hrefModelo={base} simular />
        </ProvedorDeDados>
        <Card
          variant="pagina"
          className={
            "flex w-[440px] shrink-0 flex-col overflow-hidden min-[1180px]:w-[520px] max-lg:w-full max-lg:flex-1 " +
            (aberto ? "" : "hidden")
          }
        >
          {aberto ? (
            <FichaDeMemoria
              agora={agora}
              key={aberto.id}
              contatoId={0}
              name={aberto.display_name ?? aberto.nomewpp}
              phone={aberto.telefone}
              firstMessageAt={aberto.id === 17 ? null : iso(60 * D)}
              messageCount={aberto.id === 17 ? 0 : aberto.id * 3 + 2}
              members={[]}
              myUserId=""
              conversationId={aberto.id === 17 ? null : 100 + aberto.id}
              diasSemContato={aberto.id === 17 ? null : diasSemContato(iso(ultimos[aberto.id - 1] * D), agora)}
              clientId=""
              editableName={aberto.display_name}
              customFields={aberto.custom_fields}
              email={aberto.email}
              birthDate={aberto.birth_date}
              entendimento={aberto.id === 1 ? "Quer o plano anual e prefere ser atendido na sexta à tarde." : null}
              opcoes={{ ...opcoes, vazio: opcoes.vazio || semCobranca.has(aberto.id) }}
              podeEnviar
              fechar={`/design/contatos?cenario=${cenario}`}
              fotoPath={aberto.foto_path ?? null}
            />
          ) : (
            <div data-clientes-vazio />
          )}
        </Card>
      </div>
      </div>
    </div>
  );
}
