"use client";

import AvatarContato from "@/components/AvatarContato";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bot, CheckCheck, CircleDashed, Hand, Search, Users, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { CampoBusca } from "@/components/ui/campo-busca";
import { CabecalhoDeGrupo, ItemDeGrupo, type GrupoDaLinha } from "@/components/ui/linha-de-grupo";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DISSOLVER_LISTA,
  useDissolverLateral,
} from "@/components/ui/dissolver-rolagem";
import { cn } from "@/lib/utils";
import { equipeDoNavegador, fonteDeConversasDoNavegador } from "../api/navegador";
import type { QuemLe, RecorteDaLista } from "../api/chaves";
import { useContagensDeConversas, useEquipeDeConversas, useListaDeConversas } from "../hooks/useConversas";
import { useComRecorte, useConversasNaUrl } from "./na-url";
import { haQuantoTempo, prettyPhone, primeiraMaiuscula } from "@/lib/format";
import { quandoCurtoSP } from "@/lib/fuso";
import {
  JANELAS,
  JANELA_PADRAO,
  ORDEM_JANELAS,
  type JanelaKey,
} from "@/lib/inbox";
import type { Contagens, ItemLista } from "@/lib/inbox-lista";
import {
  fonteDaMemoria,
  type FonteInbox,
} from "@/features/conversas/api/fonte";
import { useDebounce } from "@/lib/use-debounce";
import { memberName, type Member } from "@/lib/team";
import { quemAtende } from "@/lib/crm";
import { ouvirIa } from "@/lib/ia-bus";
import type { InboxItem } from "@/lib/types";

function isPaused(state: string | null | undefined): boolean {
  return state === "pause";
}

// "Precisa de você" = existe handoff em aberto. Ponto.
//
// A regra JÁ FOI duas outras coisas, e as duas estavam erradas por motivos
// diferentes. Primeiro foi "IA pausada", que misturava "a IA pediu ajuda" com
// "alguém já assumiu" e transformava a lista em depósito (46 dos 47 contatos da
// OBM caíam nela). Depois passou a excluir conversa pausada, com o argumento de
// que "se um humano assumiu, ela não espera por ninguém".
//
// O argumento caiu em 22/08/2026, por uma observação do dono do produto:
// **assumir não é resolver.** Dá para responder uma coisa e o pedido continuar
// pendente, então pausa e handoff coexistem. O que fecha a pendência é o botão
// Resolvido (`POST /api/conversations/resolve`), que antes não existia, e era só
// por isso que a pausa fazia esse papel.
//
// Quem atende é OUTRA pergunta, respondida por `quemAtende` (lib/crm).
function needsYou(it: InboxItem): boolean {
  return it.handoffAt != null;
}

// Os quatro cortes da lista, como texto com o número ao lado (23/12/2026).
type FiltroKey = "all" | "unanswered" | "mine" | "needs";

/**
 * Em que grupo a conversa entra na lista (23/12/2026). A ordem é a da urgência, e é ela
 * que responde "por onde eu começo?" sem ninguém filtrar nada.
 *
 * ⚠️ O grupo é DERIVADO do mesmo dado do cabeçalho da conversa (`quemAtende`, lib/crm),
 * nunca de um campo novo. O banco (`inbox_pagina`) só conhece três: "Ninguém atendendo"
 * vem dentro do grupo da IA e é separado aqui, sobre as linhas já carregadas.
 */
const GRUPOS: { chave: GrupoDaLinha; rotulo: string; Icone: LucideIcon }[] = [
  { chave: "espera", rotulo: "Esperando você", Icone: Hand },
  { chave: "ninguem", rotulo: "Ninguém atendendo", Icone: CircleDashed },
  { chave: "time", rotulo: "Assumidas pelo time", Icone: Users },
  { chave: "ia", rotulo: "IA atendendo", Icone: Bot },
];

function grupoDe(it: InboxItem, pausada: boolean): GrupoDaLinha {
  if (needsYou(it)) return "espera";
  if (it.assignedUserId) return "time";
  return quemAtende({ pausada, temAtendente: false }) === "ninguem" ? "ninguem" : "ia";
}

const CHIP_ROTULO: Record<FiltroKey, string> = {
  all: "Todas",
  unanswered: "Sem resposta",
  mine: "Suas",
  needs: "Esperando",
};

// Trecho curto ao redor do termo encontrado, para mostrar onde bateu.
function makeSnippet(text: string, q: string): string {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text.length > 64 ? `${text.slice(0, 64)}…` : text;
  const start = Math.max(0, i - 24);
  const end = Math.min(text.length, i + q.length + 40);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${
    end < text.length ? "…" : ""
  }`;
}

export default function ContactSidebar({
  inicial,
  clientId,
  previewTodos,
  previewMensagens,
  activePhone,
  previewEquipe,
  myUserId,
  numeroAvisos = null,
}: {
  /** Só do preview /design: a primeira página e as contagens já prontas. Na tela de verdade a lista lê pelo cache. */
  inicial?: { itens: ItemLista[]; contagens: Contagens; temMais: boolean };
  /** Tenant logado. Sem ele (preview /design) a lista roda sobre `previewTodos`. */
  clientId?: string;
  previewTodos?: ItemLista[];
  previewMensagens?: { phone: string; texto: string }[];
  /** Só para o preview de design (/design): força a conversa "aberta". */
  activePhone?: string;
  /** Só do preview /design: a equipe, para nomear quem atende. */
  previewEquipe?: Member[];
  /** Sem ele o filtro "Suas" não aparece (não dá para saber o que é seu). */
  myUserId?: string;
  /** Destino dos avisos: esse número nunca é conversa (lib/avisos.ts). */
  numeroAvisos?: string | null;
}) {
  // DE ONDE VÊM AS CONVERSAS (01/10/2026, docs/plano-carregamento.md): o banco,
  // 10 por vez, com recorte, filtro e busca aplicados LÁ (`inbox_pagina`). O
  // preview /design usa a mesma regra sobre uma lista na memória.
  const fonte = useMemo<FonteInbox>(
    () =>
      clientId
        ? fonteDeConversasDoNavegador(clientId)
        : fonteDaMemoria(previewTodos ?? inicial?.itens ?? [], previewMensagens),
    [clientId, previewTodos, previewMensagens, inicial]
  );
  const quem = useMemo<QuemLe>(() => ({ eu: myUserId ?? null, avisos: numeroAvisos }), [myUserId, numeroAvisos]);

  // A chave da IA mudada AGORA nesta aba (ver `ouvirIa`), por cima do banco.
  const [iaLocal, setIaLocal] = useState<Record<string, string | null>>({});
  // O RECORTE NA URL (passo 4 de docs/plano-dados-e-estado.md): período, chip e busca
  // ficam no endereço, então recarregar e voltar mantêm. A busca vai à URL a cada
  // tecla e ao SERVIDOR só depois de a pessoa parar de digitar.
  const url = useConversasNaUrl();
  const comRecorte = useComRecorte();
  const query = url.q;
  const setQuery = (v: string) => void url.setU({ q: v || null });
  const busca = useDebounce(query.trim(), 300);
  // "unanswered" = a última mensagem foi do contato, ou seja, a bola está com a
  // gente. É o corte que o operador realmente faz ao abrir a tela.
  const filter: FiltroKey = url.filtro;
  const setFilter = (k: FiltroKey) => void url.setU({ filtro: k === "all" ? null : k });
  // Recorte de TEMPO, que é outra pergunta que a de estado: os chips dizem "o
  // que está acontecendo", este diz "de quando". Abre em "Hoje" por decisão do
  // dono em 19/09/2026: a lista dele abria com 48 conversas e ele disse "não faz
  // sentido eu querer ficar vendo todas as conversas".
  const janela: JanelaKey = url.periodo;
  const setJanela = (j: JanelaKey) => void url.setU({ periodo: j === JANELA_PADRAO ? null : j });
  const pathname = usePathname();
  // No CELULAR a lista e a conversa não dividem a tela (plano do mobile, fase
  // 1): com uma conversa aberta a lista some, e quem volta é a seta do
  // cabeçalho da conversa. Por CSS (`max-md:hidden`) e não desmontando: o
  // desktop continua com a MESMA árvore.
  const conversaAberta = !!activePhone || /^\/inbox\/[^/]+/.test(pathname);
  const {
    ref: chipsRef,
    style: chipsStyle,
    onScroll: chipsOnScroll,
  } = useDissolverLateral<HTMLDivElement>();

  // OS DADOS, PELO CACHE (`hooks/useConversas.ts`): uma chave por recorte. Voltar a
  // Conversas mostra a lista guardada na hora; reler (foco, reconexão, lista velha)
  // busca de novo as linhas que já estão na tela, sem jogar a rolagem fora. O REALTIME
  // é da ponte do layout (`api/ponte.ts`): o evento anota QUAL conversa mudou, a busca
  // é da LINHA, encaixada no lugar (`encaixar`); aba escondida não busca nada.
  const recorte = useMemo<RecorteDaLista>(() => ({ janela, filtro: filter, busca }), [janela, filter, busca]);
  const ehPadrao = janela === JANELA_PADRAO && filter === "all" && busca === "";
  const lista = useListaDeConversas(
    fonte,
    quem,
    recorte,
    inicial && ehPadrao ? { itens: inicial.itens, temMais: inicial.temMais } : undefined
  );
  const contagens = useContagensDeConversas(fonte, quem, janela, janela === JANELA_PADRAO ? inicial?.contagens : undefined);
  const { itens: items, temMais, carregando, carregarMais } = lista;

  // ROLAGEM INFINITA: um marcador no fim da lista; quando ele aparece, vem a
  // próxima página. O observador é refeito a cada página nova, e é isso que
  // continua carregando enquanto a lista não enche a altura da coluna.
  const fimRef = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    const alvo = fimRef.current;
    if (!alvo || !temMais) return;
    const obs = new IntersectionObserver(
      (es) => {
        if (es.some((e) => e.isIntersecting)) void carregarMais();
      },
      { rootMargin: "200px 0px" }
    );
    obs.observe(alvo);
    return () => obs.disconnect();
  }, [items.length, temMais, carregarMais]);

  // A chave da IA virou AGORA, no cabeçalho da conversa. O realtime também vai
  // chegar, mas depois de ir ao Postgres e voltar; aqui a correção é imediata.
  useEffect(() => ouvirIa(({ phone, estado }) => {
    setIaLocal((m) => (m[phone] === estado ? m : { ...m, [phone]: estado }));
  }), []);

  // Membros do time (para nomear o atendente de cada conversa). Mudam raramente.
  const equipe = useEquipeDeConversas(clientId ? equipeDoNavegador : null);
  const nomeDoAtendente = (id: string) => {
    const m = equipe[id] ?? previewEquipe?.find((p) => p.userId === id);
    return m ? memberName(m.email) : null;
  };

  const contagem: Record<FiltroKey, number> = {
    all: contagens.todas,
    unanswered: contagens.sem_resposta,
    mine: contagens.suas,
    needs: contagens.esperando,
  };

  // Ordenada e recortada pelo BANCO; aqui só o trecho da busca.
  const results = useMemo(
    () =>
      items.map((it) => ({
        it,
        snippet: it.trecho && busca ? makeSnippet(it.trecho, busca) : null,
      })),
    [items, busca]
  );

  // O agrupamento vale para a lista INTEIRA. Filtrada, a lista já é de um grupo
  // só, e um cabeçalho repetindo o nome do filtro seria ruído.
  const agrupar = filter === "all" && !busca;
  const linhas = results.map((r) => ({
    ...r,
    grupo: grupoDe(r.it, isPaused(r.it.phone in iaLocal ? iaLocal[r.it.phone] : r.it.ia)),
  }));
  const secoes = agrupar
    ? GRUPOS.map((g) => ({ ...g, linhas: linhas.filter((l) => l.grupo === g.chave) })).filter((g) => g.linhas.length > 0)
    : [{ chave: undefined, rotulo: "", Icone: Bot, linhas }];
  // O número do grupo vem do BANCO, não do que já carregou. O banco soma "ninguém" com
  // "IA": enquanto a lista não chegou inteira não dá para separar, e o número some em vez
  // de contar pela metade.
  const totalDe = (g: GrupoDaLinha, naTela: number): number | undefined =>
    g === "espera" ? contagens.esperando : g === "time" ? contagens.grupo_time : temMais ? undefined : naTela;
  // Chip com zero não entra, EXCETO "Todas": um filtro que não recorta nada só
  // ocupa a faixa e ainda sugere que há algo ali.
  const chipsVisiveis = (["all", "needs", "unanswered", "mine"] as FiltroKey[])
    .filter((k) => k !== "mine" || myUserId)
    .filter((k) => k === "all" || k === filter || contagem[k] > 0);

  return (
    <aside
      data-slot="inbox-lista"
      className={cn(
        // Uma coluna do cartão de Conversas, não um cartão: a linha à direita separa.
        "flex w-[300px] shrink-0 flex-col border-r border-line-soft min-[1381px]:w-[320px]",
        // Celular: a lista é a tela inteira.
        "max-md:w-full max-md:flex-1 max-md:border-r-0",
        conversaAberta && "max-md:hidden",
      )}
    >
      <div className="relative border-b border-line-soft px-3 min-[1381px]:px-4 max-md:px-4">
        <div className="flex h-[60px] items-center justify-between gap-2 max-md:h-14">
          <h2 className="text-pagina">Conversas</h2>
          <Tabs value={janela} onValueChange={(v) => setJanela(v as JanelaKey)}>
            <TabsList
              variant="painel"
              data-slot="inbox-periodo"
              aria-label="Período das conversas"
              className="shrink-0"
            >
              {ORDEM_JANELAS.map((k) => (
                <TabsTrigger
                  key={k}
                  value={k}
                  variant="painel"
                  data-slot="inbox-periodo-opcao"
                  data-ativo={janela === k ? "sim" : undefined}
                  className="whitespace-nowrap"
                >
                  {JANELAS[k].rotulo}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>

        <CampoBusca
          valor={query}
          aoMudar={setQuery}
          placeholder="Buscar nome ou mensagem"
          rotulo="Buscar conversas e mensagens"
          className="h-9 max-md:h-11"
        />

        {/* Com um recorte só ("Todas") a fila some: não há o que escolher. */}
        {chipsVisiveis.length > 1 && (
          <Tabs value={filter} onValueChange={(v) => setFilter(v as FiltroKey)} className="max-md:-mx-4">
            <TabsList
              variant="filtro"
              ref={chipsRef}
              style={chipsStyle}
              onScroll={chipsOnScroll}
              aria-label="Recorte das conversas"
              className="mt-1.5 max-md:mt-0.5 max-md:px-4"
            >
              {chipsVisiveis.map((k) => (
                <TabsTrigger key={k} value={k} variant="filtro" data-slot="inbox-chip" data-ativo={filter === k ? "sim" : undefined}>
                  {CHIP_ROTULO[k]}
                  <span className={cn("tabular-nums", k === "needs" ? "font-extrabold text-warn-ink" : "font-semibold text-ink-3")}>
                    {contagem[k]}
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        )}
      </div>

      <ScrollArea
        fade={DISSOLVER_LISTA}
        seta
        setaRotulo="Ver as conversas de baixo"
        className="min-h-0 flex-1"
      >
        {results.length === 0 && !carregando && (
          <EstadoVazio
            tamanho="compacto"
            className="items-start text-left"
            texto={
              busca
                ? "Nada encontrado."
                : filter === "needs"
                  ? "Nenhuma conversa precisa de você."
                  : filter === "unanswered"
                    ? "Nenhuma conversa esperando resposta."
                    : filter === "mine"
                      ? "Nenhuma conversa atribuída a você."
                      : // ⚠️ Com recorte de tempo ligado, "Nenhuma conversa ainda"
                        // seria mentira: numa conta com 48 conversas, o vazio é do
                        // RECORTE, não da conta. E a frase diz onde está o resto,
                        // senão a pessoa conclui que perdeu o histórico.
                        janela !== "tudo" && contagens.existe_alguma
                        ? `Nada em ${JANELAS[janela].rotulo.toLowerCase()}. Veja em Tudo.`
                        : "Nenhuma conversa ainda."
            }
          />
        )}
        <ul className="px-2 pb-4">
          {secoes.map((secao) => (
            <Fragment key={secao.chave ?? "todas"}>
              {secao.chave && (
                <CabecalhoDeGrupo
                  data-slot="inbox-grupo"
                  grupo={secao.chave}
                  Icone={secao.Icone}
                  rotulo={secao.rotulo}
                  total={totalDe(secao.chave, secao.linhas.length)}
                />
              )}
              {secao.linhas.map(({ it, snippet }) => {
                const href = `/inbox/${encodeURIComponent(it.phone)}`;
                const active = activePhone ? activePhone === it.phone : pathname === href;
                // Ao abrir a conversa você a está lendo, então não conta não lida.
                const unread = active ? 0 : it.unread;
                const dono = !it.assignedUserId ? null : it.assignedUserId === myUserId ? "Você" : nomeDoAtendente(it.assignedUserId);
                return (
                  <ItemDeGrupo key={it.phone} grupo={secao.chave}>
                    <Link
                      href={comRecorte(href)}
                      data-slot="inbox-item"
                      aria-current={active ? "page" : undefined}
                      className="conversa-linha"
                    >
                      <AvatarContato size="md" name={it.name} fotoPath={it.fotoPath} />
                      <span className={cn("truncate text-apoio leading-[19px]", unread > 0 ? "font-extrabold" : "font-semibold")}>
                        {it.name || prettyPhone(it.phone)}
                      </span>
                      <span className="text-right text-legenda leading-[19px] tabular-nums text-ink-3" suppressHydrationWarning>
                        {quandoCurtoSP(it.lastMessageAt)}
                      </span>
                      <span
                        className={cn(
                          "flex min-w-0 items-center gap-1 text-apoio leading-[18px]",
                          unread > 0 ? "font-semibold text-ink" : "text-ink-2"
                        )}
                      >
                        {snippet ? (
                          <Search size={13} className="shrink-0 text-ink-3" aria-hidden />
                        ) : (
                          // A lista só sabe "saiu", não quem mandou (IA ou time): por isso
                          // o sinal de enviada, e não um nome.
                          it.lastFrom === "out" && (
                            <CheckCheck size={13} className="shrink-0 text-ink-3" role="img" aria-label="Enviada" />
                          )
                        )}
                        <span className="truncate">{snippet ?? it.lastPreview.replace(/ \| /g, "  ")}</span>
                      </span>
                      <span className="flex items-center justify-end text-legenda leading-[18px] text-ink-3">
                        {unread > 0 ? (
                          <Badge variant="nao-lidas" aria-label={`${unread} não lidas`}>
                            {unread > 99 ? "99+" : unread}
                          </Badge>
                        ) : (
                          dono && <span className="max-w-[72px] truncate">{dono}</span>
                        )}
                      </span>
                      {/* O pedido aberto: há quanto tempo espera e o que a IA entendeu. */}
                      {needsYou(it) && it.handoffAt && (
                        <span
                          data-slot="inbox-estado"
                          className="col-span-2 col-start-2 mt-1 line-clamp-3 text-legenda font-semibold leading-[17px] text-warn-ink"
                          style={{ textWrap: "pretty" }}
                          suppressHydrationWarning
                        >
                          {primeiraMaiuscula(haQuantoTempo(it.handoffAt))}
                          {it.resumo ? `: ${it.resumo}` : ""}
                        </span>
                      )}
                    </Link>
                  </ItemDeGrupo>
                );
              })}
            </Fragment>
          ))}
          {/* O fim da lista: quando aparece, vem a próxima página. */}
          {temMais && (
            <li ref={fimRef} data-slot="inbox-mais" aria-hidden className="h-px" />
          )}
          {carregando && (
            <li data-slot="inbox-carregando" className="px-4 py-3 text-legenda text-ink-3">
              Carregando…
            </li>
          )}
          </ul>
        </ScrollArea>
    </aside>
  );
}
