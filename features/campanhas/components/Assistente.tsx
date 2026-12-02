"use client";

import { memo, useState } from "react";
import dynamic from "next/dynamic";
import { Check, CircleCheck, Search } from "lucide-react";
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
import { camposDaSequencia, partesParaLead, primeirosTextos, type LinhaDaParte } from "@/features/campanhas/sequencia";
import { Stat, StatLegenda, StatRotulo, StatValor } from "@/components/ui/stat";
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
// O celular da prévia no Confirmar, também sob demanda (o mesmo do editor).
const CelularDaPrevia = dynamic(() => import("./CelularDaPrevia"));

/** A sequência da campanha: a gravada, ou as variantes de texto de uma campanha antiga (uma parte cada). */
export function partesDoRascunho(c: { partes: LinhaDaParte[]; variantes: string[] }): LinhaDaParte[] {
  if (c.partes.length > 0) return c.partes;
  return c.variantes.map((texto, variante) => ({
    tipo: "texto",
    texto,
    variante,
    ordem: 0,
  }));
}

const PREVIA_VAZIA: PreviaDoFiltro = {
  total: 0,
  primeiros: [],
  origem: null,
  jaContatados: 0,
};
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

/** Um campo do passo: o rótulo em cima, o controle e a legenda embaixo (sem sanfona desde 02/12/2026). */
function Campo({ rotulo, id, children }: { rotulo: string; id?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {id ? (
        <label htmlFor={id} className="text-apoio font-semibold text-ink">
          {rotulo}
        </label>
      ) : (
        <Rotulo>{rotulo}</Rotulo>
      )}
      {children}
    </div>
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
  const irPara = (p: number) => aoMudar({ passo: p });
  // Qual variante o celular do Confirmar mostra.
  const [varDaPrevia, setVarDaPrevia] = useState(0);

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
  const problemasDaMensagem = problemasParaIniciar({
    ...campanha,
    partes,
    camposDaLista,
    agora,
  }).filter((p) => p.startsWith("Variante") || p.startsWith("Falta a mensagem") || p.startsWith("No máximo"));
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

  // A MESMA largura em todos os passos (02/12/2026): o topo com os passos não muda de
  // tamanho ao trocar de passo, e Campanha, Contatos e Confirmar usam a lateral.
  const largura = "max-w-6xl";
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
        {/* O respiro fica fora da largura: o conteúdo alinha com o topo e o rodapé. */}
        <div className="px-4 py-8 md:px-8">
          <div className={`mx-auto flex w-full ${largura} flex-col gap-5`}>
            {passo === 1 && (
              // Sem sanfona (02/12/2026): os quatro campos à vista, em dois cartões lado a lado.
              <div className="grid items-start gap-5 lg:grid-cols-2" data-slot="assistente-campanha">
                <Card variant="conteudo" className="flex flex-col gap-5 p-5">
                  <Campo rotulo="Nome da campanha" id="assistente-nome">
                    <Input
                      id="assistente-nome"
                      value={campanha.nome}
                      onChange={(e) => aoMudar({ nome: e.target.value })}
                      placeholder="Estética em Mutum"
                      aria-label="Nome da campanha"
                      autoFocus
                    />
                  </Campo>
                  <Campo rotulo="Quando começa">
                    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quando começa">
                      <Button
                        variant="alternavel"
                        size="field"
                        aria-pressed={campanha.agendadaPara === null}
                        onClick={() => aoMudar({ agendadaPara: null })}
                      >
                        Hoje, assim que iniciar
                      </Button>
                      <Button
                        variant="alternavel"
                        size="field"
                        aria-pressed={campanha.agendadaPara !== null}
                        onClick={() =>
                          campanha.agendadaPara === null &&
                          aoMudar({
                            agendadaPara: inicioDoDiaSP(somarDias(diaIsoSP(agora), 1)) + JANELA.inicioHora * HORA,
                          })
                        }
                      >
                        Agendar
                      </Button>
                      {campanha.agendadaPara !== null && (
                        <Input
                          type="date"
                          className="w-44"
                          aria-label="Dia"
                          value={dataAgendada}
                          min={somarDias(diaIsoSP(agora), 1)}
                          onChange={(e) =>
                            e.target.value &&
                            aoMudar({
                              agendadaPara: inicioDoDiaSP(e.target.value) + JANELA.inicioHora * HORA,
                            })
                          }
                        />
                      )}
                    </div>
                    <span className="text-legenda text-ink-3">
                      {campanha.agendadaPara !== null
                        ? `Começa às ${JANELA.inicioHora}h desse dia.`
                        : `Envia das ${JANELA.inicioHora}h às ${JANELA.fimHora}h; depois disso, começa no próximo dia de envio.`}
                    </span>
                  </Campo>
                </Card>
                <Card variant="conteudo" className="flex flex-col gap-5 p-5">
                  <Campo rotulo="Número que envia">
                    <Select value={campanha.conexaoId ?? ""} onValueChange={(v) => aoMudar({ conexaoId: v, agenteId: null })}>
                      <SelectTrigger size="field" className="w-full" aria-label="Número que envia" data-slot="assistente-numero">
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
                  </Campo>
                  <Campo rotulo="Quem atende as respostas">
                    <Select
                      value={campanha.agenteId ?? agentes.find((a) => a.padrao)?.id ?? ""}
                      onValueChange={(v) =>
                        aoMudar({
                          agenteId: agentes.find((a) => a.id === v)?.padrao ? null : v,
                        })
                      }
                      disabled={agentes.length === 0}
                    >
                      <SelectTrigger size="field" className="w-full" aria-label="Quem atende as respostas" data-slot="assistente-agente">
                        <SelectValue placeholder={numero ? "O agente padrão da empresa" : "Escolha o número antes"} />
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
                  </Campo>
                </Card>
              </div>
            )}

            {passo === 2 && (
              // Sem sanfona (02/12/2026): a lista e o recorte à esquerda; à direita, quem entra,
              // que muda à vista quando um recorte muda.
              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                <Card variant="conteudo" className="px-5 py-5" data-slot="assistente-contatos" aria-label="Lista" data-secao="lista">
                  {origem ? (
                    <div className="flex flex-col gap-3">
                      <p className="text-apoio text-ink-2">
                        Os leads de <span className="font-semibold text-ink">{origem.nome}</span> que receberam e não responderam.
                      </p>
                      <Button
                        variant="link"
                        size="link"
                        className="self-start"
                        onClick={() =>
                          aoMudar({
                            filtro: {
                              ...campanha.filtro,
                              quemNaoRespondeuDe: null,
                              buscaId: "",
                            },
                          })
                        }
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
                            aoMudar({
                              filtro: { ...campanha.filtro, buscaId },
                            });
                          }}
                        />
                      </TabsContent>
                      <TabsContent value="lista" forceMount>
                        <div className="flex flex-col gap-4">
                          <label className="flex max-w-sm flex-col gap-1.5">
                            <Rotulo>Lista</Rotulo>
                            <Select
                              value={campanha.filtro.buscaId}
                              onValueChange={(v) =>
                                aoMudar({
                                  filtro: { ...campanha.filtro, buscaId: v },
                                })
                              }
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
                                onCheckedChange={(v) =>
                                  aoMudar({
                                    filtro: {
                                      ...campanha.filtro,
                                      soMarcadosComoBons: v === true,
                                    },
                                  })
                                }
                              />
                              Só os que marquei como bons
                            </label>
                            <label className="flex items-center gap-2.5 text-apoio text-ink">
                              <Checkbox
                                checked={campanha.filtro.soSemSiteProprio}
                                onCheckedChange={(v) =>
                                  aoMudar({
                                    filtro: {
                                      ...campanha.filtro,
                                      soSemSiteProprio: v === true,
                                    },
                                  })
                                }
                              />
                              Só quem não tem site próprio
                            </label>
                            <label className="flex items-center gap-2.5 text-apoio text-ink">
                              <Checkbox
                                checked={campanha.filtro.incluirJaContatados}
                                onCheckedChange={(v) =>
                                  aoMudar({
                                    filtro: {
                                      ...campanha.filtro,
                                      incluirJaContatados: v === true,
                                    },
                                  })
                                }
                                data-slot="assistente-incluir-contatados"
                              />
                              Incluir quem já participou de outra campanha
                            </label>
                            {jaContatados > 0 && (
                              <Aviso tom={campanha.filtro.incluirJaContatados ? "warn" : "neutro"} data-bloco="assistente-ja-contatados">
                                {numeroBR(jaContatados)}{" "}
                                {plural(jaContatados, "lead desta lista já participou", "leads desta lista já participaram")} de outra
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
                </Card>
                <Card
                  variant="conteudo"
                  className="flex flex-col gap-4 px-5 py-5 lg:sticky lg:top-0"
                  aria-labelledby="assistente-quem-entra"
                  data-secao="quem"
                >
                  <div className="flex items-center gap-2.5">
                    <Marca feito={quantos > 0} />
                    <h4 id="assistente-quem-entra" className="text-corpo font-semibold text-ink">
                      Quem entra
                    </h4>
                  </div>
                  {quantos === 0 ? (
                    <EstadoVazio
                      tamanho="compacto"
                      className="items-start p-0 text-left"
                      texto={
                        semLista
                          ? "Escolha de onde vêm os contatos: uma lista de leads ou uma planilha."
                          : buscaEscolhida?.situacao === "buscando"
                            ? "A busca ainda está rodando. Volte quando ela ficar pronta, o rascunho fica salvo."
                            : "Ninguém nesse recorte. Tire um recorte ou faça uma nova busca."
                      }
                    />
                  ) : (
                    <div className="flex flex-col gap-4" data-slot="assistente-quem">
                      <div>
                        <p className="text-manchete tabular-nums text-ink">{numeroBR(quantos)}</p>
                        <p className="text-apoio text-ink-2">
                          {plural(quantos, "lead", "leads")}, {dias} {plural(dias, "dia", "dias")}
                        </p>
                      </div>
                      <p className="text-legenda text-ink-3">
                        A {TETO_DIARIO} por dia, das {JANELA.inicioHora}h às {JANELA.fimHora}h
                        {ultimoDia ? `; termina por volta de ${ultimoDia.slice(8, 10)}/${ultimoDia.slice(5, 7)}` : ""}.
                      </p>
                      <ul className="flex flex-wrap gap-1.5">
                        {(previa?.primeiros ?? []).slice(0, 8).map((nome, i) => (
                          <li key={`${i}-${nome}`} className="rounded-full bg-bloco px-2.5 py-1 text-legenda text-ink-2">
                            {nome}
                          </li>
                        ))}
                        {quantos > 8 && <li className="px-1 py-1 text-legenda text-ink-3">e mais {numeroBR(quantos - 8)}</li>}
                      </ul>
                    </div>
                  )}
                </Card>
              </div>
            )}

            {passo === 3 && (
              <>
                <EditorDeSequencia
                  campanhaId={campanha.id}
                  linhas={partes}
                  aoMudar={(linhas) =>
                    aoMudar({
                      partes: linhas,
                      variantes: primeirosTextos(linhas),
                    })
                  }
                  fonte={fonte}
                  camposDaLista={camposDaLista ?? []}
                  exemplo={{
                    empresa: exemplo,
                    campos: previa?.camposDoPrimeiro ?? {},
                  }}
                  em={datas.inicio}
                  preenchidos={previa?.preenchidos}
                  daLista={previa?.daLista}
                />
                {foraDaFila > 0 && (
                  <Aviso tom="warn" data-bloco="assistente-fora-da-fila">
                    {numeroBR(foraDaFila)} {plural(foraDaFila, "lead fica", "leads ficam")} fora da fila: algum campo que a sequência usa
                    está vazio na lista.
                  </Aviso>
                )}
              </>
            )}

            {passo === 4 && (
              // O RESUMÃO (02/12/2026): só leitura, com peso para o que importa (quantos, quando,
              // até quando) e o celular com a variante ao lado. Para mudar, "Voltar" ou os passos.
              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="flex flex-col gap-4" data-slot="confirmar-resumo">
                  <Card variant="conteudo" className="flex flex-col gap-5 p-6">
                    <div className="flex flex-col gap-1" data-secao="r-campanha">
                      <p className="text-rotulo uppercase text-ink-3">{campanha.agendadaPara ? "Agendada" : "Pronta para iniciar"}</p>
                      <h3 className="text-titulo text-ink">{campanha.nome.trim() || "Sem nome"}</h3>
                      <p className="text-apoio text-ink-2">
                        Sai pelo{" "}
                        <span className="font-semibold text-ink">
                          {numero ? `${numero.nome} · ${rotuloDoNumero(numero.numero)}` : "número ainda não escolhido"}
                        </span>
                        , e quem responder fala com{" "}
                        <span className="font-semibold text-ink">{quemAtende?.nome ?? "o agente padrão da empresa"}</span>.
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Stat tamanho="compacto" data-secao="r-contatos">
                        <StatRotulo>Leads</StatRotulo>
                        <StatValor>{numeroBR(quantos)}</StatValor>
                      </Stat>
                      <Stat tamanho="compacto" data-secao="r-inicio">
                        <StatRotulo>Começa</StatRotulo>
                        <StatValor>{datas.imediato ? "Hoje" : diaMesHoraSP(datas.inicio).split(",")[0]}</StatValor>
                        <StatLegenda>
                          {datas.imediato ? "assim que iniciar" : `às ${diaMesHoraSP(datas.inicio).split(", ")[1] ?? ""}`}
                        </StatLegenda>
                      </Stat>
                      <Stat tamanho="compacto" data-secao="r-fim">
                        <StatRotulo>Termina</StatRotulo>
                        <StatValor>{ultimoDia ? `${ultimoDia.slice(8, 10)}/${ultimoDia.slice(5, 7)}` : "-"}</StatValor>
                        <StatLegenda>
                          {dias} {plural(dias, "dia", "dias")} de envio
                        </StatLegenda>
                      </Stat>
                      <Stat tamanho="compacto" data-secao="r-envio">
                        <StatRotulo>Por dia</StatRotulo>
                        <StatValor>{TETO_DIARIO}</StatValor>
                        <StatLegenda>
                          das {JANELA.inicioHora}h às {JANELA.fimHora}h
                        </StatLegenda>
                      </Stat>
                    </div>
                  </Card>

                  <Card variant="conteudo" className="flex flex-col gap-1 p-5" data-secao="r-lista">
                    <p className="text-legenda text-ink-3">Contatos</p>
                    <p className="text-apoio text-ink">
                      {resumoDaLista}
                      {origem ? "" : `, ${recortes.join(", ")}`}
                    </p>
                    {foraDaFila > 0 && (
                      <p className="text-legenda text-warn-ink">
                        {numeroBR(foraDaFila)} {plural(foraDaFila, "lead fica", "leads ficam")} fora da fila: algum campo que a sequência
                        usa está vazio na lista.
                      </p>
                    )}
                  </Card>

                  {/* Cada variante com as mensagens na ordem: uma variante esquecida aparece aqui. */}
                  <Card variant="conteudo" className="flex flex-col gap-3 p-5" data-secao="r-mensagem">
                    <p className="text-legenda text-ink-3">
                      Mensagem: {nVariantes} {plural(nVariantes, "variante", "variantes")}
                      {nVariantes > 1 ? ", revezando entre os leads" : ""}
                    </p>
                    <ul className="flex flex-col divide-y divide-line-soft" data-slot="confirmar-variantes">
                      {primeirosTextos(partes).map((texto, i) => {
                        const daVariante = partes.filter((p) => p.variante === i).sort((a, b) => a.ordem - b.ordem);
                        return (
                          <li key={i} className="flex flex-col gap-1.5 py-2.5 first:pt-0 last:pb-0">
                            <p className="truncate text-apoio text-ink-2">
                              <span className="font-semibold text-ink">Variante {String.fromCharCode(65 + i)}:</span> {texto || "sem texto"}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {daVariante.map((p, k) => (
                                <span key={k} className="rounded-full bg-bloco px-2 py-0.5 text-legenda text-ink-2">
                                  {k + 1}. {NOME_DO_TIPO[p.tipo]}
                                </span>
                              ))}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </Card>

                  {!tudoPronto && (
                    <Aviso tom="warn" data-bloco="assistente-falta">
                      Falta completar:{" "}
                      {PASSOS.slice(0, 3)
                        .filter((_, i) => !completos[i])
                        .join(", ")}
                      .
                    </Aviso>
                  )}
                  {erro && (
                    <Aviso tom="danger" data-bloco="assistente-erro">
                      {erro}
                    </Aviso>
                  )}
                </div>

                <div className="flex flex-col gap-3 lg:sticky lg:top-0" data-slot="confirmar-celular">
                  {nVariantes > 1 && (
                    <Tabs value={String(Math.min(varDaPrevia, nVariantes - 1))} onValueChange={(x) => setVarDaPrevia(Number(x))}>
                      <TabsList aria-label="Variante na prévia" className="self-center">
                        {Array.from({ length: nVariantes }, (_, i) => (
                          <TabsTrigger key={i} value={String(i)}>
                            Variante {String.fromCharCode(65 + i)}
                          </TabsTrigger>
                        ))}
                      </TabsList>
                    </Tabs>
                  )}
                  <CelularDaPrevia
                    lead={exemplo}
                    partes={partesParaLead(
                      partes.filter((p) => p.variante === Math.min(varDaPrevia, nVariantes - 1)).sort((a, b) => a.ordem - b.ordem),
                      {
                        empresa: exemplo,
                        campos: previa?.camposDoPrimeiro ?? {},
                      },
                      datas.inicio,
                    )}
                    em={datas.inicio}
                  />
                </div>
              </div>
            )}
          </div>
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

export default memo(Assistente);

/** O telefone que envia, formatado; o nome da instância nunca aparece no lugar dele. */
function rotuloDoNumero(numero: string | null): string {
  return numero ? prettyPhone(numero) : "Número indisponível";
}
