"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus, Sparkles, UsersRound } from "lucide-react";
import AvatarContato from "@/components/AvatarContato";
import BotaoDeFiltro from "@/components/BotaoDeFiltro";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Celula, Linha, NomeDaLinha, RodapeDaLista, Tabela, type Coluna } from "@/components/tabela";
import { CampoBusca } from "@/components/ui/campo-busca";
import {
  AreaRolavel,
  DISSOLVER_LISTA,
} from "@/components/ui/dissolver-rolagem";
import { chavesDoFinanceiro } from "@/features/financeiro/api/chaves";
import { cn } from "@/lib/utils";
import { dinheiro } from "@/lib/financeiro";
import { formatTime, prettyPhone } from "@/lib/format";
import { quemAtende, tagColor } from "@/lib/crm";
import { coresDoRotulo } from "@/lib/rotulos";
import { agoraMs } from "@/lib/periodo";
import { foraDaLista } from "@/lib/inbox-lista";
import { useDebounce } from "@/lib/use-debounce";
import { fonteClientesDaMemoria, type FonteClientes } from "@/features/contatos/api/fonte";
import { fonteDeContatosDoNavegador } from "@/features/contatos/api/navegador";
import { useContagensDeContatos, useListaDeContatos } from "@/features/contatos/hooks/useContatos";
import { semAFicha, useContatosNaUrl } from "./na-url";
import {
  LIMIAR_FRIO_DIAS,
  ROTULO_FILTRO,
  diasSemContato,
  emConversa,
  preenchidos,
  textoUltimoContato,
  type ClienteItem,
  type FiltroClientes,
} from "@/lib/clientes";

// O diálogo só pesa quando alguém clica em "Novo cliente" (R-30): chunk à parte.
const NovoClienteDialog = dynamic(() => import("@/features/contatos/components/NovoClienteDialog"));

// LISTA DE CONTATOS (30/09/2026, docs/plano-clientes.md): tabela com páginas numeradas, 10 por vez
// (docs/plano-financeiro-tabelas.md, 9.2). A página, a busca e o filtro ficam na URL e rodam no BANCO
// (`clientes_pagina`/`clientes_total`), com a mesma regra de `casaBusca`/`passaFiltro`. O realtime
// muda só a linha do contato (`api/ponte.ts`).
export default function ListaClientes({
  clientId,
  previewTodos,
  numeroAvisos = null,
  selecionadoId = null,
  hrefModelo = "/contatos/{id}",
  podeCadastrar = true,
  simular = false,
}: {
  /** Tenant logado. Sem ele (preview /design) a lista roda sobre `previewTodos`. */
  clientId?: string;
  previewTodos?: ClienteItem[];
  /** Destino dos avisos: nunca é cliente (lib/avisos.ts). */
  numeroAvisos?: string | null;
  /** Conta bloqueada (modo leitura) não cadastra. */
  podeCadastrar?: boolean;
  /** Preview `/design/contatos`: o "Novo cliente" valida e não grava. */
  simular?: boolean;
  /** Para o preview `/design/contatos`, que não tem rota por contato. */
  selecionadoId?: number | null;
  /** Endereço de cada linha, com `{id}` no lugar do id. O preview troca. */
  hrefModelo?: string;
}) {
  const pathname = usePathname();
  // Filtro e busca na URL (refresh e voltar mantêm). A busca vai à URL a cada tecla
  // (o nuqs junta as escritas), e só a LEITURA espera 300 ms parado: gravar a URL
  // depois do atraso atropelava a navegação de quem digitava e já clicava num contato
  // (o `replaceState` da busca chegava no meio da ida para a ficha).
  const url = useContatosNaUrl();
  const filtro = url.filtro;
  // Another filter or search starts again at page 1.
  const setFiltro = (f: FiltroClientes) => void url.setU({ filtro: f === "todos" ? null : f, pagina: null });
  const q = url.q;
  const setQ = (v: string) => void url.setU({ q: v || null, pagina: null });
  const busca = useDebounce(q.trim(), 300);
  const [novoAberto, setNovoAberto] = useState(false);
  // O diálogo (chunk à parte) monta na primeira abertura e fica: fechar não perde o rascunho.
  const [novoMontado, setNovoMontado] = useState(false);
  const [novoTelefone, setNovoTelefone] = useState("");
  const abrirNovo = (telefone = "") => {
    setNovoTelefone(telefone);
    setNovoMontado(true);
    setNovoAberto(true);
  };
  const agora = useMemo(() => agoraMs(), []);
  const fora = useMemo(() => foraDaLista(numeroAvisos), [numeroAvisos]);

  // DADOS (passo 3b de docs/plano-dados-e-estado.md): a lista e os números leem pelo
  // cache (`hooks/useContatos.ts`), sem nada vindo do servidor; a fonte é o banco pelo
  // navegador (RLS) ou a memória do /design.
  const fonte = useMemo<FonteClientes>(
    () => (clientId ? fonteDeContatosDoNavegador(clientId) : fonteClientesDaMemoria(previewTodos ?? [], agora)),
    [clientId, previewTodos, agora]
  );
  const { contagens: contagem, carregou: contou } = useContagensDeContatos(fonte, fora);
  const { pagina, setU } = url;
  const topo = useRef<HTMLDivElement>(null);
  const aoMudarDePagina = useCallback(
    (n: number) => {
      void setU({ pagina: n > 1 ? n : null });
      if (topo.current?.parentElement) topo.current.parentElement.scrollTop = 0;
    },
    [setU],
  );
  const paginas = { pagina, aoMudar: aoMudarDePagina };
  // While the person is still typing, the old search is not read at page 1.
  const lista = useListaDeContatos(fonte, fora, { filtro, busca, pagina }, paginas, q.trim() === busca);
  const itens = lista.itens;
  const carregando = lista.isPending;
  // How much each contact of the page owes: a read of its own, after the page.
  const phones = itens.map((i) => i.phone);
  const abertos = useQuery({
    enabled: phones.length > 0,
    queryKey: chavesDoFinanceiro.abertosDos(phones),
    queryFn: async (): Promise<Saldos> => {
      if (!clientId) return Object.fromEntries((previewTodos ?? []).flatMap((c) => (c.deve ? [[c.phone, c.deve]] : [])));
      const { fonteDoFinanceiroDoNavegador } = await import("@/features/financeiro/api/navegador");
      return fonteDoFinanceiroDoNavegador(clientId, numeroAvisos).abertos(phones);
    },
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
  const semNada = !lista.isPending && !lista.isPlaceholderData && lista.total === 0;
  // Opening a contact keeps the page, the filter and the search in the address.
  const consulta = useSearchParams().toString();
  const enderecoDe = (id: number) => {
    const href = hrefModelo.replace("{id}", String(id));
    const [caminho, fixos = ""] = href.split("?");
    const p = new URLSearchParams(semAFicha(consulta));
    new URLSearchParams(fixos).forEach((v, k) => p.set(k, v));
    return p.size ? `${caminho}?${p}` : caminho;
  };

  // Contato renomeado ou cadastrado NESTA aba (R-15): a ponte de Contatos do layout
  // (`features/contatos/api/ponte.ts`) deixa a lista velha, e esta tela relê.

  // No CELULAR, lista e ficha não dividem a tela: com uma ficha aberta a lista
  // some (por CSS, como a lista de conversas), e quem volta é o "voltar".
  const abertoPelaRota = pathname.match(/^\/contatos\/(\d+)/)?.[1];
  const ativo = selecionadoId ?? (abertoPelaRota ? Number(abertoPelaRota) : null);

  const temBusca = busca.length > 0;
  const comGente = (k: FiltroClientes) => k === "todos" || k === filtro || contagem[k] > 0;
  // Money in sight, everything else in the filter button.
  const chips = (["todos", "aberto", "atrasado"] as const).filter(comGente);
  const noMenu = (Object.keys(ROTULO_FILTRO) as FiltroClientes[]).filter((k) => k !== "aberto" && k !== "atrasado" && comGente(k));
  const filtroDoMenu = noMenu.includes(filtro) && filtro !== "todos";

  return (
    <Card
      asChild
      variant="pagina"
      className={cn(
        "flex min-w-0 flex-1 flex-col overflow-hidden",
        // Below lg the menu and the card leave no room for a table: one screen at a time.
        ativo != null && "max-lg:hidden"
      )}
    >
      <section aria-label="Contatos">
        <div className="border-b border-line px-4 pb-3 pt-4 md:px-5">
          <div className="flex items-center gap-2">
            <h1 className="text-pagina">Contatos</h1>
            <span
              data-slot="clientes-total"
              className="text-apoio font-semibold tabular-nums text-ink-3"
            >
              {contagem.todos}
            </span>
            {podeCadastrar && (
              <Button
                variant={ativo != null ? "outline" : "brand"}
                size="primary"
                data-slot="clientes-novo"
                onClick={() => abrirNovo()}
                className="ml-auto max-md:h-11"
              >
                <Plus size={14} />
                Novo contato
              </Button>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <CampoBusca
              className="min-w-[200px] flex-1 md:max-w-[420px]"
              valor={q}
              aoMudar={setQ}
              placeholder="Nome, telefone ou dado"
              rotulo="Buscar contatos"
              aoLimpar={() => setQ("")}
              mostrarLimpar={temBusca}
            />
            {/* O filtro igual ao da central (29/10/2026, dono). A MESMA regra da lista de
                conversas (D4, 30/09/2026): opção com zero some, menos "Todos" e a ligada;
                com uma opção só, o botão some. */}
            {noMenu.length > 1 && (
              <BotaoDeFiltro
                slot="clientes-filtro"
                className="max-md:size-11"
                ativos={filtroDoMenu ? 1 : 0}
                rotulo={!filtroDoMenu ? "Filtrar contatos" : `Filtrar contatos: ${ROTULO_FILTRO[filtro]}`}
                grupos={[
                  {
                    titulo: "Mostrar",
                    opcoes: noMenu.map((k) => ({
                      chave: k,
                      rotulo: ROTULO_FILTRO[k],
                      contagem: contagem[k],
                      marcado: filtro === k,
                      aoEscolher: () => setFiltro(k),
                    })),
                  },
                ]}
              />
            )}
            {chips.length > 1 && (
              <div role="group" aria-label="Filtrar pelo que falta receber" className="flex flex-wrap gap-1.5 max-md:order-last max-md:basis-full" data-slot="clientes-dinheiro">
                {chips.map((k) => (
                  <Button key={k} variant="alternavel" size="primary" className="max-md:h-11" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
                    {ROTULO_FILTRO[k]}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </div>

        <AreaRolavel tamanho={DISSOLVER_LISTA} className="min-h-0 flex-1">
          <div ref={topo}>
          {contou && contagem.todos === 0 && semNada ? (
            <Vazio
              titulo="Ainda não há contatos"
              texto="Quem escrever para o seu WhatsApp aparece aqui sozinho, com telefone e nome."
            />
          ) : semNada ? (
            temBusca ? (
              <Vazio
                titulo={`Nenhum contato para “${busca}”`}
                texto="A busca olha nome, telefone, e-mail, tags e os campos que você criou."
              >
                {podeCadastrar && (
                  <Button
                    variant="outline"
                    size="control"
                    data-slot="clientes-vazio-novo"
                    className="mt-2"
                    onClick={() => abrirNovo(/\d{8,}/.test(q.replace(/\D/g, "")) ? q : "")}
                  >
                    <Plus size={14} />
                    Cadastrar novo contato
                  </Button>
                )}
              </Vazio>
            ) : filtro === "conversa" ? (
              <Vazio
                titulo="Ninguém em conversa hoje"
                texto="Quem escrever hoje aparece aqui."
              />
            ) : filtro === "nunca" ? (
              <Vazio
                titulo="Todo mundo já escreveu"
                texto="Quem você cadastrar e ainda não tiver escrito aparece aqui."
              />
            ) : filtro === "frio" ? (
              <Vazio
                titulo="Ninguém esfriou"
                texto={`Nenhum contato passou ${LIMIAR_FRIO_DIAS} dias sem falar com você.`}
              />
            ) : filtro === "aberto" ? (
              <Vazio titulo="Ninguém com valor em aberto" texto="Quem tiver cobrança a receber aparece aqui." />
            ) : filtro === "atrasado" ? (
              <Vazio titulo="Ninguém com atraso" texto="Quem tiver parcela vencida aparece aqui." />
            ) : (
              <Vazio
                titulo="Todos os cadastros estão completos"
                texto="Nome, nascimento e e-mail preenchidos em todos."
              />
            )
          ) : carregando ? (
            <p data-slot="clientes-carregando" className="px-5 py-3 text-legenda text-ink-3">
              Carregando…
            </p>
          ) : (
            <div data-slot="clientes-lista" className="px-3 md:px-4">
              <Tabela rotulo="Contatos" colunas={COLUNAS} esmaecida={lista.isPlaceholderData}>
                {itens.map((it) => (
                  <LinhaDoContato key={it.id} it={it} agora={agora} ativa={it.id === ativo} href={enderecoDe(it.id)} saldos={abertos.data} lendo={abertos.isPlaceholderData} />
                ))}
              </Tabela>
            </div>
          )}
          </div>
        </AreaRolavel>
        {lista.total > 0 && (
          <div className="px-3 pb-3 md:px-4">
            <RodapeDaLista total={lista.total} paginas={paginas} />
          </div>
        )}
        {novoMontado && (
          <NovoClienteDialog
            aberto={novoAberto}
            onFechar={() => setNovoAberto(false)}
            telefoneInicial={novoTelefone}
            simular={simular}
          />
        )}
      </section>
    </Card>
  );
}

function LinhaDoContato({
  it,
  agora,
  ativa,
  href,
  saldos,
  lendo,
}: {
  it: ClienteItem;
  agora: number;
  ativa: boolean;
  href: string;
  /** Undefined while the read is on the way. */
  saldos?: Saldos;
  /** `saldos` is still of the rows before. */
  lendo: boolean;
}) {
  const hoje = emConversa(it.lastMessageAt, agora);
  const quem = quemAtende({ pausada: it.pausada, temAtendente: it.temAtendente });
  const n = preenchidos(it).filter(Boolean).length;
  const titulo = it.name ?? prettyPhone(it.phone);

  const frio = diasSemContato(it.lastMessageAt, agora);
  const contato = !it.lastMessageAt
    ? { texto: "Nunca escreveu", sub: null }
    : frio != null
      ? { texto: `Sem contato há ${frio} dias`, sub: null }
      : hoje
      ? {
          texto: `Hoje, ${formatTime(it.lastMessageAt)}`,
          sub:
            quem === "ia"
              ? "IA atendendo"
              : quem === "pessoa"
                ? "Time atendendo"
                : "Ninguém atendendo",
        }
      : { texto: textoUltimoContato(it.lastMessageAt, agora), sub: null };

  return (
    <Linha
      data-slot="clientes-item"
      data-frio={frio != null ? "sim" : undefined}
      aria-current={ativa ? "page" : undefined}
      className={cn(ativa && "bg-[var(--sel-bg)] hover:bg-[var(--sel-bg)]")}
    >
      <Celula papel="nome">
        <span
          aria-hidden
          className={cn("absolute inset-y-0 left-0 w-[3px]", ativa ? "bg-[var(--sel-bar)]" : "bg-transparent")}
        />
        <span className="flex min-w-0 items-center gap-2.5 pl-1.5">
          <AvatarContato size="md" name={it.name} fotoPath={it.fotoPath} />
          <span data-slot="clientes-nome" className="flex min-h-11 min-w-0 flex-col justify-center gap-px @xl:min-h-0">
            <NomeDaLinha nome={titulo} href={href} atual={ativa} />
            <span className="truncate text-legenda text-ink-3">{it.name ? prettyPhone(it.phone) : "Sem nome"}</span>
          </span>
        </span>
      </Celula>

      {/* Stacked, the last contact gets its own line: next to the phone the number of days was cut. */}
      <Celula papel="resto" className="pl-[52px] @xl:pl-2">
        <span data-slot="clientes-contato" className="flex min-w-0 flex-col gap-px">
          <span className="flex items-center gap-1.5 truncate text-legenda text-ink-2 @xl:text-apoio" suppressHydrationWarning>
            <span data-slot="clientes-contato-texto" className="truncate">{contato.texto}</span>
          </span>
          {contato.sub && (
            <span className={cn("flex items-center gap-1 truncate text-legenda max-md:hidden", quem === "ia" ? "text-brand-ink" : "text-ink-2")}>
              {quem === "ia" ? <Sparkles size={13} aria-hidden /> : <UsersRound size={13} aria-hidden />}
              {contato.sub}
            </span>
          )}
        </span>
      </Celula>

      <Celula papel="resto" className={SO_LARGA}>
        <span data-slot="clientes-tags" className="flex min-w-0 flex-wrap gap-1">
          {it.tags.slice(0, 3).map((t) => (
            <span
              key={t.name}
              // Etiqueta preenchida na cor dela (24/11/2026, decisão do dono): a
              // cor é escolha da pessoa, e a bolinha sozinha sumia na lista.
              className="inline-flex max-w-full items-center gap-1 truncate rounded-md px-1.5 py-px text-legenda font-semibold"
              style={{ background: coresDoRotulo(t.color ?? "gray").surface, color: coresDoRotulo(t.color ?? "gray").ink }}
            >
              <span
                aria-hidden
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: tagColor(t.color ?? "gray") }}
              />
              <span className="truncate">{t.name}</span>
            </span>
          ))}
          {it.tags.length > 3 && (
            <span className="text-legenda text-ink-3">+{it.tags.length - 3}</span>
          )}
        </span>
      </Celula>

      {/* Invites, never charges: plain text, no warning color. */}
      <Celula papel="resto" className={SO_LARGA}>
        <span data-slot="clientes-medidor" className="block text-apoio text-ink-2">
          {n === 3 ? "Completo" : `${n} de 3 preenchidos`}
        </span>
      </Celula>

      <Celula papel="valor">
        <span data-slot="clientes-aberto" className="block">
          <EmAberto saldos={saldos} lendo={lendo} phone={it.phone} />
        </span>
      </Celula>
    </Linha>
  );
}

type Saldos = Record<string, NonNullable<ClienteItem["deve"]>>;

/** What the contact owes; how much of it is late, under it. */
function EmAberto({ saldos, lendo, phone }: { saldos?: Saldos; lendo: boolean; phone: string }) {
  const s = saldos?.[phone];
  // Not read yet is not "no charge".
  if (!saldos || (lendo && !s)) return null;
  // A charge with nothing owed nor paid is a courtesy, or a success fee still open.
  if (!s?.saldo) return <span className="text-legenda text-ink-3 @xl:text-apoio">{!s ? "Sem cobrança" : s.pago ? "Tudo pago" : "Nada em aberto"}</span>;
  return (
    <span className="flex flex-col items-end whitespace-nowrap tabular-nums">
      <span className="text-corpo font-semibold">{dinheiro(s.saldo)}</span>
      {s.atrasado > 0 && <span className="text-legenda text-danger-ink">{dinheiro(s.atrasado)} atrasado</span>}
    </span>
  );
}

// With a card open the box is narrower: the tags and the form progress leave.
const SO_LARGA = "hidden @xl:hidden @4xl:table-cell";
const COLUNAS: Coluna[] = [
  { titulo: "Contato" },
  { titulo: "Último contato", largura: "w-[150px]" },
  { titulo: "Etiquetas", largura: `${SO_LARGA} w-[260px]` },
  { titulo: "Cadastro", largura: `${SO_LARGA} w-[140px]` },
  { titulo: "Em aberto", largura: "w-[142px]", direita: true },
];

function Vazio({
  titulo,
  texto,
  children,
}: {
  titulo: string;
  texto: string;
  children?: React.ReactNode;
}) {
  return (
    <EstadoVazio
      data-slot="clientes-vazio"
      icone={UsersRound}
      titulo={titulo}
      texto={texto}
    >
      {children}
    </EstadoVazio>
  );
}
