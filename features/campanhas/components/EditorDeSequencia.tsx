"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, FileText, Image as Imagem, Link2, Mic, Plus, Trash2, Type, Upload, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

/** Uma parte nova do tipo escolhido (texto vazio, ou arquivo por link). */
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
}) {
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
                  <Textarea
                    value={p.texto ?? ""}
                    rows={4}
                    aria-label={`Texto da parte ${i + 1}`}
                    onChange={(e) => mudarParte(i, { texto: e.target.value })}
                    data-slot="editor-texto"
                  />
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="De onde vem o arquivo">
                      <Button
                        variant="alternavel"
                        size="chip"
                        aria-pressed={p.origem !== "arquivo"}
                        onClick={() => mudarParte(i, { origem: "link", link: p.link ?? "", arquivo_path: null })}
                      >
                        <Link2 aria-hidden />
                        Link
                      </Button>
                      <Button
                        variant="alternavel"
                        size="chip"
                        aria-pressed={p.origem === "arquivo"}
                        carregando={enviando === i}
                        onClick={() => {
                          alvo.current = i;
                          escolher.current?.setAttribute("accept", ACEITA[p.tipo as Exclude<TipoDeParte, "texto">]);
                          escolher.current?.click();
                        }}
                      >
                        <Upload aria-hidden />
                        {p.origem === "arquivo" && p.arquivo_path ? "Trocar arquivo" : "Enviar arquivo"}
                      </Button>
                    </div>
                    {p.origem === "arquivo" ? (
                      <p className="text-apoio text-ink-2">{p.arquivo_path ? `Arquivo enviado (${p.mime ?? "tipo desconhecido"}), o mesmo para todos.` : "Nenhum arquivo enviado ainda."}</p>
                    ) : (
                      <Input
                        value={p.link ?? ""}
                        placeholder="https://drive.google.com/file/d/... ou {pdf}"
                        aria-label={`Link do arquivo da parte ${i + 1}`}
                        onChange={(e) => mudarParte(i, { link: e.target.value })}
                      />
                    )}
                    {p.tipo === "documento" && (
                      <Input
                        value={p.nome_arquivo ?? ""}
                        placeholder="Nome no WhatsApp: Prévia do site - {empresa}.pdf"
                        aria-label={`Nome no WhatsApp da parte ${i + 1}`}
                        onChange={(e) => mudarParte(i, { nome_arquivo: e.target.value })}
                      />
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
        <div className="flex flex-wrap gap-2" role="group" aria-label="Adicionar parte" data-slot="editor-adicionar">
          {TIPOS.map((t) => (
            <Button key={t.tipo} variant="outline" size="chip" onClick={() => trocarDaVariante([...partes, parteNova(t.tipo)])}>
              <t.icone aria-hidden />
              {t.rotulo}
            </Button>
          ))}
        </div>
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
