"use client";

import { memo, useState } from "react";
import dynamic from "next/dynamic";
import { Check, ChevronDown, CircleCheck, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AreaRolavel, DISSOLVER_PADRAO } from "@/components/ui/dissolver-rolagem";
import { numeroBR, plural, prettyPhone } from "@/lib/format";
import { diaIsoSP, diaMesHoraSP, inicioDoDiaSP, somarDias } from "@/lib/fuso";
import {
  JANELA,
  TETO_DIARIO,
  datasDaCampanha,
  diasParaEnviar,
  nomeDaLista,
  problemasParaIniciar,
  temListaEscolhida,
} from "@/features/campanhas/regras";
import { camposDaSequencia, primeirosTextos, type LinhaDaParte } from "@/features/campanhas/sequencia";
import { useDebounce } from "@/lib/use-debounce";
import { Aviso } from "@/components/ui/aviso";
import ImportarPlanilha from "./ImportarPlanilha";
import { haQuanto } from "./pecas";
import { useLeitura } from "./tabela";
import type { CampanhaEditavel, ConexaoDisponivel, FonteDeCampanhas, PreviaDoFiltro } from "./tipos";

// O ASSISTENTE de criação (referência: "Asset Group Setup", Dribbble 21751329):
// passos no topo; cada seção é uma linha com o check e, à direita, o resumo do
// que foi escolhido, e abre para editar; rodapé com "Salvo agora" e Cancelar /
// Continuar. Todo campo salva o rascunho (quem salva é a central, com uma pausa
// curta para juntar a digitação): dá para sair no meio. A contagem de quem entra
// vem da fonte, pela mesma regra do servidor que monta a fila ao iniciar.

const PASSOS = ["Campanha", "Contatos", "Mensagem", "Confirmar"] as const;

// O editor da sequência só carrega no passo 3: o peso dele não entra no JS de Campanhas (B8).
const EditorDeSequencia = dynamic(() => import("./EditorDeSequencia"), {
  loading: () => <p className="text-legenda text-ink-3">Abrindo o editor...</p>,
});

/** A sequência da campanha: a gravada, ou as variantes de texto de uma campanha antiga (uma parte cada). */
export function partesDoRascunho(c: { partes: LinhaDaParte[]; variantes: string[] }): LinhaDaParte[] {
  if (c.partes.length > 0) return c.partes;
  return c.variantes.map((texto, variante) => ({ tipo: "texto", texto, variante, ordem: 0 }));
}

const PREVIA_VAZIA: PreviaDoFiltro = { total: 0, primeiros: [], origem: null, jaContatados: 0 };
const HORA = 3_600_000;

// ── Peças do assistente ─────────────────────────────────────────────────

function Passos({ atual, completos, irPara }: { atual: number; completos: boolean[]; irPara: (p: number) => void }) {
  return (
    <nav aria-label="Passos da campanha" data-slot="assistente-passos">
      <p className="text-apoio text-ink-2 sm:hidden">
        Passo {atual} de {PASSOS.length}, <span className="font-semibold text-ink">{PASSOS[atual - 1]}</span>
      </p>
      <ol className="hidden items-center gap-3 sm:flex">
        {PASSOS.map((nome, i) => {
          const n = i + 1;
          const feito = n < atual && completos[i];
          const corrente = n === atual;
          // Só volta, ou avança até onde tudo antes já está completo.
          const alcancavel = n <= atual || completos.slice(0, i).every(Boolean);
          return (
            <li key={nome} className="flex min-w-0 flex-1 items-center gap-3 last:flex-none">
              <Button
                variant="nu"
                size="none"
                onClick={() => irPara(n)}
                disabled={!alcancavel}
                aria-current={corrente ? "step" : undefined}
                data-slot="assistente-passo"
                data-passo={n}
                className="flex shrink-0 items-center gap-2.5 rounded-lg text-left disabled:opacity-100"
              >
                <Marca feito={feito} corrente={corrente} numero={n} />
                <span className={corrente ? "text-apoio font-semibold text-ink" : "text-apoio text-ink-2"}>{nome}</span>
              </Button>
              {i < PASSOS.length - 1 && <span aria-hidden className="h-px min-w-6 flex-1 bg-line" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Marca({ feito, corrente, numero }: { feito: boolean; corrente?: boolean; numero?: number }) {
  if (feito)
    return (
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand text-[var(--brand-on)]">
        <Check size={14} strokeWidth={3} aria-hidden />
      </span>
    );
  return (
    <span
      className={
        corrente
          ? "flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-brand text-legenda font-semibold text-brand-ink"
          : "flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong text-legenda text-ink-3"
      }
    >
      {numero}
    </span>
  );
}

/** Uma linha do passo: check, título, resumo à direita; abre para editar. */
function Secao({
  id,
  titulo,
  resumo,
  completa,
  aberta,
  alternar,
  children,
}: {
  id: string;
  titulo: string;
  resumo: React.ReactNode;
  completa: boolean;
  aberta: boolean;
  alternar?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <li data-slot="assistente-secao" data-secao={id} data-completa={completa} data-aberta={aberta}>
      <Button
        variant="nu"
        size="none"
        onClick={alternar}
        aria-expanded={children ? aberta : undefined}
        aria-controls={children ? `secao-${id}` : undefined}
        className="flex w-full items-center gap-4 px-5 py-4 text-left hover:bg-[var(--active-bg)]"
      >
        <Marca feito={completa} />
        <span className="w-28 shrink-0 text-corpo font-semibold text-ink sm:w-40">{titulo}</span>
        <span className="min-w-0 flex-1 truncate text-right text-apoio text-ink-2">{resumo}</span>
        {children && (
          <ChevronDown size={16} aria-hidden className={`shrink-0 text-ink-3 transition-transform ${aberta ? "rotate-180" : ""}`} />
        )}
      </Button>
      {children && aberta && (
        <div id={`secao-${id}`} className="px-5 pb-6 pt-3 sm:pl-[64px]">
          {children}
        </div>
      )}
    </li>
  );
}

function ListaDeSecoes({ children }: { children: React.ReactNode }) {
  return (
    <Card variant="conteudo" className="overflow-hidden">
      <ul className="divide-y divide-line-soft">{children}</ul>
    </Card>
  );
}

function Rotulo({ children }: { children: React.ReactNode }) {
  return <span className="text-apoio font-semibold text-ink">{children}</span>;
}

// ── O assistente ────────────────────────────────────────────────────────

function Assistente({
  campanha,
  fonte,
  conexoes,
  agora,
  montadoEm,
  iniciando,
  erro,
  aoMudar,
  aoSair,
  aoIniciar,
  irParaLeads,
  aoImportarLista,
}: {
  campanha: CampanhaEditavel;
  fonte: FonteDeCampanhas;
  conexoes: ConexaoDisponivel[];
  agora: number;
  /** Quando a tela abriu: salvo depois disso = "Salvo agora". */
  montadoEm: number;
  /** Iniciar foi pedido e o servidor ainda não respondeu. */
  iniciando: boolean;
  /** Por que o servidor recusou iniciar, em uma frase. */
  erro: string | null;
  aoMudar: (patch: Partial<CampanhaEditavel>) => void;
  aoSair: () => void;
  aoIniciar: () => void;
  irParaLeads: () => void;
  /** Uma planilha importada aqui criou uma lista: a contagem da aba Leads lê de novo. */
  aoImportarLista: () => void;
}) {
  const passo = campanha.passo;
  const [aberta, setAberta] = useState<string | null>(passo === 1 ? "nome" : passo === 2 ? "lista" : passo === 3 ? "v0" : null);
  const alternar = (id: string) => () => setAberta((a) => (a === id ? null : id));
  const irPara = (p: number) => {
    aoMudar({ passo: p });
    setAberta(p === 1 ? "nome" : p === 2 ? "lista" : p === 3 ? "v0" : null);
  };

  // A lista de buscas relê depois de uma planilha importada (ela vira uma busca nova).
  const [listas, setListas] = useState(0);
  const [origemDosContatos, setOrigemDosContatos] = useState<"lista" | "planilha">("lista");
  const { dados: buscas } = useLeitura(`buscas-do-assistente|${listas}`, () => fonte.buscasParaEscolher());
  const filtro = useDebounce(campanha.filtro, 300);
  const partes = partesDoRascunho(campanha);
  // Os campos que a sequência usa: quem tem algum vazio fica fora da fila (a contagem vem com a prévia).
  const usados = useDebounce(camposDaSequencia(partes).sort().join(","), 300);
  // Sem lista escolhida ninguém entra: nem vai ao servidor.
  const { dados: previa } = useLeitura(`previa|${JSON.stringify(filtro)}|${usados}`, () =>
    temListaEscolhida(filtro) ? fonte.previaDoFiltro(filtro, usados ? usados.split(",") : []) : Promise.resolve(PREVIA_VAZIA),
  );
  const quantos = previa?.total ?? 0;
  const origem = campanha.filtro.quemNaoRespondeuDe ? { nome: previa?.origem ?? "a campanha de origem" } : null;
  const buscaEscolhida = buscas?.find((b) => b.id === campanha.filtro.buscaId);
  const numero = conexoes.find((c) => c.id === campanha.conexaoId);
  const dias = diasParaEnviar(quantos);
  const exemplo = previa?.primeiros[0] ?? "Clínica Exemplo";

  // Início e fim pela regra do cron (`datasDaCampanha`): depois das 18h, o próximo dia de envio às 8h.
  const datas = datasDaCampanha(agora, campanha.agendadaPara, quantos);
  const ultimoDia = datas.ultimoDia;
  // A mesma regra do servidor ao iniciar (`problemasParaIniciar` com `problemasDaSequencia`).
  const camposDaLista = previa?.campos ?? null;
  const problemasDaMensagem = problemasParaIniciar({ ...campanha, partes, camposDaLista, agora }).filter((p) => p.startsWith("Variante") || p.startsWith("Falta a mensagem") || p.startsWith("No máximo"));
  const agentes = numero?.agentes ?? [];
  const quemAtende = agentes.find((a) => (campanha.agenteId ? a.id === campanha.agenteId : a.padrao));
  const nVariantes = new Set(partes.map((p) => p.variante)).size;
  const foraDaFila = previa?.foraDaFila ?? 0;

  const completos = [
    campanha.nome.trim() !== "" && numero !== undefined && (campanha.agendadaPara === null || campanha.agendadaPara > agora),
    quantos > 0,
    partes.length > 0 && problemasDaMensagem.length === 0,
    true,
  ];
  const tudoPronto = completos.slice(0, 3).every(Boolean);

  const semLista = !temListaEscolhida(campanha.filtro);
  const resumoDaLista = origem
    ? `Quem não respondeu: ${origem.nome}`
    : campanha.filtro.buscaId === "todas"
      ? "Todas as listas"
      : buscaEscolhida
        ? nomeDaLista(buscaEscolhida)
        : "Escolha de onde vêm os contatos";
  const recortes = [
    campanha.filtro.soMarcadosComoBons ? "só os bons" : null,
    campanha.filtro.soSemSiteProprio ? "sem site próprio" : null,
    campanha.filtro.incluirJaContatados ? "com quem já participou" : "não contatados",
  ].filter(Boolean);
  const jaContatados = previa?.jaContatados ?? 0;

  // O passo Mensagem é mais largo: os cartões e o celular da prévia lado a lado.
  const largura = passo === 3 ? "max-w-6xl" : "max-w-3xl";
  const dataAgendada = campanha.agendadaPara ? diaIsoSP(campanha.agendadaPara) : "";

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-slot="assistente">
      <div className="border-b border-line px-4 py-5 md:px-8">
        <div className={`mx-auto flex w-full ${largura} flex-col gap-5`}>
          <div>
            <p className="text-rotulo uppercase text-ink-3">Nova campanha</p>
            <h2 className="mt-1 truncate text-titulo text-ink">{campanha.nome.trim() || "Campanha sem nome"}</h2>
          </div>
          <Passos atual={passo} completos={completos} irPara={irPara} />
        </div>
      </div>

      <AreaRolavel tamanho={DISSOLVER_PADRAO} className="min-h-0 flex-1">
        <div className={`mx-auto flex w-full ${largura} flex-col gap-5 px-4 py-8 md:px-8`}>
          {passo === 1 && (
            <>
              <ListaDeSecoes>
                <Secao
                  id="nome"
                  titulo="Nome"
                  resumo={campanha.nome.trim() || "Falta o nome"}
                  completa={campanha.nome.trim() !== ""}
                  aberta={aberta === "nome"}
                  alternar={alternar("nome")}
                >
                  <Input
                    value={campanha.nome}
                    onChange={(e) => aoMudar({ nome: e.target.value })}
                    placeholder="Estética em Mutum"
                    aria-label="Nome da campanha"
                    autoFocus
                  />
                </Secao>
                <Secao
                  id="inicio"
                  titulo="Início"
                  resumo={campanha.agendadaPara ? `Agendada para ${diaMesHoraSP(campanha.agendadaPara)}` : "Assim que iniciar"}
                  completa={campanha.agendadaPara === null || campanha.agendadaPara > agora}
                  aberta={aberta === "inicio"}
                  alternar={alternar("inicio")}
                >
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Quando começa">
                    <Button variant="alternavel" size="field" aria-pressed={campanha.agendadaPara === null} onClick={() => aoMudar({ agendadaPara: null })}>
                      Hoje, assim que iniciar
                    </Button>
                    <Button
                      variant="alternavel"
                      size="field"
                      aria-pressed={campanha.agendadaPara !== null}
                      onClick={() =>
                        campanha.agendadaPara === null &&
                        aoMudar({ agendadaPara: inicioDoDiaSP(somarDias(diaIsoSP(agora), 1)) + JANELA.inicioHora * HORA })
                      }
                    >
                      Agendar
                    </Button>
                  </div>
                  {campanha.agendadaPara !== null && (
                    <label className="mt-4 flex max-w-xs flex-col gap-1.5">
                      <Rotulo>Dia</Rotulo>
                      <Input
                        type="date"
                        value={dataAgendada}
                        min={somarDias(diaIsoSP(agora), 1)}
                        onChange={(e) =>
                          e.target.value && aoMudar({ agendadaPara: inicioDoDiaSP(e.target.value) + JANELA.inicioHora * HORA })
                        }
                      />
                      <span className="text-legenda text-ink-3">Começa às {JANELA.inicioHora}h desse dia.</span>
                    </label>
                  )}
                </Secao>
                <Secao
                  id="numero"
                  titulo="Número que envia"
                  resumo={numero ? `${numero.nome} · ${rotuloDoNumero(numero.numero)}` : "Escolha o número"}
                  completa={numero !== undefined}
                  aberta={aberta === "numero"}
                  alternar={alternar("numero")}
                >
                  <Select value={campanha.conexaoId ?? ""} onValueChange={(v) => aoMudar({ conexaoId: v, agenteId: null })}>
                    <SelectTrigger className="w-full max-w-sm" aria-label="Número que envia" data-slot="assistente-numero">
                      <SelectValue placeholder="Escolha um WhatsApp conectado" />
                    </SelectTrigger>
                    <SelectContent>
                      {conexoes.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.nome} · {rotuloDoNumero(c.numero)}
                          {c.conectado ? "" : " (desconectado)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Secao>
                <Secao
                  id="agente"
                  titulo="Quem atende as respostas"
                  resumo={quemAtende ? `${quemAtende.nome}${quemAtende.padrao ? " (padrão)" : ""}` : numero ? "O agente padrão da empresa" : "Escolha o número antes"}
                  completa={numero !== undefined}
                  aberta={aberta === "agente"}
                  alternar={alternar("agente")}
                >
                  <div className="flex flex-col gap-2">
                    <Select
                      value={campanha.agenteId ?? agentes.find((a) => a.padrao)?.id ?? ""}
                      onValueChange={(v) => aoMudar({ agenteId: agentes.find((a) => a.id === v)?.padrao ? null : v })}
                      disabled={agentes.length === 0}
                    >
                      <SelectTrigger className="w-full max-w-sm" aria-label="Quem atende as respostas" data-slot="assistente-agente">
                        <SelectValue placeholder="O agente padrão da empresa" />
                      </SelectTrigger>
                      <SelectContent>
                        {agentes.map((a) => (
                          <SelectItem key={a.id} value={a.id} disabled={!a.padrao && !a.ativo}>
                            {a.nome}
                            {a.padrao ? " (padrão)" : ""}
                            {a.padrao || a.ativo ? "" : " (desativado)"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <span className="text-legenda text-ink-3">
                      Quem responder a esta campanha fica com este agente, também nas próximas conversas.
                    </span>
                  </div>
                </Secao>
              </ListaDeSecoes>
            </>
          )}

          {passo === 2 && (
            <>
              {/* Sem sanfona (02/12/2026): a lista, o recorte e quem entra estão ligados, então
                  ficam abertos juntos, e a contagem muda à vista quando um recorte muda. */}
              <Card variant="conteudo" className="flex flex-col divide-y divide-line-soft" data-slot="assistente-contatos">
                <section className="px-5 py-5" aria-label="Lista" data-secao="lista">
                  {origem ? (
                    <div className="flex flex-col gap-3">
                      <p className="text-apoio text-ink-2">
                        Os leads de <span className="font-semibold text-ink">{origem.nome}</span> que receberam e não
                        responderam.
                      </p>
                      <Button
                        variant="link"
                        size="link"
                        className="self-start"
                        onClick={() => aoMudar({ filtro: { ...campanha.filtro, quemNaoRespondeuDe: null, buscaId: "" } })}
                      >
                        Escolher outra lista
                      </Button>
                    </div>
                  ) : (
                    <Tabs
                      value={origemDosContatos}
                      onValueChange={(v) => setOrigemDosContatos(v === "planilha" ? "planilha" : "lista")}
                      className="gap-4"
                    >
                      <div className="flex flex-col gap-2">
                        <Rotulo>De onde vêm os contatos?</Rotulo>
                        <TabsList variant="painel" aria-label="De onde vêm os contatos" className="bg-canvas">
                          <TabsTrigger value="lista" variant="painel" data-slot="assistente-aba-lista">
                            Lista de leads
                          </TabsTrigger>
                          <TabsTrigger value="planilha" variant="painel" data-slot="assistente-aba-planilha">
                            Importar planilha
                          </TabsTrigger>
                        </TabsList>
                      </div>
                      <TabsContent value="planilha" forceMount>
                        <ImportarPlanilha
                          fonte={fonte}
                          aoImportar={(buscaId) => {
                            setListas((n) => n + 1);
                            aoImportarLista();
                            setOrigemDosContatos("lista");
                            aoMudar({ filtro: { ...campanha.filtro, buscaId } });
                          }}
                        />
                      </TabsContent>
                      <TabsContent value="lista" forceMount>
                        <div className="flex flex-col gap-4">
                          <label className="flex max-w-sm flex-col gap-1.5">
                            <Rotulo>Lista</Rotulo>
                            <Select
                              value={campanha.filtro.buscaId}
                              onValueChange={(v) => aoMudar({ filtro: { ...campanha.filtro, buscaId: v } })}
                            >
                              <SelectTrigger className="w-full" data-campo="assistente-busca">
                                <SelectValue placeholder="Escolha uma busca ou planilha" />
                              </SelectTrigger>
                              <SelectContent>
                                {(buscas ?? []).map((b) => (
                                  <SelectItem key={b.id} value={b.id} disabled={b.situacao !== "pronta"}>
                                    {nomeDaLista(b)}
                                    {b.situacao === "buscando" ? " (buscando)" : b.situacao === "falhou" ? " (falhou)" : ""}
                                  </SelectItem>
                                ))}
                                <SelectItem value="todas">Todas as listas</SelectItem>
                              </SelectContent>
                            </Select>
                          </label>
                          <div className="flex flex-col gap-2.5">
                            <Rotulo>Recorte</Rotulo>
                            <label className="flex items-center gap-2.5 text-apoio text-ink">
                              <Checkbox
                                checked={campanha.filtro.soMarcadosComoBons}
                                onCheckedChange={(v) => aoMudar({ filtro: { ...campanha.filtro, soMarcadosComoBons: v === true } })}
                              />
                              Só os que marquei como bons
                            </label>
                            <label className="flex items-center gap-2.5 text-apoio text-ink">
                              <Checkbox
                                checked={campanha.filtro.soSemSiteProprio}
                                onCheckedChange={(v) => aoMudar({ filtro: { ...campanha.filtro, soSemSiteProprio: v === true } })}
                              />
                              Só quem não tem site próprio
                            </label>
                            <label className="flex items-center gap-2.5 text-apoio text-ink">
                              <Checkbox
                                checked={campanha.filtro.incluirJaContatados}
                                onCheckedChange={(v) => aoMudar({ filtro: { ...campanha.filtro, incluirJaContatados: v === true } })}
                                data-slot="assistente-incluir-contatados"
                              />
                              Incluir quem já participou de outra campanha
                            </label>
                            {jaContatados > 0 && (
                              <Aviso tom={campanha.filtro.incluirJaContatados ? "warn" : "neutro"} data-bloco="assistente-ja-contatados">
                                {numeroBR(jaContatados)} {plural(jaContatados, "lead desta lista já participou", "leads desta lista já participaram")} de outra
                                campanha.{" "}
                                {campanha.filtro.incluirJaContatados
                                  ? `${plural(jaContatados, "Ele vai receber", "Eles vão receber")} de novo.`
                                  : `${plural(jaContatados, "Fica", "Ficam")} de fora; marque acima para incluir.`}
                              </Aviso>
                            )}
                          </div>
                          <Button variant="link" size="link" className="self-start" onClick={irParaLeads} data-slot="assistente-nova-busca">
                            <Search aria-hidden />
                            Falta lead? Fazer uma nova busca
                          </Button>
                        </div>
                      </TabsContent>
                    </Tabs>
                  )}
                </section>
                <section className="flex flex-col gap-3 px-5 py-5" aria-labelledby="assistente-quem-entra" data-secao="quem">
                  <div className="flex items-center gap-3">
                    <Marca feito={quantos > 0} />
                    <h4 id="assistente-quem-entra" className="text-corpo font-semibold text-ink">
                      Quem entra
                    </h4>
                    {quantos > 0 && (
                      <span className="ml-auto text-apoio text-ink-2">
                        {numeroBR(quantos)} {plural(quantos, "lead", "leads")}, {dias} {plural(dias, "dia", "dias")}
                      </span>
                    )}
                  </div>
                  {quantos === 0 ? (
                    <EstadoVazio
                      tamanho="compacto"
                      className="items-start p-0 text-left"
                      texto={
                        semLista
                          ? "Escolha acima de onde vêm os contatos: uma lista de leads ou uma planilha."
                          : buscaEscolhida?.situacao === "buscando"
                          ? "A busca ainda está rodando. Volte quando ela ficar pronta, o rascunho fica salvo."
                          : "Ninguém nesse recorte. Tire um recorte ou faça uma nova busca."
                      }
                    />
                  ) : (
                    <div className="flex flex-col gap-4" data-slot="assistente-quem">
                      <p className="text-apoio text-ink-2">
                        <span className="text-numero tabular-nums text-ink">{numeroBR(quantos)}</span>{" "}
                        {plural(quantos, "lead", "leads")}. A {TETO_DIARIO} por dia, leva{" "}
                        <span className="font-semibold text-ink">
                          {dias} {plural(dias, "dia", "dias")}
                        </span>
                        .
                      </p>
                      <ul className="flex flex-wrap gap-1.5">
                        {(previa?.primeiros ?? []).slice(0, 8).map((nome, i) => (
                          <li key={`${i}-${nome}`} className="rounded-full bg-bloco px-2.5 py-1 text-legenda text-ink-2">
                            {nome}
                          </li>
                        ))}
                        {quantos > 8 && (
                          <li className="px-1 py-1 text-legenda text-ink-3">e mais {numeroBR(quantos - 8)}</li>
                        )}
                      </ul>
                    </div>
                  )}
                </section>
              </Card>
            </>
          )}

          {passo === 3 && (
            <>
              <EditorDeSequencia
                campanhaId={campanha.id}
                linhas={partes}
                aoMudar={(linhas) => aoMudar({ partes: linhas, variantes: primeirosTextos(linhas) })}
                fonte={fonte}
                camposDaLista={camposDaLista ?? []}
                exemplo={{ empresa: exemplo, campos: previa?.camposDoPrimeiro ?? {} }}
                em={datas.inicio}
                preenchidos={previa?.preenchidos}
                daLista={previa?.daLista}
              />
              {foraDaFila > 0 && (
                <Aviso tom="warn" data-bloco="assistente-fora-da-fila">
                  {numeroBR(foraDaFila)} {plural(foraDaFila, "lead fica", "leads ficam")} fora da fila: algum campo que a sequência usa está vazio na lista.
                </Aviso>
              )}
            </>
          )}

          {passo === 4 && (
            <>
              {/* O RESUMÃO (02/12/2026): só leitura, nada aqui leva a outro passo (para mudar,
                  "Voltar" ou os passos no topo). Tudo o que vai sair, numa olhada. */}
              <Card variant="conteudo" className="flex flex-col divide-y divide-line-soft" data-slot="confirmar-resumo">
                <dl className="grid gap-x-6 gap-y-4 px-5 py-5 sm:grid-cols-2">
                  <ItemDoResumo id="r-campanha" titulo="Campanha">
                    {campanha.nome.trim() || "Sem nome"}
                  </ItemDoResumo>
                  <ItemDoResumo id="r-numero" titulo="Número que envia">
                    {numero ? `${numero.nome} · ${rotuloDoNumero(numero.numero)}` : "Sem número"}
                  </ItemDoResumo>
                  <ItemDoResumo id="r-inicio" titulo="Início">
                    {datas.imediato ? "Hoje, assim que iniciar" : diaMesHoraSP(datas.inicio)}
                  </ItemDoResumo>
                  <ItemDoResumo id="r-envio" titulo="Envio">
                    {TETO_DIARIO} por dia, das {JANELA.inicioHora}h às {JANELA.fimHora}h
                    {ultimoDia ? `, termina por volta de ${ultimoDia.slice(8, 10)}/${ultimoDia.slice(5, 7)}` : ""}
                  </ItemDoResumo>
                  <ItemDoResumo id="r-contatos" titulo="Contatos">
                    {numeroBR(quantos)} {plural(quantos, "lead", "leads")} de {resumoDaLista}
                    {origem ? "" : `, ${recortes.join(", ")}`}
                    {foraDaFila > 0 ? `, ${numeroBR(foraDaFila)} fora da fila (campo vazio)` : ""}
                  </ItemDoResumo>
                  <ItemDoResumo id="r-agente" titulo="Quem atende as respostas">
                    {quemAtende?.nome ?? "O agente padrão da empresa"}
                  </ItemDoResumo>
                </dl>
                {/* Cada variante com as mensagens na ordem: uma variante esquecida aparece aqui. */}
                <div className="flex flex-col gap-3 px-5 py-5" data-secao="r-mensagem">
                  <p className="text-legenda text-ink-3">
                    Mensagem: {nVariantes} {plural(nVariantes, "variante", "variantes")}
                    {nVariantes > 1 ? ", revezando entre os leads" : ""}
                  </p>
                  <ul className="flex flex-col gap-2.5" data-slot="confirmar-variantes">
                    {primeirosTextos(partes).map((texto, i) => {
                      const daVariante = partes.filter((p) => p.variante === i);
                      return (
                        <li key={i} className="flex flex-col gap-0.5 text-apoio">
                          <p className="truncate text-ink-2">
                            <span className="font-semibold text-ink">Variante {String.fromCharCode(65 + i)}:</span> {texto || "sem texto"}
                          </p>
                          <p className="text-legenda text-ink-3">
                            {daVariante.length} {plural(daVariante.length, "mensagem", "mensagens")}: {daVariante.map((p) => NOME_DO_TIPO[p.tipo]).join(", ")}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </Card>
              {!tudoPronto && (
                <Aviso tom="warn" data-bloco="assistente-falta">
                  Falta completar: {PASSOS.slice(0, 3).filter((_, i) => !completos[i]).join(", ")}.
                </Aviso>
              )}
              {erro && (
                <Aviso tom="danger" data-bloco="assistente-erro">
                  {erro}
                </Aviso>
              )}
            </>
          )}
        </div>
      </AreaRolavel>

      <footer className="border-t border-line bg-raised px-4 py-3 md:px-8" data-slot="assistente-rodape">
        <div className={`mx-auto flex w-full ${largura} flex-wrap items-center gap-3`}>
          <span className="flex items-center gap-1.5 text-legenda text-ink-3" aria-live="polite" data-slot="assistente-salvo">
            <CircleCheck size={15} aria-hidden />
            {campanha.salvaEm >= montadoEm ? "Salvo agora" : `Salvo ${haQuanto(campanha.salvaEm, agora)}`}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" onClick={aoSair} data-slot="assistente-cancelar">
              Cancelar
            </Button>
            {passo > 1 && (
              <Button variant="outline" onClick={() => irPara(passo - 1)}>
                Voltar
              </Button>
            )}
            {passo < 4 ? (
              <Button onClick={() => irPara(passo + 1)} disabled={!completos[passo - 1]} data-slot="assistente-continuar">
                Continuar
              </Button>
            ) : (
              <Button onClick={aoIniciar} disabled={!tudoPronto} carregando={iniciando} data-slot="assistente-iniciar">
                {campanha.agendadaPara ? "Agendar" : "Iniciar"}
              </Button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}

const NOME_DO_TIPO: Record<LinhaDaParte["tipo"], string> = {
  texto: "texto",
  audio: "áudio",
  imagem: "imagem",
  video: "vídeo",
  documento: "documento",
};

/** Uma linha do resumo do Confirmar: rótulo pequeno em cima, o valor embaixo. */
function ItemDoResumo({ id, titulo, children }: { id: string; titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5" data-secao={id}>
      <dt className="text-legenda text-ink-3">{titulo}</dt>
      <dd className="text-apoio text-ink">{children}</dd>
    </div>
  );
}

export default memo(Assistente);

/** O telefone que envia, formatado; o nome da instância nunca aparece no lugar dele. */
function rotuloDoNumero(numero: string | null): string {
  return numero ? prettyPhone(numero) : "Número indisponível";
}
