"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, FileText, Image as Imagem, Mic, Plus, Trash2, Type, Upload, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Aviso } from "@/components/ui/aviso";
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
import type { FonteDeCampanhas } from "./tipos";

// O EDITOR DA SEQUÊNCIA (passo 3 do assistente, entrega 3 de docs/plano-agentes-por-campanha.md,
// canvas aprovado em 27/11/2026). Carregado sob demanda (`next/dynamic` no assistente): o peso
// dele não entra no JS de Campanhas. Cada parte é um cartão (tipo, Subir/Descer, remover); a
// variante (A, B, C) cobre a sequência inteira; arquivo por link (com campos) ou enviado (um
// para todos, por URL assinada no bucket `prospeccao-arquivos`, nunca pelo corpo da rota);
// à direita, como chega para um lead de verdade da lista. As regras são as do cron
// (`features/campanhas/sequencia.ts`).

const TIPOS: { tipo: TipoDeParte; rotulo: string; icone: typeof Type }[] = [
  { tipo: "texto", rotulo: "Texto", icone: Type },
  { tipo: "audio", rotulo: "Áudio (voz)", icone: Mic },
  { tipo: "imagem", rotulo: "Imagem", icone: Imagem },
  { tipo: "video", rotulo: "Vídeo", icone: Video },
  { tipo: "documento", rotulo: "Documento", icone: FileText },
];
const ROTULO = Object.fromEntries(TIPOS.map((t) => [t.tipo, t.rotulo])) as Record<TipoDeParte, string>;
const LETRAS = LETRAS_DAS_VARIANTES;
const ACEITA: Record<Exclude<TipoDeParte, "texto">, string> = {
  audio: "audio/*",
  imagem: "image/*",
  video: "video/*",
  documento: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip",
};

/** O campo de um link `{coluna}` (o arquivo "um por lead"), ou null quando o link é fixo ou vazio. */
function colunaDoLink(link: string | null | undefined): string | null {
  const m = /^\{(\w+)\}$/.exec((link ?? "").trim());
  return m ? m[1] : null;
}

/**
 * De onde vem o arquivo (02/12/2026, o campo de link livre saiu da tela): "um por lead" é uma
 * coluna da lista (`link = '{coluna}'`); "o mesmo para todos" é o arquivo enviado. Um link fixo
 * antigo (sem campo) abre como "o mesmo para todos", mostrado só para leitura até ser trocado.
 */
function origemDoArquivo(p: ParteDaSequencia): "lead" | "todos" {
  if (p.origem === "arquivo") return "todos";
  return p.link && !colunaDoLink(p.link) ? "todos" : "lead";
}

/** Insere `{campo}` no cursor do campo (ou no fim) e devolve o texto novo e onde o cursor fica. */
function comCampo(el: HTMLInputElement | HTMLTextAreaElement | null, atual: string, campo: string): { texto: string; cursor: number } {
  const inicio = el?.selectionStart ?? atual.length;
  const fim = el?.selectionEnd ?? inicio;
  const marca = `{${campo}}`;
  return { texto: atual.slice(0, inicio) + marca + atual.slice(fim), cursor: inicio + marca.length };
}

/** "Inserir:" e um botão por campo; o clique põe o campo no cursor (nunca digitado à mão). */
function BotoesDeCampo({ campos, rotulo, aoInserir }: { campos: string[]; rotulo: string; aoInserir: (campo: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={rotulo} data-slot="editor-inserir">
      <span className="text-legenda text-ink-3">Inserir:</span>
      {campos.map((c) => (
        <Button key={c} variant="outline" size="chip" onMouseDown={(e) => e.preventDefault()} onClick={() => aoInserir(c)}>
          {`{${c}}`}
        </Button>
      ))}
    </div>
  );
}

/** Uma parte nova do tipo escolhido (texto vazio, ou arquivo de uma coluna da lista, a escolher). */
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

  const trocarDaVariante = (novas: ParteDaSequencia[]) =>
    aoMudar(arrumar([...linhas.filter((l) => l.variante !== v), ...novas.map((p, ordem) => ({ ...p, variante: v, ordem }))]));
  const mudarParte = (i: number, patch: Partial<ParteDaSequencia>) =>
    trocarDaVariante(partes.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const mover = (i: number, d: -1 | 1) => {
    const novas = partes.slice();
    [novas[i], novas[i + d]] = [novas[i + d], novas[i]];
    trocarDaVariante(novas);
  };
  const novaVariante = () => {
    // A variante nova começa como cópia da atual: quase sempre muda só um texto.
    aoMudar(arrumar([...linhas, ...partes.map((p) => ({ ...p, variante: variantes }))]));
    setAtual(variantes);
  };
  const removerVariante = () => {
    aoMudar(arrumar(linhas.filter((l) => l.variante !== v)));
    setAtual(Math.max(0, v - 1));
  };

  const enviarArquivo = async (arquivo: File) => {
    const i = alvo.current;
    if (i === null) return;
    const parte = partes[i];
    if (parte.tipo === "texto") return;
    setErroDoEnvio(null);
    if (arquivo.size > MAXIMO_DO_ARQUIVO) return setErroDoEnvio("O arquivo passa de 16 MB, o limite do WhatsApp.");
    if (!mimeConfere(parte.tipo, arquivo.type)) return setErroDoEnvio(`Esse arquivo não é ${ROTULO[parte.tipo].toLowerCase()}.`);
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

  const previa = partesParaLead(partes, { empresa: exemplo.empresa, campos: exemplo.campos }, em);

  return (
    <div className="flex flex-col gap-4" data-slot="editor-sequencia">
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Variante">
        {Array.from({ length: variantes }, (_, i) => (
          <Button key={i} variant="alternavel" size="chip" aria-pressed={i === v} onClick={() => setAtual(i)}>
            Variante {LETRAS[i]}
          </Button>
        ))}
        {variantes < MAXIMO_DE_VARIANTES && (
          <Button variant="outline" size="chip" onClick={novaVariante} data-slot="editor-nova-variante">
            <Plus aria-hidden />
            Variante
          </Button>
        )}
        {variantes > 1 && (
          <Button variant="danger-ghost" size="chip" onClick={removerVariante}>
            <Trash2 aria-hidden />
            Remover variante {LETRAS[v]}
          </Button>
        )}
      </div>
      <p className="text-legenda text-ink-3">
        Cada lead recebe a sequência inteira de uma variante, na ordem, com alguns segundos de &quot;digitando&quot; entre as partes.
        Use {"{empresa}"}, {"{saudacao}"} e os campos da lista{camposDaLista.length > 0 ? `: ${camposDaLista.map((c) => `{${c}}`).join(", ")}` : ""}.
      </p>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,300px)]">
        <ol className="flex flex-col gap-3" aria-label={`Sequência da variante ${LETRAS[v]}`}>
          {partes.map((p, i) => (
            <li key={i}>
              <Card className="flex flex-col gap-3 p-4" data-slot="editor-parte" data-tipo={p.tipo}>
                <div className="flex items-center gap-2">
                  <span className="text-rotulo uppercase text-ink-3">
                    {i + 1}. {ROTULO[p.tipo]}
                  </span>
                  <div className="ml-auto flex items-center gap-1">
                    <Button variant="ghost" size="icon-chrome" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}>
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button variant="ghost" size="icon-chrome" aria-label="Descer" disabled={i === partes.length - 1} onClick={() => mover(i, 1)}>
                      <ArrowDown aria-hidden />
                    </Button>
                    <Button
                      variant="danger-ghost"
                      size="icon-chrome"
                      aria-label="Remover parte"
                      onClick={() => trocarDaVariante(partes.filter((_, j) => j !== i))}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </div>
                </div>
                {p.tipo === "texto" ? (
                  <>
                    <Textarea
                      ref={(el) => {
                        textos.current[i] = el;
                      }}
                      value={p.texto ?? ""}
                      rows={4}
                      aria-label={`Texto da parte ${i + 1}`}
                      onChange={(e) => mudarParte(i, { texto: e.target.value })}
                      data-slot="editor-texto"
                    />
                    <BotoesDeCampo
                      campos={campos}
                      rotulo={`Inserir campo no texto da parte ${i + 1}`}
                      aoInserir={(c) => inserir(textos.current[i] ?? null, p.texto ?? "", c, (texto) => mudarParte(i, { texto }))}
                    />
                  </>
                ) : (
                  <>
                    <Select
                      value={origemDoArquivo(p)}
                      onValueChange={(o) =>
                        o === "lead"
                          ? mudarParte(i, { origem: "link", link: "", arquivo_path: null })
                          : mudarParte(i, { origem: "arquivo", link: null, arquivo_path: null })
                      }
                    >
                      <SelectTrigger className="w-full sm:max-w-xs" aria-label={`De onde vem o arquivo da parte ${i + 1}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="lead">Um por lead (coluna da lista)</SelectItem>
                        <SelectItem value="todos">O mesmo para todos (enviar arquivo)</SelectItem>
                      </SelectContent>
                    </Select>
                    {origemDoArquivo(p) === "lead" ? (
                      (() => {
                        const coluna = colunaDoLink(p.link);
                        const opcoes = coluna && !camposDaLista.includes(coluna) ? [coluna, ...camposDaLista] : camposDaLista;
                        const cheios = coluna ? preenchidos[coluna] : undefined;
                        return (
                          <div className="flex flex-col gap-1.5">
                            {opcoes.length > 0 ? (
                              <Select value={coluna ?? ""} onValueChange={(c) => mudarParte(i, { origem: "link", link: `{${c}}`, arquivo_path: null })}>
                                <SelectTrigger className="w-full sm:max-w-xs" aria-label={`Coluna com o link da parte ${i + 1}`}>
                                  <SelectValue placeholder="Escolha a coluna com o link" />
                                </SelectTrigger>
                                <SelectContent>
                                  {opcoes.map((c) => (
                                    <SelectItem key={c} value={c}>
                                      {c}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <p className="text-apoio text-ink-2">Escolha no passo Contatos uma lista com uma coluna de links (por exemplo, pdf).</p>
                            )}
                            {coluna && cheios !== undefined && daLista !== undefined && (
                              <p className="text-legenda text-ink-3" data-slot="editor-com-arquivo">
                                {cheios} de {daLista} leads com arquivo
                              </p>
                            )}
                          </div>
                        );
                      })()
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {p.origem !== "arquivo" && p.link ? (
                          <p className="break-all text-apoio text-ink-2" data-slot="editor-link-antigo">
                            Link antigo, o mesmo para todos: {p.link}. Envie um arquivo para trocar.
                          </p>
                        ) : (
                          <p className="text-apoio text-ink-2">
                            {p.arquivo_path ? `Arquivo enviado (${p.mime ?? "tipo desconhecido"}), o mesmo para todos.` : "Nenhum arquivo enviado ainda."}
                          </p>
                        )}
                        <Button
                          variant="outline"
                          size="chip"
                          className="self-start"
                          carregando={enviando === i}
                          onClick={() => {
                            alvo.current = i;
                            escolher.current?.setAttribute("accept", ACEITA[p.tipo as Exclude<TipoDeParte, "texto">]);
                            escolher.current?.click();
                          }}
                        >
                          <Upload aria-hidden />
                          {p.arquivo_path ? "Trocar arquivo" : "Enviar arquivo"}
                        </Button>
                      </div>
                    )}
                    {p.tipo === "documento" && (
                      <>
                        <Input
                          ref={(el) => {
                            nomes.current[i] = el;
                          }}
                          value={p.nome_arquivo ?? ""}
                          placeholder="Nome no WhatsApp: Prévia do site - {empresa}.pdf"
                          aria-label={`Nome no WhatsApp da parte ${i + 1}`}
                          onChange={(e) => mudarParte(i, { nome_arquivo: e.target.value })}
                        />
                        <BotoesDeCampo
                          campos={campos}
                          rotulo={`Inserir campo no nome do arquivo da parte ${i + 1}`}
                          aoInserir={(c) => inserir(nomes.current[i] ?? null, p.nome_arquivo ?? "", c, (nome_arquivo) => mudarParte(i, { nome_arquivo }))}
                        />
                      </>
                    )}
                  </>
                )}
              </Card>
            </li>
          ))}
        </ol>

        <div className="flex flex-col gap-2" data-slot="editor-previa">
          <p className="text-rotulo uppercase text-ink-3">Como chega para {exemplo.empresa}</p>
          {previa.map((p, i) =>
            p.tipo === "texto" ? (
              <p key={i} className="whitespace-pre-wrap rounded-xl rounded-tl-sm bg-bloco px-3.5 py-2.5 text-apoio text-ink">
                {p.texto || "(texto vazio)"}
              </p>
            ) : (
              <p key={i} className="flex items-center gap-2 rounded-xl rounded-tl-sm bg-bloco px-3.5 py-2.5 text-apoio text-ink-2">
                <FileText size={15} aria-hidden />
                {ROTULO[p.tipo]}
                {p.nome ? `: ${p.nome}` : ""}
              </p>
            ),
          )}
        </div>
      </div>

      {partes.length < MAXIMO_DE_PARTES ? (
        // Um botão só depois da última parte (02/12/2026): a fileira de cinco botões lia como
        // "anexar ao texto". O menu cria a parte nova do tipo escolhido.
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="self-start" data-slot="editor-adicionar">
              <Plus aria-hidden />
              Adicionar mensagem
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {TIPOS.map((t) => (
              <DropdownMenuItem key={t.tipo} onSelect={() => trocarDaVariante([...partes, parteNova(t.tipo)])}>
                <t.icone aria-hidden />
                {t.rotulo}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <p className="text-legenda text-ink-3">No máximo {MAXIMO_DE_PARTES} partes por variante (a sequência sai inteira em um envio).</p>
      )}

      {problemas.length > 0 && (
        <p className="text-legenda text-warn-ink" data-slot="editor-problemas">
          {problemas.join(". ")}.
        </p>
      )}
      {erroDoEnvio && <Aviso tom="danger">{erroDoEnvio}</Aviso>}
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
