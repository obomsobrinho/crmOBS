"use client";

import { useRef, useState } from "react";
import { FileText, Film, Image as ImageIcon, Paperclip, Plus, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Aviso } from "@/components/ui/aviso";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { Switch, SwitchThumb, SwitchTrack } from "@/components/ui/switch";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { CabecalhoBloco, Field, Hint, MOLDURA_LISTA } from "@/components/agente/ui";
import QuemPodeUsar, { EscolhaDeAgentes, type AgenteParaEscolher } from "@/components/agente/QuemPodeUsar";
import { formatBytes } from "@/lib/crm";
import type { QuemPodeUsar as Acesso } from "@/lib/acesso-do-agente";
import {
  acceptDoTipo,
  chaveSugerida,
  LIMITES_DA_MIDIA,
  MAX_MIDIAS_DA_EMPRESA,
  problemaDaMidia,
  problemaDoArquivo,
  ROTULO_MAX_DA_MIDIA,
  rotuloDoTipo,
  TIPOS_DE_MIDIA,
  type CamposDaMidia,
  type MidiaDaTela,
  type TipoDeMidia,
} from "@/lib/midias";

// MÍDIAS DO AGENTE PELA TELA (01/12/2026). Antes as linhas de `agent_midias` só entravam
// pelo banco. Vídeo, imagem ou documento (PDF) que o agente manda quando a situação de
// "Quando enviar" acontece (lib/midias.ts; o modelo escolhe pela descrição, nunca vê o
// arquivo). O arquivo sobe DIRETO no bucket por URL assinada (`.../midias/upload-url`) e a
// linha é gravada depois (`POST .../midias`). Só nas empresas do dono do produto: a página
// decide no servidor e cada rota confere de novo. Nunca apaga (o histórico das conversas
// aponta para o arquivo); "Ativa" desligada tira a mídia do turno.

const ICONE = { video: Film, image: ImageIcon, document: FileText } as const;

type Formulario = CamposDaMidia & { tipo: TipoDeMidia; ativo: boolean; acesso: Acesso };

const VAZIO: Formulario = {
  tipo: "document",
  chave: "",
  descricao: "",
  quandoEnviar: "",
  legenda: "",
  nomeArquivo: "",
  ativo: true,
  acesso: { todos: true },
};

export default function MidiasDoAgente({
  clientId,
  inicial,
  agentes,
  preview = false,
}: {
  clientId: string;
  inicial: MidiaDaTela[];
  agentes: readonly AgenteParaEscolher[];
  /** /design: valida e não grava. */
  preview?: boolean;
}) {
  const [midias, setMidias] = useState<MidiaDaTela[]>(inicial);
  // null = fechado; "nova" = cadastro; número = edição daquela mídia.
  const [aberta, setAberta] = useState<"nova" | number | null>(null);
  const cheia = midias.length >= MAX_MIDIAS_DA_EMPRESA;

  function trocar(m: MidiaDaTela) {
    setMidias((lista) => (lista.some((x) => x.id === m.id) ? lista.map((x) => (x.id === m.id ? m : x)) : [...lista, m]));
  }

  return (
    <div className="flex flex-col gap-4" data-bloco="midias-do-agente">
      <CabecalhoBloco
        icone={Film}
        titulo="Mídias para enviar"
        descricao={`Vídeo, imagem ou PDF que o agente manda quando a conversa pede. Até ${ROTULO_MAX_DA_MIDIA} por arquivo.`}
      />
      <div data-slot="midias-lista" className={MOLDURA_LISTA}>
        {midias.length === 0 ? (
          <EstadoVazio tamanho="compacto" texto="Nenhuma mídia ainda." className="justify-center py-6" />
        ) : (
          <ul className="divide-y divide-line">
            {midias.map((m) => {
              const Icone = ICONE[m.tipo];
              return (
                <li key={m.id} data-midia={m.chave} className="flex items-start gap-3 px-4 py-3">
                  <Icone size={16} className="mt-0.5 shrink-0 text-ink-3" />
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-apoio font-medium">{m.chave}</span>
                      <span className="text-legenda text-ink-3">{rotuloDoTipo(m.tipo)}</span>
                      {!m.ativo && <Badge variant="estado-neutro">Desligada</Badge>}
                    </div>
                    <p className="line-clamp-2 text-legenda text-ink-2">{m.descricao}</p>
                    <p className="line-clamp-1 text-legenda text-ink-3">Quando enviar: {m.quandoEnviar}</p>
                    <QuemPodeUsar
                      clientId={clientId}
                      tipo="midia"
                      itemId={String(m.id)}
                      itemNome={m.chave}
                      valor={m.acesso}
                      onValor={(acesso) => trocar({ ...m, acesso })}
                      agentes={agentes}
                      preview={preview}
                    />
                  </div>
                  <Button variant="ghost" onClick={() => setAberta(m.id)} aria-label={`Editar ${m.chave}`}>
                    Editar
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2 px-2 py-1.5">
          <Button variant="ghost" onClick={() => setAberta("nova")} disabled={cheia} data-slot="cadastrar-midia">
            <Plus size={14} />
            Cadastrar mídia
          </Button>
          {cheia && (
            <p className="ml-auto px-2 text-legenda text-ink-3">
              Máximo de {MAX_MIDIAS_DA_EMPRESA} mídias. Desligue uma que não usa mais.
            </p>
          )}
        </div>
      </div>
      <FolhaDaMidia
        key={aberta ?? "fechada"}
        clientId={clientId}
        aberta={aberta}
        midia={typeof aberta === "number" ? (midias.find((m) => m.id === aberta) ?? null) : null}
        agentes={agentes}
        preview={preview}
        onFechar={() => setAberta(null)}
        onGravada={(m) => {
          trocar(m);
          setAberta(null);
        }}
      />
    </div>
  );
}

/** O formulário de uma mídia (nova ou em edição), numa folha lateral. */
function FolhaDaMidia({
  clientId,
  aberta,
  midia,
  agentes,
  preview,
  onFechar,
  onGravada,
}: {
  clientId: string;
  aberta: "nova" | number | null;
  midia: MidiaDaTela | null;
  agentes: readonly AgenteParaEscolher[];
  preview: boolean;
  onFechar: () => void;
  onGravada: (m: MidiaDaTela) => void;
}) {
  const nova = aberta === "nova";
  const [f, setF] = useState<Formulario>(midia ? { ...midia } : VAZIO);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [chaveMexida, setChaveMexida] = useState(false);
  const [erro, setErro] = useState<{ campo?: string; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const campoArquivo = useRef<HTMLInputElement>(null);
  const patch = (p: Partial<Formulario>) => setF((x) => ({ ...x, ...p }));

  function escolher(file: File | null) {
    if (!file) return;
    const problema = problemaDoArquivo(f.tipo, file.type, file.size);
    if (problema) {
      setErro({ campo: "arquivo", texto: problema });
      return;
    }
    setErro(null);
    setArquivo(file);
    const p: Partial<Formulario> = {};
    if (!chaveMexida) p.chave = chaveSugerida(file.name);
    if (f.tipo === "document" && !f.nomeArquivo.trim()) p.nomeArquivo = file.name.slice(0, LIMITES_DA_MIDIA.nomeArquivo);
    patch(p);
  }

  async function salvar() {
    setErro(null);
    if (nova && !arquivo) return setErro({ campo: "arquivo", texto: "Escolha o arquivo." });
    const conferido = problemaDaMidia(f);
    if (!conferido.ok) return setErro({ campo: conferido.campo, texto: conferido.erro });
    if (nova && !f.acesso.todos && f.acesso.agentes.length === 0)
      return setErro({ campo: "acesso", texto: "Marque pelo menos um agente, ou Todos os agentes." });
    if (preview) {
      onGravada({ id: midia?.id ?? Date.now(), tipo: f.tipo, ativo: f.ativo, acesso: f.acesso, ...conferido.campos });
      return;
    }
    setSalvando(true);
    try {
      let corpo: Record<string, unknown>;
      if (nova && arquivo) {
        // 1) URL assinada; 2) o arquivo sobe direto no bucket (nunca pelo corpo da rota).
        const r1 = await fetch(`/api/clients/${clientId}/midias/upload-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tipo: f.tipo, mime: arquivo.type, size: arquivo.size }),
        });
        const d1 = (await r1.json().catch(() => ({}))) as { error?: string; bucket?: string; path?: string; token?: string };
        if (!r1.ok || !d1.bucket || !d1.path || !d1.token) return setErro({ campo: "arquivo", texto: d1.error ?? "Não foi possível preparar o envio." });
        const up = await createClient().storage.from(d1.bucket).uploadToSignedUrl(d1.path, d1.token, arquivo, { contentType: arquivo.type });
        if (up.error) return setErro({ campo: "arquivo", texto: "O arquivo não subiu. Tente de novo." });
        corpo = { ...conferido.campos, tipo: f.tipo, path: d1.path, mime: arquivo.type, ativo: f.ativo, acesso: f.acesso };
      } else {
        corpo = { ...conferido.campos, id: midia!.id, ativo: f.ativo };
      }
      // 3) a linha (nova: POST; edição: PATCH, só os textos e o liga/desliga).
      const r2 = await fetch(`/api/clients/${clientId}/midias`, {
        method: nova ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const d2 = (await r2.json().catch(() => ({}))) as { error?: string; codigo?: string; midia?: MidiaDaTela | null };
      // Gravada, mas a escolha de agentes falhou: ela entra na lista restrita a ninguém (a linha
      // mostra "Nenhum agente" e abre a escolha de novo), nunca liberada para todos.
      if (!r2.ok && d2.midia) return onGravada(d2.midia);
      if (!r2.ok || !d2.midia) return setErro({ campo: d2.codigo, texto: d2.error ?? "Não foi possível gravar a mídia." });
      onGravada(d2.midia);
    } catch {
      setErro({ texto: "Não foi possível contatar o servidor." });
    } finally {
      setSalvando(false);
    }
  }

  const erroDe = (campo: string) => (erro?.campo === campo ? erro.texto : undefined);

  return (
    <Sheet open={aberta !== null} onOpenChange={(v) => !v && onFechar()}>
      <SheetContent data-folha="midia">
        <div className="flex items-start justify-between gap-2 border-b border-line px-5 py-3">
          <div>
            <SheetTitle>{nova ? "Cadastrar mídia" : `Editar ${midia?.chave ?? "mídia"}`}</SheetTitle>
            <SheetDescription>O agente escolhe pela descrição e por quando enviar: ele nunca vê o arquivo.</SheetDescription>
          </div>
          <SheetClose asChild>
            <Button variant="ghost" size="icon-control" aria-label="Fechar">
              <X size={16} />
            </Button>
          </SheetClose>
        </div>
        <AreaRolavel className="flex min-h-0 flex-1 flex-col gap-5 p-5">
          {nova ? (
            <>
              <Field label="Tipo">
                <div className="flex flex-wrap gap-2" data-slot="tipo-da-midia">
                  {TIPOS_DE_MIDIA.map((t) => (
                    <Button
                      key={t}
                      variant="alternavel"
                      className="rounded-full"
                      aria-pressed={f.tipo === t}
                      onClick={() => {
                        patch({ tipo: t });
                        setArquivo(null);
                      }}
                    >
                      {rotuloDoTipo(t)}
                    </Button>
                  ))}
                </div>
              </Field>
              <Field label="Arquivo" required error={erroDe("arquivo")}>
                <input
                  ref={campoArquivo}
                  type="file"
                  accept={acceptDoTipo(f.tipo)}
                  className="hidden"
                  data-slot="arquivo-da-midia"
                  onChange={(e) => {
                    escolher(e.target.files?.[0] ?? null);
                    e.target.value = "";
                  }}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" onClick={() => campoArquivo.current?.click()}>
                    <Paperclip size={14} />
                    {arquivo ? "Trocar arquivo" : "Escolher arquivo"}
                  </Button>
                  {arquivo && (
                    <span className="min-w-0 truncate text-apoio text-ink-2" data-slot="arquivo-escolhido">
                      {arquivo.name} ({formatBytes(arquivo.size)})
                    </span>
                  )}
                </div>
                <Hint>
                  {f.tipo === "video" ? "MP4" : f.tipo === "image" ? "JPG ou PNG" : "PDF"}, até {ROTULO_MAX_DA_MIDIA}.
                </Hint>
              </Field>
              <Field label="Chave" required error={erroDe("chave")}>
                <Input
                  value={f.chave}
                  maxLength={40}
                  onChange={(e) => {
                    setChaveMexida(true);
                    patch({ chave: e.target.value });
                  }}
                  placeholder="planos_e_valores"
                />
                <Hint>Letras minúsculas, números e _. É o nome que o agente usa para pedir a mídia; não muda depois.</Hint>
              </Field>
            </>
          ) : (
            <p className="text-apoio text-ink-2">
              {rotuloDoTipo(f.tipo)}, chave <span className="font-medium text-ink">{f.chave}</span>. O arquivo e a chave não mudam: para outro arquivo, cadastre uma mídia nova e desligue esta.
            </p>
          )}
          <Field label="O que ela mostra" required error={erroDe("descricao")}>
            <Textarea
              value={f.descricao}
              maxLength={LIMITES_DA_MIDIA.descricao}
              onChange={(e) => patch({ descricao: e.target.value })}
              placeholder="PDF com os planos e o valor de cada um."
              rows={3}
            />
          </Field>
          <Field label="Quando enviar" required error={erroDe("quandoEnviar")}>
            <Textarea
              value={f.quandoEnviar}
              maxLength={LIMITES_DA_MIDIA.quandoEnviar}
              onChange={(e) => patch({ quandoEnviar: e.target.value })}
              placeholder="Quando a pessoa perguntar os planos ou quanto custa."
              rows={2}
            />
          </Field>
          <Field label="Legenda (opcional)" error={erroDe("legenda")}>
            <Input value={f.legenda} maxLength={LIMITES_DA_MIDIA.legenda} onChange={(e) => patch({ legenda: e.target.value })} />
            <Hint>Vai junto com o arquivo no WhatsApp.</Hint>
          </Field>
          {f.tipo === "document" && (
            <Field label="Nome no WhatsApp" error={erroDe("nomeArquivo")}>
              <Input value={f.nomeArquivo} maxLength={LIMITES_DA_MIDIA.nomeArquivo} onChange={(e) => patch({ nomeArquivo: e.target.value })} placeholder="Planos e valores.pdf" />
              <Hint>O nome do arquivo que a pessoa vê.</Hint>
            </Field>
          )}
          <Switch
            checked={f.ativo}
            onCheckedChange={(v) => patch({ ativo: v })}
            aria-label={f.ativo ? "Desligar a mídia" : "Ligar a mídia"}
            className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2"
          >
            <span className="text-apoio font-medium">{f.ativo ? "Ligada: o agente pode enviar" : "Desligada: o agente não envia"}</span>
            <SwitchTrack checked={f.ativo} tom="ativo">
              <SwitchThumb checked={f.ativo} />
            </SwitchTrack>
          </Switch>
          {nova && (
            <Field label="Quem pode usar" error={erroDe("acesso")}>
              <EscolhaDeAgentes valor={f.acesso} onValor={(acesso) => patch({ acesso })} agentes={agentes} nomeDoCampo="acesso-midia-nova" />
            </Field>
          )}
          {erro && !["arquivo", "chave", "descricao", "quandoEnviar", "legenda", "nomeArquivo", "acesso"].includes(erro.campo ?? "") && (
            <Aviso tom="danger">{erro.texto}</Aviso>
          )}
        </AreaRolavel>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <SheetClose asChild>
            <Button variant="outline" size="field" className="px-4">
              Cancelar
            </Button>
          </SheetClose>
          <Button size="field" className="px-4" onClick={salvar} carregando={salvando} data-slot="salvar-midia">
            {nova ? "Cadastrar" : "Salvar"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
