"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, CalendarX2, Megaphone, MessageCircleWarning, RefreshCw } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { agoraMs } from "@/lib/periodo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import BotaoDeFiltro from "@/components/BotaoDeFiltro";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { CampoBusca } from "@/components/ui/campo-busca";
import { AreaRolavel, DISSOLVER_LISTA } from "@/components/ui/dissolver-rolagem";
import { cn } from "@/lib/utils";
import { diaMesHoraSP } from "@/lib/fuso";
import { useDebounce } from "@/lib/use-debounce";
import { Celula, Linha, NomeDaLinha, RodapeDaLista, Tabela, type Coluna } from "@/components/tabela";
import { useListaDaCentral, type PrimeiraDoServidor } from "@/features/central/hooks/useCentral";
import { useListaNaUrl } from "./na-url";
import { custoCurto, type Cambio } from "@/lib/cambio";
import { useCambio, type CambioDaTela } from "@/lib/use-cambio";
import {
  FILTROS_DE_SITUACAO,
  textoDosLembretesComFalha,
  textoDosPedidosAbertos,
  type FiltroDeSituacao,
} from "@/lib/admin-alertas";
import {
  fonteEmpresasDaApi,
  fonteEmpresasDaMemoria,
  type EmpresaItem,
  type FonteEmpresas,
  type ParamsEmpresas,
} from "@/lib/admin-empresas";
import {
  AvatarCliente,
  ChipAlerta,
  MedidorDoLimite,
  SeloSituacao,
  linhaDoPlano,
  textoDoAgente,
} from "@/features/central/components/pecas";

// LISTA DE CLIENTES DA CENTRAL DO DONO (docs/plano-central-clientes.md, entrega 1).
//
// Tabela com páginas numeradas, 10 por vez (`useListaDaCentral`, cache de dados); busca por nome, filtro
// de situação e página na URL (`?q=`, `?situacao=`, `?pagina=`), lidos
// no SERVIDOR (busca com debounce). Sem realtime (decisão do plano): a volta do foco e o botão
// "Atualizar" revalida o que está na tela. A linha inteira abre o detalhe. O
// limite de IA se edita no detalhe, na aba "Ações".
//
// A situação se filtra por UM botão de ícone ao lado da busca, que abre a lista de
// situações e mostra um "1" quando há filtro (eram sete chips ocupando uma linha
// inteira). A linha é aberta por um `Link`: no navegador de produção o Next já busca o esqueleto
// do detalhe (`clientes/[id]/loading.tsx`) quando a linha aparece, e o clique mostra
// a tela na hora.
export default function ListaCentral({
  inicial,
  previewTodas,
  hrefModelo = "/clientes/{id}",
  cambio: cambioDaTela = null,
}: {
  /** A página que o servidor já buscou, e para qual recorte; nula quando a leitura falhou. */
  inicial: PrimeiraDoServidor | null;
  /** Preview `/design/clientes`: a lista roda sobre a memória. */
  previewTodas?: EmpresaItem[];
  /** Para onde a linha leva; o preview aponta para o detalhe de mentira. */
  hrefModelo?: string;
  /**
   * A cotação PTAX do dólar (o custo sai em reais): pronta, `null` (indisponível, os custos ficam em US$) ou a
   * promessa de uma que ainda está sendo buscada (a página não espera por ela, `useCambio`).
   */
  cambio?: CambioDaTela;
}) {
  const { cambio, buscando: cambioBuscando } = useCambio(cambioDaTela);
  // A busca vai para a URL a cada tecla (o nuqs junta as escritas) e só a LEITURA espera o atraso:
  // escrever a URL depois do atraso cancelaria uma navegação já começada (Contatos, 15/11/2026).
  const { q, situacao, pagina, setU } = useListaNaUrl();
  // Another search or filter starts again at page 1.
  const setQ = (v: string) => void setU({ q: v || null, pagina: null });
  const setSituacao = (v: FiltroDeSituacao | null) => void setU({ situacao: v, pagina: null });
  const busca = useDebounce(q.trim(), 300);

  const fonte = useMemo<FonteEmpresas>(
    () => (previewTodas ? fonteEmpresasDaMemoria(previewTodas) : fonteEmpresasDaApi()),
    [previewTodas]
  );
  const params = useMemo<ParamsEmpresas>(() => ({ busca, situacao }), [busca, situacao]);
  // O que o servidor leu vale só para o recorte que ele leu (e só na primeira montagem).
  const [doServidor] = useState(inicial);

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
  const lista = useListaDaCentral(fonte, params, paginas, doServidor, q.trim() === busca);
  const { itens, total } = lista;
  const carregando = lista.isFetching;
  const semNada = !lista.isFetching && !lista.isPlaceholderData && total === 0;
  const revalidar = () => lista.refetch();

  const temBusca = busca.length > 0;

  return (
    <Card asChild variant="pagina" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <section aria-label="Clientes">
        <div className="border-b border-line px-4 pb-3 pt-4 md:px-5">
          <div className="flex items-center gap-2">
            <h1 className="text-pagina">Clientes</h1>
            <Button asChild variant="outline" size="control" className="ml-auto max-md:h-11" data-slot="central-campanhas">
              <Link href="/campanhas">
                <Megaphone size={14} />
                Campanhas
              </Link>
            </Button>
            <Button
              variant="outline"
              size="control"
              className="max-md:h-11"
              data-slot="central-atualizar"
              carregando={carregando}
              onClick={() => void revalidar()}
            >
              <RefreshCw size={14} />
              Atualizar
            </Button>
          </div>
          <p className="mt-1 text-legenda text-ink-3">
            As empresas que usam o CRM. Uso de IA do mês (fuso de São Paulo), custo estimado pela tabela oficial de
            preços
            {cambio
              ? ", em reais pela PTAX do Banco Central"
              : cambioBuscando
                ? ", em US$ por enquanto (buscando a cotação do dólar)"
                : ", em US$ (a cotação do dólar está indisponível agora)"}
            .
          </p>
          <div className="mt-3 flex items-center gap-2">
            <CampoBusca
              className="min-w-0 flex-1 md:max-w-[420px]"
              valor={q}
              aoMudar={setQ}
              placeholder="Buscar cliente pelo nome"
              rotulo="Buscar clientes"
              aoLimpar={() => setQ("")}
              mostrarLimpar={q !== ""}
            />
            <BotaoDeFiltro
              slot="central-filtro"
              className="max-md:size-11"
              largura="w-52"
              ativos={situacao ? 1 : 0}
              rotulo={
                situacao
                  ? `Filtrar por situação: ${FILTROS_DE_SITUACAO.find((f) => f.chave === situacao)?.rotulo}`
                  : "Filtrar por situação"
              }
              grupos={[
                {
                  titulo: "Situação",
                  opcoes: [
                    { chave: "todos", rotulo: "Todos", marcado: situacao === null, aoEscolher: () => setSituacao(null) },
                    ...FILTROS_DE_SITUACAO.map((f) => ({
                      chave: f.chave,
                      rotulo: f.rotulo,
                      marcado: situacao === f.chave,
                      aoEscolher: () => setSituacao(f.chave),
                    })),
                  ],
                },
              ]}
            />
          </div>
        </div>

        <AreaRolavel tamanho={DISSOLVER_LISTA} className="min-h-0 flex-1">
          <div ref={topo}>
          {semNada ? (
            <EstadoVazio
              data-slot="central-vazio"
              icone={Building2}
              titulo={
                temBusca
                  ? `Nenhum cliente para “${busca}”`
                  : situacao
                    ? "Nenhum cliente nesta situação"
                    : "Nenhum cliente ainda"
              }
              texto={
                temBusca
                  ? "A busca olha o nome do cliente."
                  : situacao
                    ? "Escolha outra situação ou volte para Todos."
                    : "Quem se cadastrar no CRM aparece aqui."
              }
            />
          ) : lista.data === undefined ? (
            <p data-slot="central-carregando" className="px-5 py-3 text-legenda text-ink-3">
              Carregando…
            </p>
          ) : (
            <div data-slot="central-lista" className="px-3 md:px-4">
              <Tabela rotulo="Clientes" colunas={COLUNAS} corte="ampla" esmaecida={lista.isPlaceholderData}>
                {itens.map((e) => (
                  <LinhaDaEmpresa key={e.id} e={e} href={hrefModelo.replace("{id}", e.id)} cambio={cambio} />
                ))}
              </Tabela>
            </div>
          )}
          </div>
        </AreaRolavel>
        {total > 0 && (
          <div className="px-3 pb-3 md:px-4">
            <RodapeDaLista total={total} paginas={paginas} />
          </div>
        )}
      </section>
    </Card>
  );
}


/**
 * O ícone dos pedidos de ajuda abertos (27/10/2026, dono): aparece com UM pedido
 * aberto, e o texto do balão é o da regra (`textoDosPedidosAbertos`). Âmbar porque
 * é "alguém espera por você", o mesmo sentido do âmbar em Pedidos. O texto vai
 * também em `aria-label`: no celular não há ponteiro para abrir o balão.
 * Clicar nele abre o detalhe na aba Atendimento, já na seção "Pedidos em aberto"
 * (`?aba=atendimento#pedidos`); o resto da linha continua abrindo a Visão geral.
 */
function IconeDePedidos({ e, href }: { e: EmpresaItem; href: string }) {
  const router = useRouter();
  const texto = textoDosPedidosAbertos(e.pedidos, agoraMs());
  if (!texto) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={texto}
          data-slot="central-pedidos"
          data-abertos={e.pedidos.abertos}
          // Fica dentro do link da linha (um link não pode morar em outro), então o clique
          // troca o destino da linha pelo bloco de pedidos.
          onClick={(ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            // A seção "Pedidos em aberto" mora na aba Atendimento do detalhe.
            const destino = new URL(href, window.location.origin);
            destino.searchParams.set("aba", "atendimento");
            destino.hash = "pedidos";
            router.push(`${destino.pathname}${destino.search}${destino.hash}`);
          }}
          // Above the link stretched over the row.
          className="relative z-10 flex shrink-0 items-center text-warn-ink"
        >
          <MessageCircleWarning size={15} />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="whitespace-nowrap" suppressHydrationWarning>
        {texto}
      </TooltipContent>
    </Tooltip>
  );
}

/** Lembretes da agenda que não saíram (28/10/2026, dono): mesmo desenho do ícone de pedidos. */
function IconeDeLembretes({ e }: { e: EmpresaItem }) {
  const texto = textoDosLembretesComFalha(e.lembretes, agoraMs());
  if (!texto) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="img" aria-label={texto} data-slot="central-lembretes" data-falhas={e.lembretes.falhas} className="relative z-10 flex shrink-0 items-center text-warn-ink">
          <CalendarX2 size={15} />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="whitespace-nowrap" suppressHydrationWarning>
        {texto}
      </TooltipContent>
    </Tooltip>
  );
}


const COLUNAS: Coluna[] = [
  { titulo: "Cliente" },
  { titulo: "Situação", largura: "w-32" },
  { titulo: "WhatsApp", largura: "w-32" },
  { titulo: "Agente", largura: "w-28" },
  { titulo: "Uso de IA no mês", largura: "w-44" },
  { titulo: "Última atividade", largura: "w-32" },
];

/** Stacked, the label says which column the value is from. */
const SO_EMPILHADA = "@4xl:hidden";

function LinhaDaEmpresa({ e, href, cambio }: { e: EmpresaItem; href: string; cambio: Cambio | null }) {
  const custo = custoCurto(e.custoUsd, cambio);
  const principal = e.alertas[0];
  return (
    <Linha corte="ampla" className="grid-cols-[auto_minmax(0,1fr)_auto]" data-slot="central-cliente" data-estado={e.estado} data-alerta={principal?.chave}>
      <Celula papel="nome" corte="ampla" className="col-span-2">
        <span className="flex min-w-0 items-center gap-2.5">
          <AvatarCliente e={e} size="md" className="max-md:hidden" />
          <span className="flex min-w-0 flex-col gap-1">
            <span className="flex min-w-0 items-center gap-1.5">
              <span data-slot="central-nome" className="flex min-w-0">
                <NomeDaLinha nome={e.nome} href={href} />
              </span>
              <IconeDePedidos e={e} href={href} />
              <IconeDeLembretes e={e} />
            </span>
            <span className="truncate text-legenda text-ink-3">{linhaDoPlano(e)}</span>
            {principal && <ChipAlerta alerta={principal} className="self-start" />}
          </span>
        </span>
      </Celula>

      <Celula papel="valor" corte="ampla" className="col-start-3 @4xl:text-left">
        <span className="flex min-w-0 flex-col items-end gap-0.5 @4xl:items-start">
          <SeloSituacao situacao={e.situacao} />
          {e.situacao.detalhe && <span className="max-w-40 truncate text-legenda text-ink-3">{e.situacao.detalhe}</span>}
        </span>
      </Celula>

      {/* Stacked: WhatsApp and Agente share a line, and so do the cost (under the meter) and the last activity. */}
      <Celula papel="resto" corte="ampla" className="row-start-2 pt-1.5 @4xl:pt-2">
        <span data-slot="central-whatsapp" className="text-apoio text-ink-2">
          <span className={cn("text-legenda text-ink-3", SO_EMPILHADA)}>WhatsApp: </span>
          {e.temInstancia ? "Instância criada" : "Sem WhatsApp"}
        </span>
      </Celula>

      <Celula papel="resto" corte="ampla" className="col-span-2 col-start-2 row-start-2 pt-1.5 @4xl:pt-2">
        <span data-slot="central-agente" className="text-apoio text-ink-2">
          <span className={cn("text-legenda text-ink-3", SO_EMPILHADA)}>Agente: </span>
          {textoDoAgente(e)}
        </span>
      </Celula>

      <Celula papel="resto" corte="ampla" className="col-span-3 row-start-3 pt-1">
        <span className="flex min-w-0 flex-col gap-1">
          <MedidorDoLimite e={e} />
          <span data-slot="central-custo" className="text-legenda tabular-nums text-ink-3">
            {custo ?? "Sem preço do modelo"}
          </span>
        </span>
      </Celula>

      <Celula papel="resto" corte="ampla" className="col-span-3 row-start-3 self-end justify-self-end whitespace-nowrap">
        <span data-slot="central-atividade" className="block text-legenda text-ink-3" suppressHydrationWarning>
          <span className={SO_EMPILHADA}>Última atividade: </span>
          {e.ultimaAtividade ? diaMesHoraSP(e.ultimaAtividade) : "Nenhuma"}
        </span>
      </Celula>
    </Linha>
  );
}
