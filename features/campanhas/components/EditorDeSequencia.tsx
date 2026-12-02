"use client";

import { useRef, useState } from "react";
import {
  Braces,
  ChevronDown,
  FileText,
  GripVertical,
  Image as Imagem,
  Link2,
  Mic,
  Plus,
  Trash2,
  Type,
  Upload,
  Video,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Aviso } from "@/components/ui/aviso";
import { cn } from "@/lib/utils";
import {
  MAXIMO_DE_PARTES,
  MAXIMO_DO_ARQUIVO,
  mimeConfere,
  partesParaLead,
  problemasDaSequencia,
  type LinhaDaParte,
  type ParteDaSequencia,
  type TipoDeParte,
} from "@/features/campanhas/sequencia";
import { LETRAS_DAS_VARIANTES, MAXIMO_DE_VARIANTES } from "@/features/campanhas/regras";
import CelularDaPrevia from "./CelularDaPrevia";
import type { FonteDeCampanhas } from "./tipos";

// O EDITOR DA SEQUÊNCIA (passo 3 do assistente, entrega 3 de docs/plano-agentes-por-campanha.md;
// redesenhado com o dono em 02/12/2026). Carregado sob demanda (`next/dynamic` no assistente):
// o peso dele não entra no JS de Campanhas. Cada mensagem é um cartão (número, tipo, punho de
// arrastar, recolher, remover); a variante (A, B, C) cobre a sequência inteira; o arquivo é
// "um por lead" (uma coluna da lista) ou "o mesmo para todos" (enviado por URL assinada no
// bucket `prospeccao-arquivos`, nunca pelo corpo da rota); à direita, um celular com o
// WhatsApp mostra como chega para um lead de verdade da lista. As regras são as do cron
// (`features/campanhas/sequencia.ts`).

const TIPOS: { tipo: TipoDeParte; rotulo: string; icone: typeof Type }[] = [
  { tipo: "texto", rotulo: "Texto", icone: Type },
  { tipo: "audio", rotulo: "Áudio (voz)", icone: Mic },
  { tipo: "imagem", rotulo: "Imagem", icone: Imagem },
  { tipo: "video", rotulo: "Vídeo", icone: Video },
  { tipo: "documento", rotulo: "Documento", icone: FileText },
];
const DO_TIPO = Object.fromEntries(TIPOS.map((t) => [t.tipo, t])) as Record<TipoDeParte, (typeof TIPOS)[number]>;
/** "o vídeo", "a imagem": para a frase do cartão vazio. */
const COM_ARTIGO: Record<Exclude<TipoDeParte, "texto">, string> = {
  audio: "o áudio",
  imagem: "a imagem",
  video: "o vídeo",
  documento: "o documento",
};
const LETRAS = LETRAS_DAS_VARIANTES;
const ACEITA: Record<Exclude<TipoDeParte, "texto">, string> = {
  audio: "audio/*",
  imagem: "image/*",
  video: "video/*",
  documento: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip",
};
/** O que cada campo fixo põe no texto (os da lista são o nome da coluna). */
const SENTIDO: Record<string, string> = { empresa: "nome da empresa", saudacao: "bom dia, boa tarde ou boa noite" };

/** O campo de um link `{coluna}` (o arquivo "um por lead"), ou null quando o link é fixo ou vazio. */
function colunaDoLink(link: string | null | undefined): string | null {
  const m = /^\{(\w+)\}$/.exec((link ?? "").trim());
  return m ? m[1] : null;
}

/**
 * De onde vem o arquivo, lido da própria parte (nunca de um estado da tela): "lead" é uma coluna
 * da lista (`link = '{coluna}'`), "todos" é o arquivo enviado, "fixo" é um link antigo sem campo
 * (só leitura até ser trocado), "vazio" ainda não escolheu. Escolher "o mesmo para todos" sem
 * arquivo NÃO grava `origem = 'arquivo'`: o banco recusa arquivo sem caminho
 * (`prospeccao_partes_forma`; o 500 ao salvar o rascunho de 02/12/2026).
 */
function deOndeVem(p: ParteDaSequencia): "lead" | "todos" | "fixo" | "vazio" {
  if (p.origem === "arquivo" && p.arquivo_path) return "todos";
  if (colunaDoLink(p.link)) return "lead";
  if (p.link?.trim()) return "fixo";
  return "vazio";
}

/** Insere `{campo}` no cursor do campo (ou no fim) e devolve o texto novo e onde o cursor fica. */
function comCampo(el: HTMLInputElement | HTMLTextAreaElement | null, atual: string, campo: string): { texto: string; cursor: number } {
  const inicio = el?.selectionStart ?? atual.length;
  const fim = el?.selectionEnd ?? inicio;
  const marca = `{${campo}}`;
  return { texto: atual.slice(0, inicio) + marca + atual.slice(fim), cursor: inicio + marca.length };
}

/**
 * "Inserir campo": um menu com os campos (02/12/2026, eram um botão por campo, e uma lista de dez
 * colunas virava uma fileira sem fim). O clique põe o campo no cursor, nunca digitado à mão.
 */
function MenuDeCampos({ campos, rotulo, aoInserir }: { campos: string[]; rotulo: string; aoInserir: (campo: string) => void }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="chip" aria-label={rotulo} onMouseDown={(e) => e.preventDefault()} data-slot="editor-inserir">
          <Braces size={14} aria-hidden />
          Inserir campo
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-72 min-w-56" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DropdownMenuLabel className="text-legenda text-ink-3">Troca pelo dado de cada lead</DropdownMenuLabel>
        {campos.map((c) => (
          <DropdownMenuItem key={c} onSelect={() => aoInserir(c)} data-campo={c}>
            <span className="font-mono text-legenda text-ink">{`{${c}}`}</span>
            {SENTIDO[c] && <span className="ml-auto pl-3 text-legenda text-ink-3">{SENTIDO[c]}</span>}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Uma parte nova do tipo escolhido (texto vazio, ou arquivo ainda por escolher). */
function parteNova(tipo: TipoDeParte): ParteDaSequencia {
  return tipo === "texto" ? { tipo, texto: "" } : { tipo, origem: "link", link: "", nome_arquivo: tipo === "documento" ? "" : null };
}

/** Renumera a ordem dentro de cada variante e as variantes de 0 em diante (o banco pede contínuo). */
function arrumar(linhas: LinhaDaParte[]): LinhaDaParte[] {
  const variantes = [...new Set(linhas.map((l) => l.variante))].sort((a, b) => a - b);
  return variantes.flatMap((v, i) =>
    linhas
      .filter((l) => l.variante === v)
      .sort((a, b) => a.ordem - b.ordem)
      .map((l, ordem) => ({ ...l, variante: i, ordem })),
  );
}

/** Tira o item `de` e o põe na posição `para`. */
function reordenar<T>(lista: T[], de: number, para: number): T[] {
  const nova = lista.slice();
  const [item] = nova.splice(de, 1);
  nova.splice(para, 0, item);
  return nova;
}

/** A altura do texto acompanha o que está escrito (2 a 10 linhas): um texto longo não vira rolagem dentro do cartão. */
function linhasDoTexto(texto: string): number {
  const linhas = texto.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 70)), 0);
  return Math.min(10, Math.max(2, linhas));
}

/** O que aparece no cabeçalho de um cartão recolhido. */
function resumoDaParte(p: ParteDaSequencia): string {
  if (p.tipo === "texto") return p.texto?.trim() || "Texto vazio";
  const onde = deOndeVem(p);
  if (onde === "lead") return `Um por lead, coluna ${colunaDoLink(p.link)}`;
  if (onde === "todos") return p.nome_arquivo || "Arquivo enviado";
  if (onde === "fixo") return "Link fixo";
  return "Falta escolher o arquivo";
}

export default function EditorDeSequencia({
  campanhaId,
  linhas,
  aoMudar,
  fonte,
  camposDaLista,
  exemplo,
  em,
  preenchidos = {},
  daLista,
}: {
  campanhaId: string;
  /** Todas as partes de todas as variantes (`prospeccao_partes`). */
  linhas: LinhaDaParte[];
  aoMudar: (linhas: LinhaDaParte[]) => void;
  fonte: FonteDeCampanhas;
  /** Os campos que a lista escolhida trouxe (as colunas da planilha). */
  camposDaLista: string[];
  /** Um lead de verdade da lista, para a prévia. */
  exemplo: { empresa: string; campos: Record<string, string> };
  /** O instante do envio (a saudação da hora). */
  em: number;
  /** Quantos leads da lista têm cada campo usado ("N de M leads com arquivo"). */
  preenchidos?: Record<string, number>;
  /** Quantos leads a lista tem. */
  daLista?: number;
}) {
  const campos = ["empresa", "saudacao", ...camposDaLista.filter((c) => c !== "empresa" && c !== "saudacao")];
  const textos = useRef<Record<number, HTMLTextAreaElement | null>>({});
  const nomes = useRef<Record<number, HTMLInputElement | null>>({});
  const inserir = (el: HTMLInputElement | HTMLTextAreaElement | null, atual: string, campo: string, gravar: (v: string) => void) => {
    const { texto, cursor } = comCampo(el, atual, campo);
    gravar(texto);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(cursor, cursor);
    });
  };
  const variantes = Math.max(1, new Set(linhas.map((l) => l.variante)).size);
  const [atual, setAtual] = useState(0);
  const v = Math.min(atual, variantes - 1);
  const partes = linhas.filter((l) => l.variante === v).sort((a, b) => a.ordem - b.ordem);
  const problemas = problemasDaSequencia(partes, camposDaLista);
  const [enviando, setEnviando] = useState<number | null>(null);
  const [erroDoEnvio, setErroDoEnvio] = useState<string | null>(null);
  const escolher = useRef<HTMLInputElement>(null);
  const alvo = useRef<number | null>(null);
  // Recolhidos por posição; andam junto quando um cartão é arrastado ou removido.
  const [recolhidas, setRecolhidas] = useState<boolean[]>([]);
  // Arrastar: só pelo punho (o cartão inteiro arrastável roubaria a seleção do texto).
  const [pegou, setPegou] = useState<number | null>(null);
  const [arrastando, setArrastando] = useState<number | null>(null);
  // Onde o cartão arrastado vai entrar: a posição ENTRE cartões (0 = antes do primeiro,
  // n = depois do último), pela metade de cima ou de baixo do cartão sob o ponteiro. Uma
  // linha da marca mostra o lugar; soltar onde ele já está não mostra linha nenhuma.
  const [destino, setDestino] = useState<number | null>(null);

  const trocarDaVariante = (novas: ParteDaSequencia[]) =>
    aoMudar(arrumar([...linhas.filter((l) => l.variante !== v), ...novas.map((p, ordem) => ({ ...p, variante: v, ordem }))]));
  const mudarParte = (i: number, patch: Partial<ParteDaSequencia>) =>
    trocarDaVariante(partes.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const mover = (de: number, para: number) => {
    if (para < 0 || para >= partes.length || de === para) return;
    trocarDaVariante(reordenar(partes, de, para));
    setRecolhidas((r) => reordenar(Array.from({ length: partes.length }, (_, k) => r[k] ?? false), de, para));
  };
  const remover = (i: number) => {
    trocarDaVariante(partes.filter((_, j) => j !== i));
    setRecolhidas((r) => r.filter((_, j) => j !== i));
  };
  const trocarVariante = (n: number) => {
    setAtual(n);
    setRecolhidas([]);
  };
  const novaVariante = () => {
    // A variante nova começa como cópia da atual: quase sempre muda só um texto.
    aoMudar(arrumar([...linhas, ...partes.map((p) => ({ ...p, variante: variantes }))]));
    trocarVariante(variantes);
  };
  const removerVariante = () => {
    aoMudar(arrumar(linhas.filter((l) => l.variante !== v)));
    trocarVariante(Math.max(0, v - 1));
  };
  const soltar = () => {
    setPegou(null);
    setArrastando(null);
    setDestino(null);
  };
  /** O destino só vale quando muda alguma coisa (antes ou depois dele mesmo é ficar onde está). */
  const destinoValido = arrastando !== null && destino !== null && destino !== arrastando && destino !== arrastando + 1;
  const soltarNoDestino = () => {
    if (arrastando !== null && destino !== null && destinoValido) mover(arrastando, destino > arrastando ? destino - 1 : destino);
    soltar();
  };

  const enviarArquivo = async (arquivo: File) => {
    const i = alvo.current;
    if (i === null) return;
    const parte = partes[i];
    if (parte.tipo === "texto") return;
    setErroDoEnvio(null);
    if (arquivo.size > MAXIMO_DO_ARQUIVO) return setErroDoEnvio("O arquivo passa de 16 MB, o limite do WhatsApp.");
    if (!mimeConfere(parte.tipo, arquivo.type)) return setErroDoEnvio(`Esse arquivo não é ${DO_TIPO[parte.tipo].rotulo.toLowerCase()}.`);
    setEnviando(i);
    try {
      const path = await fonte.enviarArquivo(campanhaId, arquivo);
      mudarParte(i, {
        origem: "arquivo",
        link: null,
        arquivo_path: path,
        mime: arquivo.type,
        nome_arquivo: parte.tipo === "documento" ? parte.nome_arquivo || arquivo.name : arquivo.name,
      });
    } catch {
      setErroDoEnvio("Não deu para enviar o arquivo. Tente de novo.");
    } finally {
      setEnviando(null);
    }
  };
  const pedirArquivo = (i: number, tipo: Exclude<TipoDeParte, "texto">) => {
    alvo.current = i;
    escolher.current?.setAttribute("accept", ACEITA[tipo]);
    escolher.current?.click();
  };
  /** Volta a parte para "ainda não escolhido" (o nome do documento fica). */
  const limparArquivo = (i: number) => mudarParte(i, { origem: "link", link: "", arquivo_path: null, mime: null });

  const previa = partesParaLead(partes, { empresa: exemplo.empresa, campos: exemplo.campos }, em);
  const cheio = partes.length >= MAXIMO_DE_PARTES;

  return (
    <div className="flex flex-col gap-4" data-slot="editor-sequencia">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* A variante é uma aba sobre a sequência inteira (02/12/2026): a aba diz que tudo
            embaixo é da A; clicar na B troca a sequência toda. */}
        <Tabs value={String(v)} onValueChange={(x) => trocarVariante(Number(x))} className="gap-3">
          <div className="flex items-start gap-1 border-b border-line-soft">
            <TabsList aria-label="Variantes">
              {Array.from({ length: variantes }, (_, i) => (
                <TabsTrigger key={i} value={String(i)} data-slot="editor-variante">
                  Variante {LETRAS[i]}
                </TabsTrigger>
              ))}
            </TabsList>
            {variantes < MAXIMO_DE_VARIANTES && (
              // Só o "+": ao lado das abas, já diz que cria uma variante. Na altura do texto da aba.
              <Button
                variant="brand-ghost"
                size="none"
                className="size-6 justify-center rounded-md"
                aria-label="Nova variante"
                title="Nova variante"
                onClick={novaVariante}
                data-slot="editor-nova-variante"
              >
                <Plus size={15} aria-hidden />
              </Button>
            )}
            {variantes > 1 && (
              <Button variant="danger-ghost" size="chip" className="-mt-0.5 ml-auto" onClick={removerVariante}>
                <Trash2 size={13} aria-hidden />
                Remover {LETRAS[v]}
              </Button>
            )}
          </div>
          <TabsContent value={String(v)} className="flex flex-col gap-2.5">
          <ol
            className="flex flex-col gap-2.5"
            aria-label={`Sequência da variante ${LETRAS[v]}`}
            onDragOver={(e) => {
              if (arrastando === null) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
            }}
            onDrop={(e) => {
              e.preventDefault();
              soltarNoDestino();
            }}
          >
            {partes.map((p, i) => {
              const Icone = DO_TIPO[p.tipo].icone;
              const recolhida = recolhidas[i] ?? false;
              return (
                <li
                  key={i}
                  draggable={pegou === i}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    // O HTML exige carga no dataTransfer para o arraste começar no Firefox.
                    e.dataTransfer.setData("text/plain", String(i));
                    setArrastando(i);
                  }}
                  onDragOver={(e) => {
                    if (arrastando === null) return;
                    const caixa = e.currentTarget.getBoundingClientRect();
                    setDestino(e.clientY < caixa.top + caixa.height / 2 ? i : i + 1);
                  }}
                  onDragEnd={soltar}
                  className="relative"
                  data-slot="editor-parte"
                  data-tipo={p.tipo}
                >
                  {destinoValido && destino === i && <LinhaDeDestino lado="antes" />}
                  {destinoValido && destino === partes.length && i === partes.length - 1 && <LinhaDeDestino lado="depois" />}
                  <Card
                    className={cn(
                      "flex flex-col gap-2 px-3 py-2.5 transition-opacity",
                      arrastando === i && "opacity-40",
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-brand-surface text-legenda font-semibold text-brand-ink">
                        {i + 1}
                      </span>
                      <Icone size={15} aria-hidden className="shrink-0 text-brand-ink" />
                      <span className="shrink-0 text-apoio font-semibold text-ink">{DO_TIPO[p.tipo].rotulo}</span>
                      {recolhida && <span className="min-w-0 flex-1 truncate text-apoio text-ink-3">{resumoDaParte(p)}</span>}
                      <div className="ml-auto flex shrink-0 items-center">
                        {/* O campo do texto mora no cabeçalho: uma linha a menos por cartão. */}
                        {p.tipo === "texto" && !recolhida && (
                          <MenuDeCampos
                            campos={campos}
                            rotulo={`Inserir campo no texto da mensagem ${i + 1}`}
                            aoInserir={(c) => inserir(textos.current[i] ?? null, p.texto ?? "", c, (texto) => mudarParte(i, { texto }))}
                          />
                        )}
                        {/* O punho: arrasta com o mouse e responde às setas para cima e para baixo
                            (o arraste do HTML não funciona por teclado). */}
                        <Button
                          variant="ghost"
                          size="icon-chrome"
                          className="cursor-grab active:cursor-grabbing"
                          aria-label={`Mover a mensagem ${i + 1}. Arraste, ou use as setas para cima e para baixo.`}
                          onPointerDown={() => setPegou(i)}
                          onPointerUp={() => setPegou(null)}
                          onKeyDown={(e) => {
                            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                              e.preventDefault();
                              mover(i, e.key === "ArrowUp" ? i - 1 : i + 1);
                            }
                          }}
                          data-slot="editor-punho"
                        >
                          <GripVertical size={15} aria-hidden />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-chrome"
                          aria-label={recolhida ? `Abrir a mensagem ${i + 1}` : `Recolher a mensagem ${i + 1}`}
                          aria-expanded={!recolhida}
                          onClick={() => setRecolhidas((r) => Object.assign(Array.from({ length: partes.length }, (_, k) => r[k] ?? false), { [i]: !recolhida }))}
                        >
                          <ChevronDown size={15} aria-hidden className={cn("transition-transform", recolhida && "-rotate-90")} />
                        </Button>
                        <Button variant="danger-ghost" size="icon-chrome" aria-label={`Remover a mensagem ${i + 1}`} onClick={() => remover(i)}>
                          <Trash2 size={14} aria-hidden />
                        </Button>
                      </div>
                    </div>

                    {!recolhida &&
                      (p.tipo === "texto" ? (
                        <Textarea
                          ref={(el) => {
                            textos.current[i] = el;
                          }}
                          value={p.texto ?? ""}
                          rows={linhasDoTexto(p.texto ?? "")}
                          aria-label={`Texto da mensagem ${i + 1}`}
                          onChange={(e) => mudarParte(i, { texto: e.target.value })}
                          data-slot="editor-texto"
                        />
                      ) : (
                        <div className="flex flex-col gap-2">
                          <ArquivoDaParte
                            parte={p}
                            indice={i}
                            camposDaLista={camposDaLista}
                            preenchidos={preenchidos}
                            daLista={daLista}
                            enviando={enviando === i}
                            aoEnviar={() => pedirArquivo(i, p.tipo as Exclude<TipoDeParte, "texto">)}
                            aoEscolherColuna={(c) => mudarParte(i, { origem: "link", link: `{${c}}`, arquivo_path: null, mime: null })}
                            aoLimpar={() => limparArquivo(i)}
                          />
                          {p.tipo === "documento" && (
                            <div className="flex items-center gap-2">
                              <span className="shrink-0 text-legenda text-ink-3">Nome do arquivo</span>
                              <Input
                                ref={(el) => {
                                  nomes.current[i] = el;
                                }}
                                value={p.nome_arquivo ?? ""}
                                placeholder="Nome original do arquivo"
                                aria-label={`Nome do arquivo da mensagem ${i + 1}`}
                                onChange={(e) => mudarParte(i, { nome_arquivo: e.target.value })}
                              />
                              <MenuDeCampos
                                campos={campos}
                                rotulo={`Inserir campo no nome do arquivo da mensagem ${i + 1}`}
                                aoInserir={(c) =>
                                  inserir(nomes.current[i] ?? null, p.nome_arquivo ?? "", c, (nome_arquivo) => mudarParte(i, { nome_arquivo }))
                                }
                              />
                            </div>
                          )}
                        </div>
                      ))}
                  </Card>
                </li>
              );
            })}
          </ol>

          {/* Só um "+" à direita, no raio dos cartões (02/12/2026); no teto ele fica, apagado,
              com o porquê ao lado. */}
          <div className="flex items-center justify-end gap-2.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="none"
                  className="h-9 w-14 justify-center rounded-xl text-brand-ink"
                  aria-label="Adicionar mensagem"
                  disabled={cheio}
                  data-slot="editor-adicionar"
                >
                  <Plus size={16} aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {TIPOS.map((t) => (
                  <DropdownMenuItem key={t.tipo} onSelect={() => trocarDaVariante([...partes, parteNova(t.tipo)])}>
                    <t.icone aria-hidden />
                    {t.rotulo}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            {cheio && (
              <p className="order-first text-legenda text-ink-3" data-slot="editor-teto">
                No máximo {MAXIMO_DE_PARTES} mensagens por variante: a sequência inteira sai em um envio.
              </p>
            )}
          </div>

          {problemas.length > 0 && (
            <p className="text-legenda text-warn-ink" data-slot="editor-problemas">
              {problemas.join(". ")}.
            </p>
          )}
          {erroDoEnvio && <Aviso tom="danger">{erroDoEnvio}</Aviso>}
          </TabsContent>
        </Tabs>

        <div className="lg:sticky lg:top-0">
          <CelularDaPrevia lead={exemplo.empresa} partes={previa} em={em} />
        </div>
      </div>

      <input
        ref={escolher}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void enviarArquivo(f);
        }}
      />
    </div>
  );
}

/** A linha da marca no vão entre dois cartões: onde o cartão arrastado vai entrar. */
function LinhaDeDestino({ lado }: { lado: "antes" | "depois" }) {
  return (
    <span
      aria-hidden
      data-slot="editor-destino"
      className={cn("pointer-events-none absolute inset-x-0 z-10 h-[3px] rounded-full bg-brand", lado === "antes" ? "-top-[7px]" : "-bottom-[7px]")}
    />
  );
}

/** O arquivo de uma mensagem: escolher de onde vem, ou o que já foi escolhido, com o "x" para trocar. */
function ArquivoDaParte({
  parte,
  indice,
  camposDaLista,
  preenchidos,
  daLista,
  enviando,
  aoEnviar,
  aoEscolherColuna,
  aoLimpar,
}: {
  parte: ParteDaSequencia;
  indice: number;
  camposDaLista: string[];
  preenchidos: Record<string, number>;
  daLista?: number;
  enviando: boolean;
  aoEnviar: () => void;
  aoEscolherColuna: (coluna: string) => void;
  aoLimpar: () => void;
}) {
  const tipo = parte.tipo as Exclude<TipoDeParte, "texto">;
  const onde = deOndeVem(parte);
  const coluna = colunaDoLink(parte.link);
  const opcoes = coluna && !camposDaLista.includes(coluna) ? [coluna, ...camposDaLista] : camposDaLista;
  const n = indice + 1;

  const seletorDeColuna = (
    <Select value={coluna ?? ""} onValueChange={aoEscolherColuna}>
      <SelectTrigger className="w-full sm:w-56" aria-label={`Coluna com o link da mensagem ${n}`}>
        <SelectValue placeholder="Usar uma coluna da lista" />
      </SelectTrigger>
      <SelectContent>
        {opcoes.map((c) => (
          <SelectItem key={c} value={c}>
            {c}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  if (onde === "vazio")
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-line-strong bg-bloco px-3 py-2" data-slot="editor-arquivo-vazio">
        <p className="mr-auto text-apoio text-ink-2">Escolha {COM_ARTIGO[tipo]} desta mensagem.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="chip" carregando={enviando} onClick={aoEnviar}>
            <Upload size={14} aria-hidden />
            Enviar arquivo, o mesmo para todos
          </Button>
          {opcoes.length > 0 ? (
            seletorDeColuna
          ) : (
            <span className="text-legenda text-ink-3">ou escolha no passo Contatos uma lista com uma coluna de links</span>
          )}
        </div>
      </div>
    );

  const Icone = onde === "lead" ? Link2 : DO_TIPO[tipo].icone;
  const cheios = coluna ? preenchidos[coluna] : undefined;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line-soft bg-bloco px-3 py-2" data-slot="editor-arquivo" data-origem={onde}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-raised text-brand-ink">
        <Icone size={17} aria-hidden />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {onde === "lead" ? (
          <>
            <span className="text-apoio font-semibold text-ink">Um por lead, da coluna</span>
            {cheios !== undefined && daLista !== undefined && (
              <span className="text-legenda text-ink-3" data-slot="editor-com-arquivo">
                {cheios} de {daLista} leads com arquivo
              </span>
            )}
          </>
        ) : onde === "todos" ? (
          <>
            <span className="truncate text-apoio font-semibold text-ink">{parte.nome_arquivo || "Arquivo enviado"}</span>
            <span className="text-legenda text-ink-3">O mesmo para todos{parte.mime ? `, ${parte.mime}` : ""}</span>
          </>
        ) : (
          <>
            <span className="text-apoio font-semibold text-ink">Link fixo, o mesmo para todos</span>
            <span className="break-all text-legenda text-ink-3" data-slot="editor-link-antigo">
              {parte.link}
            </span>
          </>
        )}
      </div>
      {onde === "lead" ? (
        seletorDeColuna
      ) : (
        <Button variant="outline" size="chip" carregando={enviando} onClick={aoEnviar}>
          <Upload size={14} aria-hidden />
          Trocar arquivo
        </Button>
      )}
      <Button variant="ghost" size="icon-chrome" aria-label={`Tirar o arquivo da mensagem ${n}`} onClick={aoLimpar}>
        <X size={14} aria-hidden />
      </Button>
    </div>
  );
}
