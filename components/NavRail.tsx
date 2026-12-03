"use client";

import * as React from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import LinkNaIntencao from "@/components/LinkNaIntencao";
import { usePathname, useRouter } from "next/navigation";
import BrandMark from "./BrandMark";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { TELAS_TRAVADAS_NO_BLOQUEIO } from "@/lib/billing";
import { BRAND } from "@/lib/brand";
import {
  HandHelping,
  MessagesSquare,
  BookUser,
  Building2,
  Megaphone,
  KanbanSquare,
  LayoutDashboard,
  Bot,
  Users,
  User,
  Calendar,
  Repeat2,
  LogOut,
  ChevronRight,
  MessageSquarePlus,
  Ellipsis,
  Lock,
  type LucideIcon,
} from "lucide-react";
import dynamic from "next/dynamic";
import { createClient } from "@/lib/supabase/client";
import ThemeToggle from "./ThemeToggle";
import { grafiasDoNumeroDeAvisos } from "@/lib/avisos";
import { useContagemAoVivo } from "@/lib/use-contagem-ao-vivo";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

// O diálogo de feedback está em toda página mas só pesa quando alguém o abre (R-30).
const FeedbackDialog = dynamic(() => import("./FeedbackDialog"));

interface ItemDoMenu {
  href: string;
  label: string;
  icon: LucideIcon;
  donoOnly?: boolean;
  /** Só o dono do PRODUTO (`ADMIN_USER_IDS`): a central "Clientes". */
  adminOnly?: boolean;
  /** Só com a agenda ligada (revisão do dono, 28/10/2026). */
  soComAgenda?: boolean;
  /**
   * Ferramenta do DONO DO PRODUTO, não do CRM (revisão de 30/10/2026): vai no FIM do
   * menu, numa seção com título próprio (`BRAND.secaoDoDono`), só para admin.
   */
  doDono?: boolean;
  /** O grupo do CRM onde o item fica, com título (`BRAND.gruposDoMenu`); os do dono não têm. */
  grupo?: GrupoDoMenu;
}

type GrupoDoMenu = keyof typeof BRAND.gruposDoMenu;
const GRUPOS_DO_MENU: GrupoDoMenu[] = ["atendimento", "relacionamento", "configuracao"];

const NAV: ItemDoMenu[] = [
  // Painel PRIMEIRO (26/08/2026): é a tela que prova valor, é o que o dono
  // mostra ao cliente dele, e é onde o empresário julga o produto depois que a
  // novidade passa. A tela INICIAL, porém, depende do papel (ver app/page.tsx):
  // quem trabalha na operação abre em Conversas.
  { href: "/painel", label: "Painel", icon: LayoutDashboard, grupo: "atendimento" },
  // PEDIDOS (29/09/2026, decisão do dono): entre Painel e Conversas, com o
  // número âmbar dos pedidos de ajuda esperando. É a coisa que o produto existe
  // para não deixar esquecer, e é para onde o aviso no WhatsApp leva.
  { href: "/pedidos", label: "Pedidos", icon: HandHelping, grupo: "atendimento" },
  { href: "/inbox", label: "Conversas", icon: MessagesSquare, grupo: "atendimento" },
  // AGENDA PRÓPRIA (28/10/2026, docs/plano-agenda.md): saiu do "Em breve".
  // Entre Conversas e Contatos, para dono e atendente, SÓ com a agenda ligada.
  { href: "/agenda", label: "Agenda", icon: Calendar, soComAgenda: true, grupo: "atendimento" },
  // CLIENTES (30/09/2026, decisão do dono D4 = A): entre Conversas e Pipeline.
  // No celular fica em "Mais", porque a barra de baixo já tem Painel, Pedidos
  // e Conversas.
  { href: "/contatos", label: "Contatos", icon: BookUser, grupo: "relacionamento" },
  { href: "/pipeline", label: "Pipeline", icon: KanbanSquare, grupo: "relacionamento" },
  { href: "/agente", label: "Agente", icon: Bot, donoOnly: true, grupo: "configuracao" },
  // "Conhecimento" saiu do menu em 26/08/2026, pelo mesmo motivo do Playground:
  // a base de conhecimento virou um bloco dentro do grupo "O que ele sabe" do
  // /agente. O prompt já tratava "detalhes do negócio" e os trechos da base como
  // a MESMA fonte autorizada (seção FONTES E HONESTIDADE), e dois itens irmãos no
  // menu obrigavam o dono a adivinhar em qual tela dizer o que o agente sabe.
  // A rota `/conhecimento` CONTINUA existindo: são 50 linhas que só embrulham o
  // componente, apagar não economiza nada e quebraria link salvo.
  // "Playground" saiu do menu: a bancada de teste virou painel lateral dentro do
  // /agente, porque configurar e testar são a mesma atividade e ter duas telas
  // obrigava a SALVAR (ou seja, publicar) só para testar.
  { href: "/equipe", label: "Equipe", icon: Users, grupo: "configuracao" },
  // CLIENTES (14/10/2026, docs/plano-central-clientes.md): a central do dono do
  // PRODUTO, com as empresas que usam o CRM. O item só existe para quem está em
  // `ADMIN_USER_IDS` (decidido no servidor, `app/(app)/layout.tsx`); esconder o
  // item não é a trava, a trava é a página e as rotas (`adminDaSessao`).
  // A SEÇÃO DO DONO DO PRODUTO (revisão de 30/10/2026): Campanhas (a prospecção
  // dele) e Clientes (a central) não são do CRM. Ficam no FIM do menu, numa seção
  // com título (`BRAND.secaoDoDono`), só para `ADMIN_USER_IDS` (decidido no
  // servidor). Esconder o item não é a trava: a trava é `adminDaPagina` nas páginas
  // e `rotaDoAdmin` nas rotas.
  { href: "/campanhas", label: "Campanhas", icon: Megaphone, adminOnly: true, doDono: true },
  { href: "/clientes", label: "Clientes", icon: Building2, adminOnly: true, doDono: true },
];

// "Em breve" (26/08/2026). A Agenda saiu daqui em 28/10/2026 (agenda própria,
// item do menu acima).
//
// **Campanhas SAIU do "Em breve"** dos clientes. Manter prometia disparo em massa
// sobre conexão QR, que é o cenário de banimento que o projeto decidiu não correr.
// O item "Campanhas" acima é outra coisa: a prospecção do dono do produto, só admin.
//
// **Follow-up e não "Fluxos"**: o cliente final não pensa em fluxo, pensa em
// "falar de novo com quem sumiu". ⚠️ O nome está amarrado a uma regra: o produto
// por trás dele nasce restrito a quem JÁ conversou, nunca lista importada nem
// número frio.
const SOON = [
  { label: "Follow-up", icon: Repeat2 },
];

export default function NavRail({
  clientName,
  clientId,
  activeHref,
  role,
  ehAdmin = false,
  whatsappConnected = true,
  numeroAvisos = null,
  agendaAtiva = false,
  travadas = false,
}: {
  clientName: string;
  /**
   * Tenant do usuário, usado só pelo canal de feedback. Opcional porque as
   * telas de `/design` montam o menu sem sessão nenhuma; sem ele o diálogo
   * simula o envio em vez de estourar erro de RLS no preview.
   */
  clientId?: string;
  /** Só para o preview de design (/design): força o item ativo. */
  activeHref?: string;
  /** Papel do usuário: 'dono' | 'atendente'. Itens só-do-dono pedem 'dono'. */
  role?: string;
  /** Dono do produto (`ADMIN_USER_IDS`, decidido no servidor): mostra "Clientes". */
  ehAdmin?: boolean;
  /** Estado do canal. Hoje chega sempre `true`: consultar a Evolution a cada
      navegação ficou para uma rodada própria, então a faixa existe e está no
      lugar certo, mas ainda não mede nada. */
  whatsappConnected?: boolean;
  /** Destino dos avisos: não conta como conversa não lida (lib/avisos.ts). */
  numeroAvisos?: string | null;
  /** Agenda ligada (`clients.agenda_config.ativa`, decidido no servidor): mostra "Agenda". */
  agendaAtiva?: boolean;
  /**
   * Conta bloqueada (modo leitura): as telas de `TELAS_TRAVADAS_NO_BLOQUEIO` ganham o
   * cadeado, com o texto para o leitor de tela (o clique leva ao modal de cobrança).
   */
  travadas?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  // O menu que ESTA pessoa vê, filtrado UMA vez e dado aos dois (trilho e barra do
  // celular): item só-do-dono EXIGE `role === "dono"` (sem papel, some: toda
  // renderização, real ou de /design, passa o papel), e "Clientes" só existe para
  // o dono do produto.
  const visiveis = NAV.filter(
    (n) =>
      !(n.donoOnly && role !== "dono") && !(n.adminOnly && !ehAdmin) && !(n.soComAgenda && !agendaAtiva),
  );
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [feedbackAberto, setFeedbackAberto] = useState(false);
  // Monta na primeira abertura e fica (o chunk só baixa quando alguém pede).
  const [feedbackMontado, setFeedbackMontado] = useState(false);
  const abrirFeedback = () => {
    setFeedbackMontado(true);
    setFeedbackAberto(true);
  };

  // Restaura o menu recolhido depois de montar. Não dá para ler o localStorage
  // no estado inicial: o servidor não tem localStorage e o HTML sairia com um
  // menu e o cliente com outro. A regra do lint mira renderização em cascata;
  // aqui é leitura única de um sistema externo, que é o caso que o próprio
  // texto da regra permite.
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCollapsed(localStorage.getItem("nav-collapsed") === "1");
    } catch {
      // sem persistência
    }
  }, []);

  // OS DOIS NÚMEROS DO MENU (não lidas e pedidos abertos), acompanhando o banco
  // do jeito barato: só o tenant, uma contagem por rajada de eventos, e nada em
  // aba escondida (docs/plano-carregamento.md, fase 2). Antes cada mudança em
  // QUALQUER conversa do banco refazia as duas contagens em toda aba aberta.
  //
  // ⚠️ O número de avisos sai da conta nas grafias de DÍGITOS e de JID: a
  // coluna `phone` guarda o JID (`...@s.whatsapp.net`), e a exclusão só com
  // dígitos nunca casava com nada (achado de 01/10/2026).
  const fora = React.useMemo(() => {
    const g = grafiasDoNumeroDeAvisos(numeroAvisos);
    return g.flatMap((d) => [d, `${d}@s.whatsapp.net`]);
  }, [numeroAvisos]);
  const unreadConvos = useContagemAoVivo({
    clientId,
    tabela: "conversations",
    canal: "rail-unread",
    contar: async (supabase, id) => {
      let consulta = supabase
        .from("conversations")
        .select("id", { count: "exact", head: true })
        .eq("client_id", id)
        .gt("unread_count", 0);
      if (fora.length > 0) consulta = consulta.not("phone", "in", `(${fora.join(",")})`);
      const { count, error } = await consulta;
      if (error) throw error;
      return count ?? 0;
    },
  });
  const pedidosAbertos = useContagemAoVivo({
    clientId,
    tabela: "handoffs",
    canal: "rail-pedidos",
    contar: async (supabase, id) => {
      let consulta = supabase
        .from("handoffs")
        .select("id", { count: "exact", head: true })
        .eq("client_id", id)
        .is("closed_at", null);
      if (fora.length > 0) consulta = consulta.not("phone", "in", `(${fora.join(",")})`);
      const { count, error } = await consulta;
      if (error) throw error;
      return count ?? 0;
    },
  });

  // O listener no `document` para fechar ao clicar fora saiu daqui: quem faz
  // isso agora é o DropdownMenu, junto com Esc, devolução do foco e navegação
  // por seta, que este menu nunca teve.

  const estadoCanal = whatsappConnected
    ? "WhatsApp conectado"
    : "WhatsApp desconectado";

  function toggle() {
    setCollapsed((c) => {
      const next = !c;
      try {
        localStorage.setItem("nav-collapsed", next ? "1" : "0");
      } catch {
        // ignora
      }
      return next;
    });
  }

  async function logout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  const initials = clientName.slice(0, 2).toUpperCase();
  const perfilActive = pathname.startsWith("/perfil");

  // O CRM em cima; as ferramentas do dono do produto numa seção própria no fim.
  const doCrm = visiveis.filter((n) => !n.doDono);
  const doDono = visiveis.filter((n) => n.doDono);
  // Um item "Em breve": sem link, com a dica do que vem.
  const desenharEmBreve = ({ label, icon: Icon }: (typeof SOON)[number]) => (
    <Tooltip key={label}>
      <TooltipTrigger asChild>
        <div
          tabIndex={0}
          className={cn(
            "flex h-10 shrink-0 cursor-not-allowed items-center gap-3 rounded-lg text-corpo text-ink-3 opacity-60",
            collapsed ? "w-10 justify-center" : "px-3",
          )}
        >
          <Icon size={18} strokeWidth={1.8} className="shrink-0" />
          {!collapsed && <span className="truncate">{label}</span>}
        </div>
      </TooltipTrigger>
      <TooltipContent side="right">{label} (em breve)</TooltipContent>
    </Tooltip>
  );
  // Um item do trilho (o mesmo desenho para o CRM e para a seção do dono).
  const desenharItem = ({ href, label, icon: Icon }: ItemDoMenu) => {
    const atual = activeHref ?? pathname;
    const active = atual === href || atual.startsWith(href + "/");
    const unread = href === "/inbox" && unreadConvos > 0;
    const esperando = href === "/pedidos" && pedidosAbertos > 0;
    const travada = travadas && TELAS_TRAVADAS_NO_BLOQUEIO.includes(href);
    const item = (
      <Button
        asChild
        variant="rail"
        size="none"
        className={cn(
          "relative h-10 gap-3 rounded-lg text-corpo font-normal",
          collapsed ? "w-10 justify-center" : "px-3",
          active &&
            "bg-[var(--rail-active-bg)] font-semibold text-ink shadow-[inset_2px_0_0_var(--sel-bar)]",
        )}
      >
        <LinkNaIntencao href={href} aria-current={active ? "page" : undefined}>
          <Icon size={18} strokeWidth={1.8} className="shrink-0" />
          {!collapsed && (
            <span className="min-w-0 flex-1 truncate">{label}</span>
          )}
          {travada && (
            <span data-slot="rail-cadeado" className={collapsed ? "absolute right-0 bottom-0" : "ml-auto"}>
              <Lock size={collapsed ? 11 : 14} className="text-ink-3" aria-hidden />
              <span className="sr-only">, travado até regularizar</span>
            </span>
          )}
          {/* Expandido, pílula com o número; recolhido, só o ponto. A
              pílula encolhida virava um círculo escuro sem nada legível
              dentro. */}
          {unread && !collapsed && (
            <Badge variant="nao-lidas" className="ml-auto">
              {unreadConvos > 99 ? "99+" : unreadConvos}
            </Badge>
          )}
          {unread && collapsed && (
            <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full border-2 border-[var(--s-menu)] bg-brand-ink" />
          )}
          {/* Âmbar, e não a cor da marca: aqui o número é ESTADO (tem gente
              esperando), e âmbar é a cor de estado de espera do sistema. */}
          {esperando && !collapsed && (
            <Badge variant="pedidos" data-slot="rail-pedidos" className="ml-auto">
              {pedidosAbertos > 99 ? "99+" : pedidosAbertos}
            </Badge>
          )}
          {esperando && collapsed && (
            <span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full border-2 border-[var(--s-menu)] bg-[var(--warn-fill)]" />
          )}
        </LinkNaIntencao>
      </Button>
    );
    // Recolhido, o rótulo só existe na dica: é ela que diz o que é cada
    // ícone. Expandido, o rótulo está escrito ao lado e a dica seria eco.
    return collapsed ? (
      <Tooltip key={href}>
        <TooltipTrigger asChild>{item}</TooltipTrigger>
        <TooltipContent side="right">
          {unread
            ? `${label} (${unreadConvos} não lidas)`
            : esperando
              ? `${label} (${pedidosAbertos} esperando)`
              : label}
        </TooltipContent>
      </Tooltip>
    ) : (
      <React.Fragment key={href}>{item}</React.Fragment>
    );
  };

  return (
    <>
    <Card asChild variant="menu">
      <nav
        className={cn(
          "flex shrink-0 flex-col gap-1 p-2 transition-[width] duration-200 ease-[var(--ease-out)] max-md:hidden",
          collapsed ? "w-16 items-center" : "w-[212px]",
        )}
      >
        {/* A própria marca recolhe e expande o menu. Antes havia um botão de
            seta só para isso, o que dava três alvos clicáveis num canto que
            trata de um assunto só. */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="rail"
              size="none"
              onClick={toggle}
              aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
              aria-expanded={!collapsed}
              className={cn(
                // `text-ink` porque este botão nunca teve cor própria: ele
                // herdava a tinta principal, e a variante `rail` traria ink-2.
                // `mb-2` porque a marca não é um item da lista: com o gap-1 de
                // todos os outros ela encostava em "Conversas" e as duas coisas
                // liam como uma pilha só.
                "mb-2 h-11 rounded-lg text-left text-ink",
                collapsed ? "w-11 justify-center" : "px-2",
              )}
            >
              {collapsed ? <MarkOnly /> : <BrandMark size="sm" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {collapsed ? "Expandir menu" : "Recolher menu"}
          </TooltipContent>
        </Tooltip>

      {/* Os itens rolam sozinhos quando a janela é baixa (menos de uns 660px): sem
          isto o trilho passava da altura da casca e a PÁGINA inteira ganhava uma
          barra de rolagem embaixo do cartão. A marca e o rodapé (conta, tema,
          canal) ficam fixos. */}
      <AreaRolavel tamanho={16} data-slot="rail-itens" className="min-h-0 w-full flex-1">
        <div className={cn("flex flex-col gap-1", collapsed && "items-center")}>
          {/* Os grupos do CRM com título (02/12/2026), no estilo da seção do dono; recolhido,
              só a linha entre eles. O "Em breve" (Follow-up) fica em Relacionamento. */}
          {GRUPOS_DO_MENU.map((grupo, i) => {
            const itens = doCrm.filter((n) => n.grupo === grupo);
            const emBreve = grupo === "relacionamento" ? SOON : [];
            if (itens.length === 0 && emBreve.length === 0) return null;
            return (
              <div
                key={grupo}
                role="group"
                aria-label={BRAND.gruposDoMenu[grupo]}
                data-slot="rail-grupo"
                data-grupo={grupo}
                className={cn("flex flex-col gap-1", i > 0 && "mt-3 border-t border-line pt-3", collapsed && "items-center")}
              >
                {!collapsed && <p className="px-3 pb-1 text-rotulo uppercase text-ink-3">{BRAND.gruposDoMenu[grupo]}</p>}
                {itens.map(desenharItem)}
                {emBreve.map(desenharEmBreve)}
              </div>
            );
          })}

          {doDono.length > 0 && (
            <div role="group" aria-label={BRAND.secaoDoDono} data-slot="rail-secao-dono" className={cn("mt-3 flex flex-col gap-1 border-t border-line pt-3", collapsed && "items-center")}>
              {!collapsed && <p className="px-3 pb-1 text-rotulo uppercase text-ink-3">{BRAND.secaoDoDono}</p>}
              {doDono.map(desenharItem)}
            </div>
          )}
        </div>
      </AreaRolavel>

      <div className="relative mt-auto flex w-full flex-col gap-2 pt-2">
        {/* Estado do canal e tema. É o que decide se vale a pena escrever
            qualquer coisa agora, então fica sempre à vista, em vez de escondido
            atrás do avatar. Sem moldura e sem fundo: é um indicador, não um
            botão, e a caixa em volta prometia um clique que não existe. */}
        <Tooltip>
          <TooltipTrigger asChild>
            <div
              tabIndex={0}
              className={cn(
                "flex h-9 items-center",
                collapsed ? "w-full justify-center px-0" : "gap-2 px-1",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "h-2 w-2 shrink-0 rounded-full",
                  whatsappConnected ? "bg-human" : "bg-danger",
                )}
              />
              {collapsed ? (
                <span className="sr-only">{estadoCanal}</span>
              ) : (
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate text-legenda",
                    whatsappConnected ? "text-human-ink" : "text-danger-ink",
                  )}
                >
                  {estadoCanal}
                </span>
              )}
            </div>
          </TooltipTrigger>
          <TooltipContent side="right">{estadoCanal}</TooltipContent>
        </Tooltip>

        {/* Tema entre o canal e o perfil. Recolhido, fica centralizado como os
            demais alvos da coluna; o perfil é sempre o último item. */}
        <div className={collapsed ? "flex justify-center" : ""}>
          <ThemeToggle collapsed={collapsed} />
        </div>

        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="rail"
              size="none"
              className={cn(
                // Idem: herdava a tinta principal, não é um item ghost.
                "gap-2 rounded-lg p-1 text-ink",
                collapsed && "justify-center",
                (perfilActive || menuOpen) && "bg-[var(--rail-hover)]",
              )}
            >
              <Avatar size="sm" className="bg-bloco text-ink-2 ring-1 ring-line">
                {initials}
              </Avatar>
              {!collapsed && (
                <>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-corpo font-semibold">
                      {clientName}
                    </span>
                    <span className="block text-legenda font-normal text-ink-3">
                      Ver perfil
                    </span>
                  </span>
                  {/* A seta aponta para ONDE o menu abre (ao lado). Era uma seta
                      para cima, de quando ele abria por cima do bloco. */}
                  <ChevronRight size={15} className="shrink-0 text-ink-3" />
                </>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            // ⚠️ ABRE AO LADO (27/09/2026, pedido do dono). Abria para CIMA,
            // cobrindo a faixa "WhatsApp conectado" e o seletor de tema, com a
            // largura do gatilho: parecia um pedaço da coluna subindo, e não um
            // menu. Ao lado ele sai da coluna, não cobre nada dela, e a base
            // (`align="end"`) fica na altura do avatar, que é onde o olho está.
            side="right"
            align="end"
            // 20 e não 8: o gatilho fica a 8px da borda da coluna (o `p-2` do
            // rail), então com 8 o menu nascia colado nela. Sobram 12px de ar.
            sideOffset={20}
            className="w-56 overflow-hidden bg-menu"
          >
            <DropdownMenuItem
              asChild
              className="h-9 px-3 text-apoio hover:bg-[var(--rail-hover)] hover:text-ink focus:bg-[var(--rail-hover)] focus:text-ink"
            >
              <Link href="/perfil">
                <User size={16} /> Perfil
              </Link>
            </DropdownMenuItem>
            {/* Feedback vive AQUI, e não num botão flutuante: o botão flutuante
                cobre conteúdo em toda tela do produto para servir a uma ação
                que a pessoa usa poucas vezes. O menu do avatar já é o lugar do
                "coisas sobre mim e sobre a conta". */}
            <DropdownMenuItem
              onSelect={abrirFeedback}
              className="h-9 px-3 text-apoio hover:bg-[var(--rail-hover)] hover:text-ink focus:bg-[var(--rail-hover)] focus:text-ink"
            >
              <MessageSquarePlus size={16} /> Enviar feedback
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="perigo"
              onSelect={logout}
              className="h-9 px-3 text-apoio"
            >
              <LogOut size={16} /> Sair
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        </div>

        {/* Fora do DropdownMenu de propósito: o menu desmonta o conteúdo ao
            fechar, e o diálogo iria junto no mesmo clique que o abre. */}
        {feedbackMontado && (
          <FeedbackDialog
            aberto={feedbackAberto}
            onFechar={() => setFeedbackAberto(false)}
            clientId={clientId}
            path={pathname}
          />
        )}
      </nav>
    </Card>
    <BarraAbas
      pathname={activeHref ?? pathname}
      role={role}
      itens={visiveis}
      clientName={clientName}
      unread={unreadConvos}
      pedidos={pedidosAbertos}
      estadoCanal={estadoCanal}
      whatsappConnected={whatsappConnected}
      onFeedback={abrirFeedback}
      onLogout={logout}
    />
    </>
  );
}

// Só o selo, sem o nome: é o que sobra do BrandMark quando o menu recolhe.
function MarkOnly() {
  return (
    <span className="relative block h-8 w-8 shrink-0" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={BRAND.markLight}
        alt=""
        width={32}
        height={32}
        className="mark-light h-full w-full object-contain"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={BRAND.markDark}
        alt=""
        width={32}
        height={32}
        className="mark-dark h-full w-full object-contain"
      />
    </span>
  );
}

/**
 * A navegação do CELULAR (abaixo de `md`, 23/09/2026, rodada 1 do mobile):
 * barra de abas embaixo com Painel, Conversas, Pipeline e Mais. Mora DENTRO do
 * `NavRail` de propósito, e não num componente irmão no layout: a contagem de
 * não lidas, o tema, o feedback e o sair são os mesmos do trilho, e dois
 * componentes montados ao mesmo tempo abririam duas assinaturas de realtime
 * para o mesmo número.
 *
 * ⚠️ SOME dentro da conversa e dentro do Agente. Nos dois a tela é de trabalho
 * (caixa de escrita presa em cima do teclado, barra de salvar), e a barra de
 * abas ocuparia justamente o lugar delas. Voltar é pela seta do cabeçalho.
 */
function BarraAbas({
  pathname,
  role,
  itens,
  clientName,
  unread,
  pedidos,
  estadoCanal,
  whatsappConnected,
  onFeedback,
  onLogout,
}: {
  pathname: string;
  role?: string;
  /** O menu já filtrado para esta pessoa (`visiveis`). */
  itens: ItemDoMenu[];
  clientName: string;
  unread: number;
  pedidos: number;
  estadoCanal: string;
  whatsappConnected: boolean;
  onFeedback: () => void;
  onLogout: () => void;
}) {
  const [maisAberto, setMaisAberto] = useState(false);
  const escondida =
    /^\/inbox\/[^/]+/.test(pathname) || pathname.startsWith("/agente");
  if (escondida) return null;

  // Pedidos entrou na barra no lugar do Pipeline (29/09/2026, decisão do
  // dono), e o Pipeline foi para "Mais".
  const itensMais = itens.filter((n) => !["/painel", "/pedidos", "/inbox"].includes(n.href));
  // Uma linha do "Mais" (o CRM e, num grupo próprio, a seção do dono do produto).
  const linhaDoMais = (n: ItemDoMenu) => {
    const Icone = n.icon;
    return (
      <Button key={n.href} asChild variant="linha" size="linha">
        <LinkNaIntencao href={n.href} onClick={() => setMaisAberto(false)}>
          <Icone size={20} strokeWidth={1.8} className="text-ink-2" />
          <span className="flex-1">{n.label}</span>
          <ChevronRight size={18} className="text-ink-3" />
        </LinkNaIntencao>
      </Button>
    );
  };
  const emMais = pathname.startsWith("/perfil") || itensMais.some((n) => pathname.startsWith(n.href));
  const abas: {
    href?: string;
    label: string;
    icon: LucideIcon;
    ativa: boolean;
    badge?: number;
    badgeTom?: "marca" | "espera";
  }[] = [
    { href: "/painel", label: "Painel", icon: LayoutDashboard, ativa: pathname.startsWith("/painel") },
    { href: "/pedidos", label: "Pedidos", icon: HandHelping, ativa: pathname.startsWith("/pedidos"), badge: pedidos, badgeTom: "espera" },
    { href: "/inbox", label: "Conversas", icon: MessagesSquare, ativa: pathname.startsWith("/inbox"), badge: unread },
    { label: "Mais", icon: Ellipsis, ativa: emMais || maisAberto },
  ];

  return (
    <nav
      data-slot="barra-abas"
      aria-label="Navegação"
      className="order-last grid shrink-0 grid-cols-4 border-t border-line bg-menu pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {abas.map((a) => {
        const Icone = a.icon;
        const corpo = (
          <>
            <span className="relative">
              <Icone size={22} strokeWidth={1.8} />
              {!!a.badge && (
                <span
                  className={cn(
                    "absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-legenda font-semibold leading-none tabular-nums",
                    a.badgeTom === "espera"
                      ? "bg-[var(--warn-fill)] text-[var(--warn-on)]"
                      : "bg-brand text-primary-foreground"
                  )}
                >
                  {a.badge > 99 ? "99+" : a.badge}
                </span>
              )}
            </span>
            <span className="text-legenda">{a.label}</span>
          </>
        );
        const cls = cn(
          "flex h-14 flex-col items-center justify-center gap-1",
          a.ativa ? "font-semibold text-brand-ink" : "text-ink-2",
        );
        return a.href ? (
          <LinkNaIntencao key={a.label} href={a.href} className={cls} aria-current={a.ativa ? "page" : undefined}>
            {corpo}
          </LinkNaIntencao>
        ) : (
          <Button
            key={a.label}
            variant="nu"
            size="none"
            className={cls}
            onClick={() => setMaisAberto(true)}
          >
            {corpo}
          </Button>
        );
      })}

      <Sheet open={maisAberto} onOpenChange={setMaisAberto}>
        <SheetContent lado="baixo" aria-describedby={undefined}>
          <div className="flex items-center gap-3 border-b border-line px-4 py-3">
            <Avatar size="sm" className="bg-bloco text-ink-2 ring-1 ring-line">
              {clientName.slice(0, 2).toUpperCase()}
            </Avatar>
            <div className="min-w-0">
              <SheetTitle className="truncate text-cartao">{clientName}</SheetTitle>
              <p className="text-legenda text-ink-3">
                {role === "dono" ? "Dono" : "Atendente"} ·{" "}
                <span className={whatsappConnected ? "text-human-ink" : "text-danger-ink"}>
                  {estadoCanal}
                </span>
              </p>
            </div>
          </div>
          <div className="flex flex-col p-2">
            {itensMais.filter((n) => !n.doDono).map(linhaDoMais)}
            {itensMais.some((n) => n.doDono) && (
              <div role="group" aria-label={BRAND.secaoDoDono} data-slot="mais-secao-dono" className="my-1 border-y border-line py-1">
                <p className="px-3 pb-1 pt-2 text-rotulo uppercase text-ink-3">{BRAND.secaoDoDono}</p>
                {itensMais.filter((n) => n.doDono).map(linhaDoMais)}
              </div>
            )}
            <Button asChild variant="linha" size="linha">
              <Link href="/perfil" onClick={() => setMaisAberto(false)}>
                <User size={20} strokeWidth={1.8} className="text-ink-2" />
                <span className="flex-1">Perfil</span>
                <ChevronRight size={18} className="text-ink-3" />
              </Link>
            </Button>
            <ThemeToggle linha />
            <Button
              variant="linha"
              size="linha"
              onClick={() => {
                setMaisAberto(false);
                onFeedback();
              }}
            >
              <MessageSquarePlus size={20} strokeWidth={1.8} className="text-ink-2" />
              Enviar feedback
            </Button>
            <Button variant="linha-perigo" size="linha" onClick={onLogout}>
              <LogOut size={20} strokeWidth={1.8} className="text-ink-2" />
              Sair
            </Button>
            <p className="mt-2 border-t border-line px-3 pb-1 pt-3 text-rotulo uppercase text-ink-3">
              Em breve
            </p>
            {SOON.map((n) => {
              const Icone = n.icon;
              return (
                <span
                  key={n.label}
                  aria-disabled
                  className="flex h-11 items-center gap-3 px-3 text-corpo text-ink-3 opacity-60"
                >
                  <Icone size={20} strokeWidth={1.8} />
                  {n.label}
                </span>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </nav>
  );
}
