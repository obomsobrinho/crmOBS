"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronRight, Download, FileSpreadsheet, Heart, Loader2, MapPin, Pencil, Plus, Search, Star, Trash2, X } from "lucide-react";
import BotaoDeFiltro from "@/components/BotaoDeFiltro";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Aviso } from "@/components/ui/aviso";
import { Medidor } from "@/components/ui/medidor";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { mascaraTelefoneBR, numeroBR, pct, plural } from "@/lib/format";
import { diaMesHoraSP } from "@/lib/fuso";
import {
  FAIXAS_DE_NOTA,
  MINIMOS_DE_AVALIACOES,
  ROTULO_DA_BUSCA,
  ROTULO_DO_SITE,
  estadoNoMapa,
  resumoDasOpcoes,
  textoDoDiaDeEnvio,
  textoDoLocal,
  tipoDoTelefone,
  type DiaDeEnvio,
  type FiltroDeSiteDaBusca,
  type FiltroDeTelefone,
  type MinimoDeAvaliacoes,
  type NotaMinima,
  type ResumoDaBase,
  type SemanaContada,
  type SituacaoDaBusca,
} from "@/features/campanhas/regras";
import { useDebounce } from "@/lib/use-debounce";
import { ApagarBusca, RemoverLead } from "./Apagar";
import { FaixaDeNumeros } from "./faixa";
import FichaDoLead from "./FichaDoLead";
import { CabecalhoDoGrafico, Rosca } from "./graficos";
import { CartaoDeRanking, FunilDaBase, OndeEstao } from "./ranking";
import { SeloDaBusca, SeloDaPontuacao, TextoDoSite, TopoDeDetalhe, haQuanto } from "./pecas";
import { BarraDaTabela, BotaoDeApagarDaLinha, CabecalhoDaTabela, CorpoDaTabela, RodapeDaTabela, useLeitura, usePaginaDaFonte } from "./tabela";
import {
  semHistorico,
  sinaisDoLead,
  somaDe,
  type Busca,
  type BuscaDaTabela,
  type CampanhaEditavel,
  type ContagemDaBusca,
  type FiltroDosLeads,
  type FonteDeCampanhas,
  type InicialDaCentral,
  type Lead,
  type LeadDaTabela,
  type Pagina,
  type RecorteDosLeads,
  type Totais,
} from "./tipos";

// O importador de planilha só aparece quando o dono pede: carrega sob demanda (B8).
const ImportarPlanilha = dynamic(() => import("./ImportarPlanilha"));

// LEADS, a base: o painel no topo (quantos, onde, quantos já contatados e quem
// respondeu) e embaixo a tabela, por busca ou com todos os leads, 10 por página,
// com busca digitando e o botão de filtro. A busca abre o detalhe com os leads dela.
// Tudo lido da fonte: páginas e contas no servidor, nunca a base no navegador.

// O mapa (Leaflet) só carrega no navegador e só no detalhe de uma busca.
const MapaDaBusca = dynamic(() => import("./MapaDaBusca"), { ssr: false });

/** De quanto em quanto tempo a tabela relê uma busca que ainda está rodando na fonte. */
const RELER_BUSCA_MS = 10_000;

// ── O painel da base ────────────────────────────────────────────────────

type Semana = SemanaContada;

const pontosDaSemana = (semanas: Semana[]) =>
  semanas.map((s) => ({ chave: s.inicio, rotulo: `Semana de ${s.inicio.slice(8, 10)}/${s.inicio.slice(5, 7)}`, valor: s.n }));

/** O tipo de telefone em pedaços (celular, fixo, sem): quem pode e quem não pode receber WhatsApp. */
const partesDoTelefone = (r: ResumoDaBase) => [
  { chave: "celular", rotulo: "Celular", n: r.porTelefone.celular, cor: "var(--chart-1)" },
  { chave: "fixo", rotulo: "Fixo", n: r.porTelefone.fixo, cor: "var(--chart-rampa-2)" },
  { chave: "sem", rotulo: "Sem", n: r.porTelefone.sem, cor: "var(--chart-barra-neutra)" },
];

/**
 * O painel da base. Cada número com o desenho que combina com ele (dono, 29/10/2026: "tem tantos
 * gráficos bacanas, vamos ser criativos"): leads novos por semana em área, o tipo de telefone em pedaços,
 * os envios por semana em colunas e a taxa de resposta num anel.
 */
function PainelDaBase({
  r,
  novosPorSemana,
  enviosPorSemana,
}: {
  r: ResumoDaBase;
  novosPorSemana: Semana[];
  enviosPorSemana: Semana[];
}) {
  const funil = [
    { chave: "base", rotulo: "Na base", n: r.total },
    { chave: "celular", rotulo: "Com celular", n: r.comCelular },
    { chave: "contatados", rotulo: "Contatados", n: r.contatados },
    { chave: "responderam", rotulo: "Responderam", n: r.responderam },
  ];
  return (
    <div className="flex flex-col gap-4" data-slot="leads-painel">
      <FaixaDeNumeros
        celulas={[
          {
            chave: "base",
            rotulo: "Na base",
            valor: numeroBR(r.total),
            frase: `em ${numeroBR(r.porCidade.length)} ${plural(r.porCidade.length, "cidade", "cidades")}`,
            desenho: { tipo: "area", nome: "Leads novos", pontos: pontosDaSemana(novosPorSemana) },
          },
          {
            chave: "celular",
            rotulo: "Com celular",
            valor: numeroBR(r.comCelular),
            complemento: `${pct(r.comCelular, r.total)}%`,
            frase: "",
            desenho: { tipo: "partes", partes: partesDoTelefone(r) },
          },
          {
            chave: "contatados",
            rotulo: "Contatados",
            valor: numeroBR(r.contatados),
            complemento: `${pct(r.contatados, r.comCelular)}%`,
            frase: `${numeroBR(r.aContatar)} ainda a contatar`,
            desenho: { tipo: "colunas", nome: "Envios", pontos: pontosDaSemana(enviosPorSemana), destaque: "ultima" },
          },
          {
            chave: "responderam",
            rotulo: "Responderam",
            valor: numeroBR(r.responderam),
            frase: "dos contatados",
            desenho: { tipo: "anel", valor: pct(r.responderam, r.contatados) },
          },
        ]}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <OndeEstao cidades={r.porCidade} segmentos={r.porSegmento} total={r.total} />
        </div>
        <Card variant="conteudo" className="p-5" data-bloco="leads-funil">
          <div className="flex min-h-8 items-center">
            <h3 className="text-rotulo uppercase text-ink-3">Funil da base</h3>
          </div>
          <FunilDaBase passos={funil} />
        </Card>
      </div>
    </div>
  );
}

/**
 * O painel de UMA busca: a faixa (o que veio, a nota média, quanto já foi contatado, as respostas por
 * dia) e uma linha com os bairros, a presença online e a pontuação. Cabe acima da tabela.
 */
function PainelDaBusca({ r, respostasPorDia }: { r: ResumoDaBase; respostasPorDia: DiaDeEnvio[] }) {
  return (
    <div className="flex flex-col gap-4" data-slot="busca-painel">
      <FaixaDeNumeros
        celulas={[
          {
            chave: "achadas",
            rotulo: "Achadas",
            valor: numeroBR(r.total),
            complemento: `${numeroBR(r.comCelular)} com celular`,
            frase: "",
            desenho: { tipo: "partes", partes: partesDoTelefone(r) },
          },
          {
            chave: "nota",
            rotulo: "Nota no Google",
            valor: r.notaMedia === null ? "Sem nota" : r.notaMedia.toFixed(1).replace(".", ","),
            frase: "a média das notas",
            desenho: {
              tipo: "colunas",
              nome: "Leads",
              pontos: FAIXAS_DE_NOTA.map((f) => ({ chave: f.chave, rotulo: f.rotulo, valor: r.porNota[f.chave] })),
            },
          },
          {
            chave: "contatados",
            rotulo: "Contatados",
            valor: numeroBR(r.contatados),
            frase: `${numeroBR(r.aContatar)} ainda a contatar`,
            desenho: { tipo: "anel", valor: pct(r.contatados, r.comCelular) },
          },
          {
            chave: "responderam",
            rotulo: "Responderam",
            valor: numeroBR(r.responderam),
            complemento: r.contatados > 0 ? `${pct(r.responderam, r.contatados)}%` : undefined,
            frase: "dos contatados",
            desenho: {
              tipo: "area",
              nome: "Respostas",
              pontos: respostasPorDia.map((d) => ({ chave: d.dia, rotulo: textoDoDiaDeEnvio(d.dia), valor: d.responderam })),
            },
          },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <CartaoDeRanking titulo="Por bairro" grupos={r.porBairro} total={r.total} unidade={["bairro", "bairros"]} bloco="busca-bairros" />
        <Card variant="conteudo" className="p-5" data-bloco="busca-site">
          <CabecalhoDoGrafico titulo="Presença online" />
          <Rosca
            compacta
            nome="Leads por presença online"
            unidade={["lead", "leads"]}
            fatias={[
              { chave: "nao", rotulo: ROTULO_DO_SITE.nao, n: r.porSite.nao, fill: "var(--chart-rampa-4)" },
              { chave: "so_rede_social", rotulo: ROTULO_DO_SITE.so_rede_social, n: r.porSite.so_rede_social, fill: "var(--chart-rampa-2)" },
              { chave: "sim", rotulo: ROTULO_DO_SITE.sim, n: r.porSite.sim, fill: "var(--chart-barra-neutra)" },
            ]}
          />
        </Card>
        <Card variant="conteudo" className="p-5" data-bloco="busca-pontuacao">
          <CabecalhoDoGrafico titulo="Pontuação" />
          <Rosca
            compacta
            nome="Leads por pontuação"
            unidade={["lead", "leads"]}
            fatias={[
              { chave: "alta", rotulo: "Alta", n: r.porFaixa.alta, fill: "var(--chart-rampa-4)" },
              { chave: "media", rotulo: "Média", n: r.porFaixa.media, fill: "var(--chart-rampa-2)" },
              { chave: "baixa", rotulo: "Baixa", n: r.porFaixa.baixa, fill: "var(--chart-barra-neutra)" },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}

// ── A tabela de buscas ──────────────────────────────────────────────────

const GRADE_BUSCAS =
  "xl:grid xl:grid-cols-[minmax(0,2.2fr)_110px_repeat(3,minmax(0,0.8fr))_minmax(0,1.4fr)_minmax(0,0.9fr)_20px] xl:items-center xl:gap-5";

function LinhaDaBusca({
  busca,
  contagem,
  agora,
  abrir,
  apagar,
}: {
  busca: BuscaDaTabela;
  contagem: ContagemDaBusca;
  agora: number;
  abrir: () => void;
  apagar: () => void;
}) {
  const pronta = busca.situacao === "pronta";
  return (
    <li className="flex items-center">
      <Button
        variant="linha"
        size="none"
        onClick={abrir}
        disabled={!pronta}
        data-slot="busca-linha"
        data-busca={busca.id}
        className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-2 rounded-none px-5 py-3.5 text-left disabled:cursor-default disabled:opacity-100 ${GRADE_BUSCAS}`}
      >
        <span className="min-w-0 basis-full xl:basis-auto">
          <span className="block truncate text-corpo font-semibold text-ink first-letter:uppercase">{busca.termo}</span>
          {busca.cidade && (
            <span className="flex items-center gap-1 truncate text-legenda text-ink-3">
              <MapPin size={12} aria-hidden />
              {busca.cidade}
            </span>
          )}
        </span>
        <span>
          <SeloDaBusca situacao={busca.situacao} />
        </span>
        {pronta ? (
          <>
            {(
              [
                ["Achadas", contagem.total],
                ["Com celular", contagem.comCelular],
                ["Bons", contagem.bons],
              ] as const
            ).map(([rotulo, n]) => (
              <span key={rotulo} className="text-apoio tabular-nums text-ink">
                <span className="mr-1 text-legenda text-ink-3 xl:hidden">{rotulo}</span>
                {numeroBR(n)}
              </span>
            ))}
            <span className="flex min-w-[140px] flex-1 flex-col gap-1.5 xl:min-w-0">
              <span className="text-legenda tabular-nums text-ink-2">
                <span className="font-semibold text-ink">{numeroBR(contagem.contatados)}</span> de {numeroBR(contagem.comCelular)}
                {contagem.responderam > 0 && <span className="text-ink-3"> · {numeroBR(contagem.responderam)} responderam</span>}
              </span>
              <Medidor
                valor={pct(contagem.contatados, Math.max(1, contagem.comCelular))}
                tom="marca"
                rotulo={`${contagem.contatados} de ${contagem.comCelular} contatados`}
              />
            </span>
          </>
        ) : (
          <span className="flex items-center gap-2 text-apoio text-ink-2 xl:col-span-4">
            {busca.situacao === "buscando" ? (
              <>
                <Loader2 size={14} aria-hidden className="animate-spin text-ink-3 motion-reduce:animate-none" />
                Procurando empresas
              </>
            ) : (
              busca.erro
            )}
          </span>
        )}
        <span className="text-legenda text-ink-3">{haQuanto(busca.criadaEm, agora)}</span>
        {pronta ? <ChevronRight size={16} aria-hidden className="ml-auto text-ink-3 xl:ml-0" /> : <span />}
      </Button>
      <BotaoDeApagarDaLinha rotulo={`Apagar a lista ${busca.termo}`} aoClicar={apagar} slot="busca-apagar" />
    </li>
  );
}

const SITUACOES_DA_BUSCA: SituacaoDaBusca[] = ["pronta", "buscando", "falhou"];

function TabelaDeBuscas({
  esquerda,
  fonte,
  versao,
  contagens,
  inicial,
  agora,
  abrir,
  aoMudar,
}: {
  esquerda: React.ReactNode;
  fonte: FonteDeCampanhas;
  versao: number;
  contagens: Record<SituacaoDaBusca, number> | null;
  /** A primeira página que o servidor já leu (recorte padrão). */
  inicial: Pagina<BuscaDaTabela> | null;
  agora: number;
  abrir: (id: string) => void;
  /** Uma busca da página saiu de "buscando", ou uma lista foi apagada: o painel e as contagens leem de novo. */
  aoMudar: () => void;
}) {
  const [apagando, setApagando] = useState<BuscaDaTabela | null>(null);
  const [q, setQ] = useState("");
  const busca = useDebounce(q.trim(), 300);
  const [situacao, setSituacao] = useState<SituacaoDaBusca | null>(null);
  const ler = useCallback((pagina: number) => fonte.buscas({ texto: busca, situacao, pagina }), [fonte, busca, situacao]);
  const tabela = usePaginaDaFonte("buscas", `${busca}|${situacao ?? ""}`, ler, versao, inicial);
  const { itens, recarregar } = tabela;
  const buscando = itens.filter((b) => b.situacao === "buscando").map((b) => b.id);
  const chaveBuscando = buscando.join(",");

  // Uma busca rodando na fonte: relê a página de tempos em tempos (aba visível), sem tempo real.
  useEffect(() => {
    if (!chaveBuscando) return;
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") recarregar();
    }, RELER_BUSCA_MS);
    return () => window.clearInterval(t);
  }, [chaveBuscando, recarregar]);
  // Terminou = uma busca que estava "buscando" voltou numa leitura com outra situação
  // (sumir da página, por trocar de página ou de filtro, não é terminar).
  const rodando = useRef(new Set<string>());
  useEffect(() => {
    const terminou = itens.some((b) => b.situacao !== "buscando" && rodando.current.has(b.id));
    for (const b of itens) {
      if (b.situacao === "buscando") rodando.current.add(b.id);
      else rodando.current.delete(b.id);
    }
    if (terminou) aoMudar();
  }, [itens, aoMudar]);
  const todas = somaDe(contagens);

  return (
    <>
      <BarraDaTabela
        busca={q}
        aoBuscar={setQ}
        placeholder="Nome da busca ou cidade"
        rotuloDaBusca="Buscar pelo nome da busca ou pela cidade"
        filtro={
          <BotaoDeFiltro
            slot="buscas-filtro"
            ativos={situacao ? 1 : 0}
            rotulo={situacao ? `Filtrar buscas: ${ROTULO_DA_BUSCA[situacao]}` : "Filtrar buscas"}
            grupos={[
              {
                titulo: "Situação",
                opcoes: [
                  { chave: "todas", rotulo: "Todas", contagem: todas, marcado: situacao === null, aoEscolher: () => setSituacao(null) },
                  ...SITUACOES_DA_BUSCA.map((s) => ({
                    chave: s,
                    rotulo: ROTULO_DA_BUSCA[s],
                    contagem: contagens?.[s] ?? 0,
                    marcado: situacao === s,
                    aoEscolher: () => setSituacao(s),
                  })),
                ],
              },
            ]}
          />
        }
      >
        {esquerda}
      </BarraDaTabela>
      <CabecalhoDaTabela comAcao grade={GRADE_BUSCAS} colunas={["Busca", "Situação", "Achadas", "Com celular", "Bons", "Contatados", "Quando", ""]} />
      <CorpoDaTabela
        lido={tabela.lido}
        erro={tabela.erro}
        recarregar={recarregar}
        quantas={itens.length}
        vazio={busca ? `Nenhuma busca com "${q.trim()}".` : "Nenhuma busca nesta situação."}
      >
        <ul className="divide-y divide-line-soft" data-slot="leads-buscas">
          {itens.map((b) => (
            <LinhaDaBusca key={b.id} busca={b} contagem={b.contagem} agora={agora} abrir={() => abrir(b.id)} apagar={() => setApagando(b)} />
          ))}
        </ul>
      </CorpoDaTabela>
      <RodapeDaTabela pagina={tabela.pagina} total={tabela.total} aoMudar={tabela.setPagina} slot="buscas" lido={tabela.lido} />
      <ApagarBusca busca={apagando} fonte={fonte} aoFechar={() => setApagando(null)} aoApagar={aoMudar} />
    </>
  );
}

// ── A tabela de leads (todos, ou os de uma busca) ──────────────────────

type Filtro = FiltroDosLeads;

const FILTROS: { chave: Filtro; rotulo: string }[] = [
  { chave: "nao_contatados", rotulo: "Não contatados" },
  { chave: "bons", rotulo: "Marcados como bons" },
  { chave: "nao_reivindicado", rotulo: "Perfil não reivindicado" },
];

// Os filtros que saíram da Nova busca (02/11/2026): a busca traz tudo e a tabela filtra.
const SITES: { valor: FiltroDeSiteDaBusca; rotulo: string }[] = [
  { valor: "todos", rotulo: "Com ou sem site" },
  { valor: "sem_site", rotulo: "Sem site próprio" },
  { valor: "com_site", rotulo: "Com site próprio" },
];
// Dono, 05/11/2026: empresa sem telefone não faz sentido na lista, e só o celular entra em campanha.
const TELEFONES: { valor: FiltroDeTelefone; rotulo: string }[] = [
  { valor: "todos", rotulo: "Com ou sem telefone" },
  { valor: "celular", rotulo: "Com celular (entra em campanha)" },
  { valor: "fixo", rotulo: "Só fixo (não entra em campanha)" },
  { valor: "sem", rotulo: "Sem telefone" },
];
const NOTAS: { valor: NotaMinima; rotulo: string }[] = [
  { valor: null, rotulo: "Qualquer nota" },
  { valor: 3.5, rotulo: "3,5 ou mais" },
  { valor: 4, rotulo: "4 ou mais" },
  { valor: 4.5, rotulo: "4,5 ou mais" },
];
const AVALIACOES = MINIMOS_DE_AVALIACOES.map((m) => ({ valor: m, rotulo: m === null ? "Qualquer quantidade" : `${m} ou mais` }));

const GRADE_LEADS =
  "xl:grid xl:grid-cols-[minmax(0,2fr)_104px_110px_minmax(150px,1fr)_56px_minmax(0,1.6fr)_148px] xl:items-center xl:gap-4";

function Telefone({ telefone, editar }: { telefone: string | null; editar: (() => void) | null }) {
  const tipo = tipoDoTelefone(telefone);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {telefone ? (
        <>
          <span className="whitespace-nowrap tabular-nums text-ink-2">{mascaraTelefoneBR(telefone)}</span>
          {tipo !== "celular" && (
            <Badge variant="estado-aviso" title="Não entra em campanha" data-slot="lead-telefone-invalido">
              {tipo === "fixo" ? "Fixo" : "Inválido"}
            </Badge>
          )}
        </>
      ) : (
        <Badge variant="estado-aviso">Sem telefone</Badge>
      )}
      {editar && tipo !== "celular" && (
        <Button variant="ghost" size="icon-chrome" aria-label="Adicionar celular" title="Adicionar celular" onClick={editar} data-slot="lead-adicionar-celular">
          <Pencil aria-hidden />
        </Button>
      )}
    </span>
  );
}

function LinhaDoLead({
  lead,
  marcar,
  abrirFicha,
  editarTelefone,
  destacada,
  verNoMapa,
  remover,
}: {
  lead: LeadDaTabela;
  marcar: (m: Lead["marcacao"]) => void;
  /** Abre a confirmação de tirar o lead; null = ele não pode sair daqui (Todos os leads, já contatado). */
  remover: (() => void) | null;
  abrirFicha: () => void;
  /** Abre a ficha no campo do telefone; null = o número deste lead não muda (já tem histórico). */
  editarTelefone: (() => void) | null;
  /** O pino deste lead foi clicado no mapa. */
  destacada: boolean;
  /** Só no detalhe de uma busca, e só para lead com coordenadas. */
  verNoMapa: (() => void) | null;
}) {
  const { respondeu } = lead;
  const descartado = lead.marcacao === "descartado";
  const bom = lead.marcacao === "bom";
  return (
    <li
      data-slot="lead-linha"
      data-lead={lead.id}
      data-marcacao={lead.marcacao ?? "nenhuma"}
      data-destaque={destacada || undefined}
      ref={(el) => {
        if (el && destacada) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }}
      className={`flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3.5 data-[destaque]:bg-[var(--active-bg)] ${GRADE_LEADS} ${descartado ? "opacity-55" : ""}`}
    >
      <div className="min-w-0 basis-full xl:basis-auto">
        <Button variant="nu" size="none" onClick={abrirFicha} className="block max-w-full truncate text-left text-corpo font-semibold text-ink hover:underline" data-slot="lead-abrir-ficha">
          {lead.nome}
        </Button>
        <p className="truncate text-legenda text-ink-3">
          {lead.bairro}, {lead.cidade}
        </p>
      </div>
      <p
        className="flex items-center gap-1 text-apoio text-ink-2"
        aria-label={lead.nota === null ? "Sem nota" : `Nota ${lead.nota}, ${lead.avaliacoes ?? 0} avaliações`}
      >
        {lead.nota === null ? (
          "Sem nota"
        ) : (
          <>
            <Star size={13} aria-hidden className="text-ink-3" />
            <span className="tabular-nums text-ink">{lead.nota.toFixed(1).replace(".", ",")}</span>
            <span className="tabular-nums text-ink-3">({numeroBR(lead.avaliacoes ?? 0)})</span>
          </>
        )}
      </p>
      <p className="whitespace-nowrap text-apoio">
        <TextoDoSite url={lead.site} />
      </p>
      <div className="text-apoio">
        <Telefone telefone={lead.telefone} editar={editarTelefone} />
      </div>
      <div>
        <SeloDaPontuacao sinais={sinaisDoLead(lead)} pontos={lead.pontuacao} />
      </div>
      <div className="flex min-w-0 flex-wrap gap-1.5">
        {lead.parouEm !== null ? (
          <Badge variant="estado-aviso">Pediu para parar</Badge>
        ) : lead.campanhas.length === 0 ? (
          <span className="text-apoio text-ink-3">Nenhuma</span>
        ) : (
          <>
            {respondeu && <Badge variant="estado-bom">Respondeu</Badge>}
            {lead.campanhas.map((c) => (
              <Badge key={c.id} variant="contorno" data-slot="lead-campanha" className="max-w-full truncate">
                {c.nome || "Campanha sem nome"}
              </Badge>
            ))}
          </>
        )}
      </div>
      <div className="ml-auto flex items-center gap-1 xl:ml-0">
        {verNoMapa && (
          <Button variant="ghost" size="icon-chrome" aria-label={`Ver ${lead.nome} no mapa`} onClick={verNoMapa} data-slot="lead-ver-no-mapa">
            <MapPin aria-hidden />
          </Button>
        )}
        <Button
          variant="alternavel"
          size="chip"
          aria-pressed={bom}
          onClick={() => marcar(bom ? null : "bom")}
          data-slot="lead-marcar-bom"
        >
          <Heart aria-hidden fill={bom ? "currentColor" : "none"} />
          Bom
        </Button>
        {remover && (
          <Button variant="danger-ghost" size="icon-chrome" aria-label={`Tirar ${lead.nome}`} onClick={remover} data-slot="lead-remover">
            <X aria-hidden />
          </Button>
        )}
      </div>
    </li>
  );
}

function TabelaDeLeads({
  esquerda,
  fonte,
  versao,
  buscaId,
  destaque = null,
  focoDoMapa = null,
  verNoMapa = null,
  aoMarcar,
  aoMudar,
}: {
  esquerda: React.ReactNode;
  fonte: FonteDeCampanhas;
  versao: number;
  /** O escopo: todos os leads (null), ou os de uma busca. */
  buscaId: string | null;
  /** O lead destacado (pino ou linha). */
  destaque?: string | null;
  /** Um pino clicado: a tabela vai até a página dele (a chave muda a cada clique). */
  focoDoMapa?: { id: string; vez: number } | null;
  verNoMapa?: ((id: string) => void) | null;
  /** Uma marcação que valeu (o mapa da busca recolore o pino sem reler). */
  aoMarcar?: (id: string, m: Lead["marcacao"]) => void;
  /** Um lead saiu ou ganhou celular: a tabela, o painel e os pinos leem de novo. */
  aoMudar: () => void;
}) {
  const [ficha, setFicha] = useState<LeadDaTabela | null>(null);
  const [fichaNoTelefone, setFichaNoTelefone] = useState(false);
  const [removendo, setRemovendo] = useState<LeadDaTabela | null>(null);
  const [q, setQ] = useState("");
  const busca = useDebounce(q.trim(), 300);
  const [cidade, setCidade] = useState<string | null>(null);
  const [filtros, setFiltros] = useState<Filtro[]>([]);
  const [site, setSite] = useState<FiltroDeSiteDaBusca>("todos");
  const [notaMinima, setNotaMinima] = useState<NotaMinima>(null);
  const [minAvaliacoes, setMinAvaliacoes] = useState<MinimoDeAvaliacoes>(null);
  const [categorias, setCategorias] = useState<string[]>([]);
  const [telefone, setTelefone] = useState<FiltroDeTelefone>("todos");
  const { dados: cidades } = useLeitura(`cidades|${buscaId ?? ""}|${versao}`, () => fonte.cidades(buscaId));
  const { dados: categoriasDoRecorte } = useLeitura(`categorias|${buscaId ?? ""}|${versao}`, () => fonte.categorias(buscaId));
  const recorte = useMemo<RecorteDosLeads>(
    () => ({ buscaId, texto: busca, cidade, filtros, site, notaMinima, minAvaliacoes, categorias, telefone }),
    [buscaId, busca, cidade, filtros, site, notaMinima, minAvaliacoes, categorias, telefone],
  );
  const ler = useCallback((pagina: number) => fonte.leads({ ...recorte, pagina }), [fonte, recorte]);
  const linkDaExportacao = fonte.linkDaExportacao(recorte);
  const tabela = usePaginaDaFonte("leads", JSON.stringify(recorte), ler, versao);
  const { mudarItem, setPagina } = tabela;
  // Um pino clicado leva a tabela até a página do lead, no recorte que está na tela.
  useEffect(() => {
    if (!focoDoMapa) return;
    let vivo = true;
    fonte
      .paginaDoLead(recorte, focoDoMapa.id)
      .then((p) => {
        if (vivo && p !== null) setPagina(p);
      })
      .catch((e) => console.error("leads, página do lead:", e));
    return () => {
      vivo = false;
    };
    // Só um clique novo (a `vez`) move a tabela; mudar o recorte depois não volta ao lead.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the jump answers the click, not later filter changes
  }, [focoDoMapa]);
  const alternar = (f: Filtro) => setFiltros((atual) => (atual.includes(f) ? atual.filter((x) => x !== f) : [...atual, f]));
  const alternarCategoria = (c: string) => setCategorias((atual) => (atual.includes(c) ? atual.filter((x) => x !== c) : [...atual, c]));
  const marcar = useCallback(
    async (id: string, m: Lead["marcacao"]) => {
      // A linha muda na hora; se o servidor recusar, volta ao que era.
      let antes: Lead["marcacao"] = null;
      mudarItem((l) => {
        if (l.id !== id) return l;
        antes = l.marcacao;
        return { ...l, marcacao: m };
      });
      try {
        const salva = await fonte.marcar(id, m);
        mudarItem((l) => (l.id === id ? { ...l, marcacao: salva } : l));
        aoMarcar?.(id, salva);
      } catch (e) {
        console.error("lead, marcar:", e);
        mudarItem((l) => (l.id === id ? { ...l, marcacao: antes } : l));
      }
    },
    [aoMarcar, fonte, mudarItem],
  );

  const abrirFicha = (l: LeadDaTabela, noTelefone: boolean) => {
    setFichaNoTelefone(noTelefone);
    setFicha(l);
  };
  const ativos =
    filtros.length + (cidade ? 1 : 0) + (site !== "todos" ? 1 : 0) + (telefone !== "todos" ? 1 : 0) + (notaMinima !== null ? 1 : 0) + (minAvaliacoes !== null ? 1 : 0) + categorias.length;
  const grupos = [
    {
      titulo: "Mostrar só",
      multiplo: true,
      opcoes: FILTROS.map((f) => ({ chave: f.chave, rotulo: f.rotulo, marcado: filtros.includes(f.chave), aoEscolher: () => alternar(f.chave) })),
    },
    {
      titulo: "Telefone",
      opcoes: TELEFONES.map((t) => ({ chave: `telefone-${t.valor}`, rotulo: t.rotulo, marcado: telefone === t.valor, aoEscolher: () => setTelefone(t.valor) })),
    },
    {
      titulo: "Site",
      opcoes: SITES.map((s) => ({ chave: `site-${s.valor}`, rotulo: s.rotulo, marcado: site === s.valor, aoEscolher: () => setSite(s.valor) })),
    },
    {
      titulo: "Nota no Google",
      opcoes: NOTAS.map((n) => ({ chave: `nota-${n.valor}`, rotulo: n.rotulo, marcado: notaMinima === n.valor, aoEscolher: () => setNotaMinima(n.valor) })),
    },
    {
      titulo: "Avaliações no Google",
      opcoes: AVALIACOES.map((a) => ({
        chave: `avaliacoes-${a.valor}`,
        rotulo: a.rotulo,
        marcado: minAvaliacoes === a.valor,
        aoEscolher: () => setMinAvaliacoes(a.valor),
      })),
    },
    ...(categoriasDoRecorte && categoriasDoRecorte.length > 0
      ? [
          {
            titulo: "Categoria",
            multiplo: true,
            opcoes: categoriasDoRecorte.map((c) => ({
              chave: `categoria-${c.categoria}`,
              rotulo: c.categoria,
              contagem: c.n,
              marcado: categorias.includes(c.categoria),
              aoEscolher: () => alternarCategoria(c.categoria),
            })),
          },
        ]
      : []),
    ...(cidades && cidades.length > 1
      ? [
          {
            titulo: "Cidade",
            opcoes: [
              { chave: "cidade-todas", rotulo: "Todas as cidades", marcado: cidade === null, aoEscolher: () => setCidade(null) },
              ...cidades.map((c) => ({ chave: `cidade-${c}`, rotulo: c, marcado: cidade === c, aoEscolher: () => setCidade(c) })),
            ],
          },
        ]
      : []),
  ];

  return (
    <>
      <BarraDaTabela
        busca={q}
        aoBuscar={setQ}
        placeholder="Nome ou telefone"
        rotuloDaBusca="Buscar lead pelo nome ou telefone"
        filtro={
          <>
            <Button
              variant="alternavel"
              size="chip"
              aria-pressed={filtros.includes("bons")}
              onClick={() => alternar("bons")}
              className="shrink-0"
              data-slot="leads-so-bons"
            >
              <Heart aria-hidden fill={filtros.includes("bons") ? "currentColor" : "none"} />
              Só os bons
            </Button>
            <BotaoDeFiltro
              slot="leads-filtro"
              largura="w-60"
              ativos={ativos}
              rotulo={ativos > 0 ? `Filtrar leads: ${ativos} ligados` : "Filtrar leads"}
              grupos={grupos}
            />
            {linkDaExportacao && (
              <Button asChild variant="outline" size="icon-control" className="shrink-0">
                <a href={linkDaExportacao} download aria-label="Exportar estes leads para Excel" title="Exportar para Excel" data-slot="leads-exportar">
                  <Download size={15} />
                </a>
              </Button>
            )}
          </>
        }
      >
        {esquerda}
      </BarraDaTabela>
      <CabecalhoDaTabela grade={GRADE_LEADS} colunas={["Empresa", "Google", "Site", "Telefone", "Pontos", "Campanhas", ""]} />
      <CorpoDaTabela
        lido={tabela.lido}
        erro={tabela.erro}
        recarregar={tabela.recarregar}
        quantas={tabela.itens.length}
        vazio={busca ? `Nenhum lead com "${q.trim()}".` : "Nenhum lead com esses filtros."}
      >
        <ul className="divide-y divide-line-soft" data-slot="leads-tabela">
          {tabela.itens.map((l) => {
            const livre = semHistorico(l);
            return (
            <LinhaDoLead
              key={l.id}
              lead={l}
              marcar={(m) => marcar(l.id, m)}
              abrirFicha={() => abrirFicha(l, false)}
              editarTelefone={livre ? () => abrirFicha(l, true) : null}
              remover={buscaId || livre ? () => setRemovendo(l) : null}
              destacada={destaque === l.id}
              verNoMapa={verNoMapa && l.detalhes?.lat != null ? () => verNoMapa(l.id) : null}
            />
            );
          })}
        </ul>
      </CorpoDaTabela>
      <RodapeDaTabela pagina={tabela.pagina} total={tabela.total} aoMudar={tabela.setPagina} slot="leads" lido={tabela.lido} />
      <FichaDoLead
        lead={ficha}
        fonte={fonte}
        editarTelefone={fichaNoTelefone}
        aoFechar={() => setFicha(null)}
        aoSalvarTelefone={(novo) => {
          setFicha((f) => (f ? { ...f, telefone: novo } : f));
          aoMudar();
        }}
      />
      <RemoverLead lead={removendo} buscaId={buscaId} fonte={fonte} aoFechar={() => setRemovendo(null)} aoRemover={aoMudar} />
    </>
  );
}

// ── A home da aba e o detalhe da busca ─────────────────────────────────

function HomeDosLeads({
  abas,
  fonte,
  versao,
  totais,
  inicial,
  agora,
  rascunho,
  abrir,
  novaBusca,
  importarPlanilha,
  voltarAoRascunho,
  aoMudar,
}: {
  abas: React.ReactNode;
  fonte: FonteDeCampanhas;
  versao: number;
  totais: Totais | null;
  inicial: InicialDaCentral | null;
  agora: number;
  rascunho: CampanhaEditavel | null;
  abrir: (id: string) => void;
  novaBusca: () => void;
  importarPlanilha: () => void;
  voltarAoRascunho: () => void;
  aoMudar: () => void;
}) {
  const [vista, setVista] = useState<"buscas" | "leads">("buscas");
  const { dados: painel } = useLeitura(`painel-base|${versao}`, () => fonte.painelDaBase(null), inicial?.painel ?? null);
  const nBuscas = somaDe(totais?.buscas);
  const seletorDaVista = (
    <Tabs value={vista} onValueChange={(v) => setVista(v === "leads" ? "leads" : "buscas")}>
      <TabsList variant="painel" aria-label="Ver por" className="bg-canvas">
        <TabsTrigger value="buscas" variant="painel" data-slot="leads-ver-buscas">
          Buscas
          {totais && <span className="ml-1.5 tabular-nums text-ink-3">{numeroBR(nBuscas)}</span>}
        </TabsTrigger>
        <TabsTrigger value="leads" variant="painel" data-slot="leads-ver-todos">
          Todos os leads
          {totais && <span className="ml-1.5 tabular-nums text-ink-3">{numeroBR(totais.leads)}</span>}
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {abas}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={importarPlanilha} data-slot="leads-importar-planilha">
            <FileSpreadsheet aria-hidden />
            Importar planilha
          </Button>
          <Button onClick={novaBusca} data-slot="leads-nova-busca">
            <Plus aria-hidden />
            Nova busca
          </Button>
        </div>
      </div>

      {rascunho && (
        <Aviso tom="neutro" forma="faixa" data-bloco="leads-rascunho" className="flex-wrap justify-between">
          <span>
            A campanha <strong className="font-semibold">{rascunho.nome || "sem nome"}</strong> está esperando os contatos.
          </span>
          <Button variant="link" size="link" onClick={voltarAoRascunho}>
            Voltar para a campanha
          </Button>
        </Aviso>
      )}

      {totais && nBuscas === 0 ? (
        <Card variant="conteudo" className="py-4">
          <EstadoVazio
            icone={Search}
            titulo="Nenhuma busca ainda"
            texto="Comece com uma busca: escolha a cidade e o raio, e vêm todas as empresas da área."
          >
            <Button className="mt-2" onClick={novaBusca}>
              <Plus aria-hidden />
              Nova busca
            </Button>
          </EstadoVazio>
        </Card>
      ) : (
        <>
          {painel && <PainelDaBase r={painel.resumo} novosPorSemana={painel.novosPorSemana} enviosPorSemana={painel.enviosPorSemana} />}
          <Card variant="conteudo" className="overflow-hidden" data-bloco="leads-tabela">
            {vista === "buscas" ? (
              <TabelaDeBuscas
                esquerda={seletorDaVista}
                fonte={fonte}
                versao={versao}
                contagens={totais?.buscas ?? null}
                inicial={inicial?.buscas ?? null}
                agora={agora}
                abrir={abrir}
                aoMudar={aoMudar}
              />
            ) : (
              <TabelaDeLeads esquerda={seletorDaVista} fonte={fonte} versao={versao} buscaId={null} aoMudar={aoMudar} />
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function DetalheDaBusca({
  abas,
  fonte,
  versao,
  busca,
  voltar,
  criarCampanha,
  aoMudar,
}: {
  abas: React.ReactNode;
  fonte: FonteDeCampanhas;
  versao: number;
  busca: Busca;
  voltar: () => void;
  criarCampanha: () => void;
  aoMudar: () => void;
}) {
  const [apagando, setApagando] = useState(false);
  const { dados: painel } = useLeitura(`painel-busca|${busca.id}|${versao}`, () => fonte.painelDaBase(busca.id));
  const { dados: lidos } = useLeitura(`pontos|${busca.id}|${versao}`, () => fonte.pontosDaBusca(busca.id));
  // A marcação feita na tabela recolore o pino na hora (respondeu e contatado ganham da marcação).
  const [marcas, setMarcas] = useState<Record<string, Lead["marcacao"]>>({});
  const aoMarcar = useCallback((id: string, m: Lead["marcacao"]) => setMarcas((atual) => ({ ...atual, [id]: m })), []);
  const pontos = useMemo(
    () =>
      lidos?.map((p) =>
        p.id in marcas && (p.estado === "nao_contatado" || p.estado === "bom" || p.estado === "descartado")
          ? { ...p, estado: estadoNoMapa({ respondeu: false, campanhas: 0, marcacao: marcas[p.id] }) }
          : p,
      ) ?? null,
    [lidos, marcas],
  );
  // O destaque e de onde ele veio: do mapa (a tabela vai até a linha) ou da tabela (o mapa vai até o pino).
  const [destaque, setDestaque] = useState<{ id: string; origem: "mapa" | "tabela"; vez: number } | null>(null);
  const destacar = useCallback((id: string, origem: "mapa" | "tabela") => setDestaque((d) => ({ id, origem, vez: (d?.vez ?? 0) + 1 })), []);
  return (
    <div className="flex flex-col gap-4" data-slot="busca-detalhe">
      <div className="flex flex-wrap items-center gap-2">
        {abas}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setApagando(true)} data-slot="busca-apagar">
            <Trash2 aria-hidden />
            Apagar lista
          </Button>
          <Button onClick={criarCampanha} data-slot="busca-criar-campanha">
            Criar campanha com esta busca
          </Button>
        </div>
      </div>
      <TopoDeDetalhe
        voltar={voltar}
        rotuloDoVoltar="Leads"
        titulo={
          <>
            <span className="first-letter:uppercase">{busca.termo}</span>
            {busca.cidade ? ` em ${busca.cidade}` : ""}
          </>
        }
        selo={<SeloDaBusca situacao={busca.situacao} />}
        apoio={[`Busca de ${diaMesHoraSP(busca.criadaEm)}`, textoDoLocal({ ...busca.opcoes, cidade: busca.cidade }), ...resumoDasOpcoes(busca.opcoes)]
          .filter(Boolean)
          .join(" · ")}
      />

      {painel && <PainelDaBusca r={painel.resumo} respostasPorDia={painel.respostasPorDia} />}

      {pontos && pontos.length > 0 && (
        <Card variant="conteudo" className="p-5" data-bloco="busca-mapa">
          <CabecalhoDoGrafico titulo="No mapa" />
          <MapaDaBusca
            pontos={pontos}
            destaque={destaque?.id ?? null}
            centralizar={destaque?.origem === "tabela"}
            aoEscolher={(id) => destacar(id, "mapa")}
            area={busca.opcoes.area}
          />
        </Card>
      )}

      <Card variant="conteudo" className="overflow-hidden" data-bloco="busca-tabela">
        <TabelaDeLeads
          esquerda={<h3 className="text-cartao text-ink">Leads</h3>}
          fonte={fonte}
          versao={versao}
          buscaId={busca.id}
          destaque={destaque?.id ?? null}
          focoDoMapa={destaque?.origem === "mapa" ? destaque : null}
          verNoMapa={pontos && pontos.length > 0 ? (id) => destacar(id, "tabela") : null}
          aoMarcar={aoMarcar}
          aoMudar={aoMudar}
        />
      </Card>
      <ApagarBusca
        busca={apagando ? busca : null}
        fonte={fonte}
        aoFechar={() => setApagando(false)}
        aoApagar={() => {
          voltar();
          aoMudar();
        }}
      />
    </div>
  );
}

// ── A aba ───────────────────────────────────────────────────────────────

function AbaLeads({
  abas,
  fonte,
  versao,
  totais,
  inicial,
  agora,
  buscaAberta,
  rascunho,
  abrirBusca,
  aoMudar,
  novaBusca,
  criarCampanhaDaBusca,
  voltarAoRascunho,
}: {
  /** O seletor Campanhas | Leads, no canto esquerdo da linha de cima. */
  abas: React.ReactNode;
  fonte: FonteDeCampanhas;
  /** Muda depois de cada escrita: as leituras desta aba voltam ao servidor. */
  versao: number;
  totais: Totais | null;
  /** O que o servidor já leu (painel e primeira página de buscas). */
  inicial: InicialDaCentral | null;
  agora: number;
  buscaAberta: string | null;
  rascunho: CampanhaEditavel | null;
  abrirBusca: (id: string | null) => void;
  /** Depois de uma escrita que muda números de outras telas (uma busca que terminou, algo apagado). */
  aoMudar: () => void;
  /** Abre a página da Nova busca. */
  novaBusca: () => void;
  criarCampanhaDaBusca: (busca: Busca) => void;
  voltarAoRascunho: () => void;
}) {
  const aberta = useLeitura(`busca|${buscaAberta ?? ""}`, () => (buscaAberta ? fonte.busca(buscaAberta) : Promise.resolve(null)));
  const busca = buscaAberta && aberta.dados?.id === buscaAberta ? aberta.dados : null;
  const [importando, setImportando] = useState(false);
  return (
    <>
      {importando ? (
        // A planilha pela aba Leads (dono, 10/11/2026): a mesma importação do passo Contatos; gravada,
        // abre a lista nova, onde dá para marcar os bons antes de escolher a lista numa campanha.
        <div className="flex flex-col gap-4" data-slot="leads-planilha">
          <div className="flex flex-wrap items-center gap-2">{abas}</div>
          <TopoDeDetalhe voltar={() => setImportando(false)} rotuloDoVoltar="Leads" titulo="Importar planilha" />
          <Card variant="conteudo" className="p-6">
            <ImportarPlanilha
              fonte={fonte}
              aoImportar={(id) => {
                setImportando(false);
                aoMudar();
                abrirBusca(id);
              }}
            />
          </Card>
        </div>
      ) : busca ? (
        <DetalheDaBusca
          abas={abas}
          fonte={fonte}
          versao={versao}
          busca={busca}
          voltar={() => abrirBusca(null)}
          criarCampanha={() => criarCampanhaDaBusca(busca)}
          aoMudar={aoMudar}
        />
      ) : (
        <HomeDosLeads
          abas={abas}
          fonte={fonte}
          versao={versao}
          totais={totais}
          inicial={inicial}
          agora={agora}
          rascunho={rascunho}
          abrir={abrirBusca}
          novaBusca={novaBusca}
          importarPlanilha={() => setImportando(true)}
          voltarAoRascunho={voltarAoRascunho}
          aoMudar={aoMudar}
        />
      )}
    </>
  );
}

export default memo(AbaLeads);
