import type { PeriodoKey } from "@/lib/periodo";
import type { LinhaDaParte } from "@/features/campanhas/sequencia";
import type { PreviaDaPlanilha } from "@/features/campanhas/planilha-de-leads";
import {
  leadSemHistorico,
  podeEntrarNaCampanha,
  siteDoLead,
  type DetalhesDoLead,
  type DiaDeEnvio,
  type EstadoDaFila,
  type FiltroDeTelefone,
  type EstadoNoMapa,
  type MarcacaoDoLead,
  type ResultadoDaCampanha,
  type ResultadoDobrado,
  type SinaisDoLead,
  type ResumoDobrado,
  type FiltroDeSiteDaBusca,
  type MinimoDeAvaliacoes,
  type NotaMinima,
  type OpcoesDaBusca,
  type SituacaoDaBusca,
  type SituacaoDaCampanha,
  type SituacaoNaCampanha,
} from "@/features/campanhas/regras";

// Os tipos que as telas de Campanhas recebem e a FONTE de onde as telas leem
// (`FonteDeCampanhas`): a página de verdade lê das rotas `/api/admin/campanhas/*`
// (`features/campanhas/api/fonte.ts`, páginas de 10 e contas no servidor); o preview
// (`/design/campanhas`) lê de dados de mentira em memória pela MESMA interface.

/** Uma busca na fonte de leads (termo e cidade), que roda em segundo plano. */
export interface Busca {
  id: string;
  termo: string;
  cidade: string;
  criadaEm: number;
  situacao: SituacaoDaBusca;
  /** Empresas achadas (0 enquanto busca). */
  total: number;
  /** Por que falhou, em uma frase para a tela. */
  erro: string | null;
  /** O que foi pedido à fonte (termos, estado, quantidade, filtros). `termo` acima é os termos juntos, para a tela. */
  opcoes: OpcoesDaBusca;
}

/** Uma empresa na base de leads, deduplicada pelo telefone. */
export interface Lead {
  id: string;
  /** A busca que a trouxe primeiro. */
  buscaId: string;
  nome: string;
  segmento: string;
  bairro: string;
  cidade: string;
  telefone: string | null;
  site: string | null;
  nota: number | null;
  avaliacoes: number | null;
  marcacao: MarcacaoDoLead;
  /** Pediu para parar: fora de toda lista futura, para sempre. */
  parouEm: number | null;
  /** As campanhas por onde passou (a marca fica para sempre). */
  campanhaIds: string[];
  /** O que a fonte trouxe além do básico (a ficha e o mapa); null quando não há. */
  detalhes: DetalhesDoLead | null;
}

/** O recorte de leads que a campanha usa (passo Contatos). */
export interface FiltroDeContatos {
  /** Uma busca (ou lista de planilha), todas, ou "" = nenhuma escolhida ainda (o passo não avança). */
  buscaId: string | "todas" | "";
  soMarcadosComoBons: boolean;
  soSemSiteProprio: boolean;
  /** "Nova campanha com quem não respondeu": os leads vêm desta campanha, escolhidos de propósito. */
  quemNaoRespondeuDe: string | null;
  /** Quem já passou por outra campanha entra também (o dono decide; a prévia avisa quantos são). */
  incluirJaContatados: boolean;
}

export interface EnvioDaCampanha {
  leadId: string;
  situacao: SituacaoNaCampanha;
  /** 0, 1 ou 2; null enquanto está na fila. */
  variante: number | null;
  enviadoEm: number | null;
  respondeuEm: number | null;
}

export interface Campanha {
  id: string;
  nome: string;
  situacao: SituacaoDaCampanha;
  /** null = começa assim que iniciar. */
  agendadaPara: number | null;
  conexaoId: string | null;
  filtro: FiltroDeContatos;
  /** As variantes da mensagem (1 a 3): o primeiro texto de cada uma (a sequência manda). */
  variantes: string[];
  /** Quem atende as respostas (`agentes.id`); null = o agente padrão da empresa. */
  agenteId: string | null;
  /** A sequência de todas as variantes (`prospeccao_partes`); vazia = campanha antiga, só texto. */
  partes: LinhaDaParte[];
  /** Os leads da campanha, na ordem da fila (vazio no rascunho: a lista sai do filtro ao iniciar). */
  envios: EnvioDaCampanha[];
  criadaEm: number;
  salvaEm: number;
  /** O passo onde o rascunho parou (1 a 4). */
  passo: number;
}

/** Uma conexão de WhatsApp que pode enviar (o campo "Número que envia"). */
export interface ConexaoDisponivel {
  id: string;
  /** A empresa dona da conexão (onde as respostas caem). */
  nome: string;
  /** Os dígitos do número conectado (`ownerJid` na Evolution); null quando não deu para saber. */
  numero: string | null;
  /** null enquanto o estado não chegou (o navegador pergunta depois de abrir). */
  conectado: boolean | null;
  /** Os agentes da empresa (o "Quem atende as respostas"); os arquivados não vêm. */
  agentes: AgenteDaConexao[];
}

/** Um agente no "Quem atende as respostas": os desativados aparecem mas não dá para escolher. */
export interface AgenteDaConexao {
  id: string;
  nome: string;
  padrao: boolean;
  ativo: boolean;
}

/** Onde a central está (as duas abas e as telas de cada uma). */
export type Tela =
  | { aba: "leads"; busca: string | null }
  /** A página da Nova busca (o mapa grande e os campos ao lado), com voltar para Leads. */
  | { aba: "leads"; nova: true }
  | { aba: "campanhas"; vista: "lista" }
  | { aba: "campanhas"; vista: "detalhe" | "editar"; id: string };

/**
 * Os leads que um filtro põe na campanha. No preview roda em memória; de
 * verdade é a consulta da rota (paginada no servidor), com a MESMA regra
 * (`podeEntrarNaCampanha`).
 */
export function leadsDoFiltro(leads: Lead[], filtro: FiltroDeContatos, campanhas: Campanha[]): Lead[] {
  if (filtro.quemNaoRespondeuDe) {
    const origem = campanhas.find((c) => c.id === filtro.quemNaoRespondeuDe);
    const ids = new Set(origem?.envios.filter((e) => e.situacao === "enviado").map((e) => e.leadId));
    return leads.filter((l) => ids.has(l.id) && podeEntrarNaCampanha({ ...l, campanhas: l.campanhaIds.length }, true));
  }
  return leads.filter(
    (l) =>
      (filtro.buscaId === "todas" || l.buscaId === filtro.buscaId) &&
      (!filtro.soMarcadosComoBons || l.marcacao === "bom") &&
      (!filtro.soSemSiteProprio || siteDoLead(l.site) !== "sim") &&
      podeEntrarNaCampanha({ ...l, campanhas: l.campanhaIds.length }, filtro.incluirJaContatados),
  );
}

// ── O que a fonte entrega às telas ──────────────────────────────────────

export interface Pagina<T> {
  itens: T[];
  /** O total do recorte (o "de 137" do rodapé), contado no servidor. */
  total: number;
}

/** Os números de uma busca na tabela de buscas. */
export interface ContagemDaBusca {
  total: number;
  comCelular: number;
  bons: number;
  contatados: number;
  responderam: number;
}

export interface BuscaDaTabela extends Busca {
  contagem: ContagemDaBusca;
}

/** Um lead na tabela, com o nome de cada campanha por onde passou e se respondeu a alguma. */
export interface LeadDaTabela extends Lead {
  campanhas: { id: string; nome: string }[];
  respondeu: boolean;
  /**
   * A pontuação GRAVADA (a que ordena a tabela): um lead de antes dos pesos de hoje fica com a
   * dele até uma busca nova achá-lo. Ausente (o preview) = calculada na hora.
   */
  pontuacao?: number;
}

/** Os recortes liga/desliga do botão de filtro da tabela de leads (site, nota, avaliações e categoria têm grupo próprio). */
export type FiltroDosLeads = "nao_contatados" | "bons" | "nao_reivindicado";

/** Uma categoria que veio nos leads do recorte, com quantos leads a têm (o filtro "Categoria"). */
export interface CategoriaDoRecorte {
  categoria: string;
  n: number;
}

/** O círculo de uma busca já feita (as áreas anteriores no mapa da Nova busca). */
export interface AreaAnterior {
  lat: number;
  lng: number;
  raioKm: number;
  /** O nome da busca (o balão do círculo). */
  nome: string;
}

/** Um pino no mapa da busca: o lead, onde está e a cor do estado. */
export interface PontoNoMapa {
  id: string;
  nome: string;
  lat: number;
  lng: number;
  estado: EstadoNoMapa;
}

/** O recorte da tabela de leads (o mesmo da leitura de uma página). */
export interface RecorteDosLeads {
  buscaId: string | null;
  texto: string;
  cidade: string | null;
  filtros: FiltroDosLeads[];
  /** Os filtros que saíram da busca (02/11/2026) e moram aqui: a busca traz tudo, a tabela filtra. */
  site: FiltroDeSiteDaBusca;
  notaMinima: NotaMinima;
  minAvaliacoes: MinimoDeAvaliacoes;
  /** As categorias marcadas (das que vieram no resultado); vazio = qualquer. */
  categorias: string[];
  /** Quem pode ser contatado: só o celular entra em campanha. */
  telefone: FiltroDeTelefone;
}

/** O recorte sem filtro nenhum (a tabela abre assim). */
export const RECORTE_LIVRE: Omit<RecorteDosLeads, "buscaId"> = {
  texto: "",
  cidade: null,
  filtros: [],
  site: "todos",
  notaMinima: null,
  minAvaliacoes: null,
  categorias: [],
  telefone: "todos",
};

/** A campanha sem os envios: o que o assistente edita e o topo do detalhe mostra. */
export type CampanhaEditavel = Omit<Campanha, "envios">;

/** Uma linha da tabela de campanhas: os números contados no servidor e os envios dos últimos 14 dias. */
export interface CampanhaDaTabela extends Omit<CampanhaEditavel, "filtro" | "variantes" | "partes" | "agenteId"> {
  total: number;
  enviados: number;
  falharam: number;
  responderam: number;
  serie: DiaDeEnvio[];
}

/** O detalhe aberto: a campanha e quantos leads em cada situação. */
export interface CampanhaAberta {
  campanha: CampanhaEditavel;
  contagens: Record<SituacaoNaCampanha, number>;
  /** De onde sai a previsão da fila (`previsaoDaFila`), lida junto com a campanha. */
  fila: EstadoDaFila;
}

/** Um lead dentro de uma campanha (a tabela do detalhe). */
export interface LeadNaCampanha {
  leadId: string;
  nome: string;
  bairro: string;
  cidade: string;
  situacao: SituacaoNaCampanha;
  variante: number | null;
  enviadoEm: number | null;
  respondeuEm: number | null;
  /** A posição na ordem de envio da campanha (0 = a primeira). */
  ordem: number;
  /** Quantos ainda saem antes dele; null = não está na fila. */
  posicaoNaFila: number | null;
}

/** O painel de resultados já dobrado (`resultadoDaCampanha`, ou o SQL pelo seu gêmeo). */
export interface Resultados {
  atual: ResultadoDaCampanha;
  /** A janela anterior igual (os selos); null no detalhe de uma campanha. */
  anterior: ResultadoDaCampanha | null;
  espera: ResultadoDobrado["espera"];
  /** Os envios por dia (o gráfico do resumo e os mini gráficos da faixa). */
  serie: DiaDeEnvio[];
}

/** Quantos entram pelo recorte do passo Contatos e os primeiros nomes. */
export interface PreviaDoFiltro {
  total: number;
  primeiros: string[];
  /** O nome da campanha de origem em "quem não respondeu". */
  origem: string | null;
  /** Quantos do recorte já passaram por outra campanha (entram só com `incluirJaContatados`). */
  jaContatados: number;
  /** Os campos que a lista trouxe (as colunas da planilha), dos primeiros leads. */
  campos?: string[];
  /** Os campos do primeiro lead (a prévia da sequência). */
  camposDoPrimeiro?: Record<string, string>;
  /** Quantos da lista têm vazio algum campo que a sequência usa: ficam fora da fila. */
  foraDaFila?: number;
  /** Quantos leads da lista têm cada campo usado preenchido ("N de M leads com arquivo"). */
  preenchidos?: Record<string, number>;
  /** Quantos leads a lista escolhida tem (o M de "N de M"). */
  daLista?: number;
}

/** As contagens do topo (as abas) e dos botões de filtro. */
export interface Totais {
  leads: number;
  buscas: Record<SituacaoDaBusca, number>;
  campanhas: Record<SituacaoDaCampanha, number>;
}

/**
 * O que a página de verdade já leu no servidor para a tela que abre: os totais e a primeira página de
 * campanhas (aba Campanhas), ou a primeira página de buscas e o painel da base (aba Leads). Um refresh já
 * chega com os números no HTML; a peça que não foi lida ou falhou vem null e a tela lê sozinha.
 */
export interface InicialDaCentral {
  totais: Totais | null;
  campanhas: Pagina<CampanhaDaTabela> | null;
  buscas: Pagina<BuscaDaTabela> | null;
  painel: ResumoDobrado | null;
}

export type RespostaDeIniciar = { ok: true; situacao: SituacaoDaCampanha } | { ok: false; erro: string };

/** Apagar ou tirar algo: deu certo, ou a frase da recusa para a tela. */
export type RespostaDaEscrita = { ok: true } | { ok: false; erro: string };

/** De onde as telas de Campanhas leem e para onde escrevem. */
export interface FonteDeCampanhas {
  totais(): Promise<Totais>;
  conexoes(): Promise<ConexaoDisponivel[]>;
  buscas(p: { texto: string; situacao: SituacaoDaBusca | null; pagina: number }): Promise<Pagina<BuscaDaTabela>>;
  /** As buscas do seletor do assistente (as mais novas primeiro). */
  buscasParaEscolher(): Promise<Busca[]>;
  busca(id: string): Promise<Busca | null>;
  novaBusca(o: OpcoesDaBusca): Promise<{ ok: true } | { ok: false; erro: string }>;
  leads(p: RecorteDosLeads & { pagina: number }): Promise<Pagina<LeadDaTabela>>;
  /** Em que página do recorte o lead está (o pino clicado leva a tabela até ele); null = fora do recorte. */
  paginaDoLead(p: RecorteDosLeads, leadId: string): Promise<number | null>;
  /** Os pinos de uma busca (todos os leads dela que têm coordenadas). */
  pontosDaBusca(buscaId: string): Promise<PontoNoMapa[]>;
  cidades(buscaId: string | null): Promise<string[]>;
  /** As categorias que vieram nos leads de uma busca (ou de todas), com a contagem. */
  categorias(buscaId: string | null): Promise<CategoriaDoRecorte[]>;
  /** O endereço do .xlsx com os leads do recorte; null onde não há arquivo (o preview). */
  linkDaExportacao(recorte: RecorteDosLeads): string | null;
  /** Lê a planilha e mostra o que vai entrar, sem gravar. */
  previaDaPlanilha(arquivo: File): Promise<{ ok: true; previa: PreviaDaPlanilha } | { ok: false; erro: string }>;
  /** Grava a planilha como uma busca (fonte "planilha") e devolve o id dela. */
  importarPlanilha(arquivo: File, nome: string): Promise<{ ok: true; buscaId: string } | { ok: false; erro: string }>;
  marcar(id: string, marcacao: MarcacaoDoLead): Promise<MarcacaoDoLead>;
  /** Tira o lead de uma lista, ou da base inteira (`buscaId` null). */
  removerLead(id: string, buscaId: string | null): Promise<RespostaDaEscrita>;
  apagarBusca(id: string): Promise<RespostaDaEscrita>;
  /** Põe um celular no lead. */
  editarTelefone(id: string, celular: string): Promise<RespostaDaEscrita>;
  painelDaBase(buscaId: string | null): Promise<ResumoDobrado>;
  campanhas(p: { texto: string; situacao: SituacaoDaCampanha | null; pagina: number }): Promise<Pagina<CampanhaDaTabela>>;
  /** As campanhas que já enviaram algo (o seletor do painel de resultados). */
  campanhasComEnvio(): Promise<{ id: string; nome: string }[]>;
  /** `periodo` null = desde o início (o detalhe de uma campanha). */
  resultados(p: { campanhaId: string | null; periodo: PeriodoKey | null }): Promise<Resultados>;
  campanha(id: string): Promise<CampanhaAberta | null>;
  leadsDaCampanha(id: string, p: { texto: string; situacao: SituacaoNaCampanha | null; pagina: number }): Promise<Pagina<LeadNaCampanha>>;
  /** `usados`: os campos que a sequência usa (a contagem de quem fica fora da fila). */
  previaDoFiltro(f: FiltroDeContatos, usados?: string[]): Promise<PreviaDoFiltro>;
  /** Salva o rascunho (cria na primeira vez); devolve quando salvou. */
  salvar(c: CampanhaEditavel): Promise<number>;
  apagarCampanha(id: string): Promise<RespostaDaEscrita>;
  /** Sobe UM arquivo da sequência pela URL assinada e devolve o caminho no bucket. */
  enviarArquivo(campanhaId: string, arquivo: File): Promise<string>;
  iniciar(id: string): Promise<RespostaDeIniciar>;
  pausar(id: string): Promise<SituacaoDaCampanha>;
  retomar(id: string): Promise<SituacaoDaCampanha>;
}

/** Uma cidade da lista do IBGE pela UF e o código: onde o mapa da Nova busca abre. */
export interface LocalInicial {
  uf: string;
  ibge: number;
}

/**
 * Onde o mapa da Nova busca abre: a cidade da busca mais recente que tem cidade da lista
 * (as buscas vêm da mais nova para a mais velha); null = nenhuma, e a página abre na cidade da OBS.
 */
export function localDaUltimaBusca(buscas: Busca[]): LocalInicial | null {
  const opcoes = buscas.find((b) => b.opcoes.cidadeIbge !== null)?.opcoes;
  return opcoes?.cidadeIbge != null ? { uf: opcoes.uf, ibge: opcoes.cidadeIbge } : null;
}

/** O total de um registro de contagens por situação (as abas e o "Todas" dos filtros). */
export function somaDe(contagens: Record<string, number> | null | undefined): number {
  return contagens ? Object.values(contagens).reduce((a, b) => a + b, 0) : 0;
}

/** O lead da tabela não tem histórico (`leadSemHistorico`): pode sair da base e trocar de número. */
export function semHistorico(l: LeadDaTabela): boolean {
  return leadSemHistorico({ parouEm: l.parouEm, campanhas: l.campanhas.length });
}

/** Os sinais da pontuação de um lead, com os detalhes da fonte quando existem. */
export function sinaisDoLead<L extends Lead>(l: L): L & SinaisDoLead {
  return { ...l, reivindicado: l.detalhes?.reivindicado ?? null, horarios: l.detalhes?.horarios ?? null };
}
