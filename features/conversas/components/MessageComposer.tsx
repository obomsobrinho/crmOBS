"use client";

import { useRef, useState } from "react";
import { ArrowUp, Check, LifeBuoy, Loader2, Lock, Plus, Sparkles, X } from "lucide-react";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { clienteDoNavegador as createClient } from "@/features/conversas/api/navegador";
import { haQuantoTempo } from "@/lib/format";
import { ACCEPT_DA_MIDIA_ENVIADA } from "@/lib/midia-enviada";
import { rotuloDoMotivo } from "@/lib/motivos";
import type { Handoff } from "@/components/HandoffCard";

export type OutgoingMedia = {
  bucket: string;
  path: string;
  type: "image" | "audio" | "video" | "document";
  mime: string;
  filename: string;
};

/** Os três modos da caixa. Um está SEMPRE selecionado: não existe estado
 *  neutro em que a pessoa digita sem saber para onde o texto vai. */
type Mode = "responder" | "nota" | "orientar";

function mediaTypeFromMime(mime: string): OutgoingMedia["type"] {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  return "document";
}

const chaveDoRascunho = (conversa: string) => `rascunho:${conversa}`;

function lerRascunho(conversa: string | undefined): string {
  if (!conversa || typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(chaveDoRascunho(conversa)) ?? "";
  } catch {
    return "";
  }
}

function guardarRascunho(conversa: string | undefined, texto: string): void {
  if (!conversa || typeof window === "undefined") return;
  try {
    if (texto) window.sessionStorage.setItem(chaveDoRascunho(conversa), texto);
    else window.sessionStorage.removeItem(chaveDoRascunho(conversa));
  } catch {
    // Armazenamento cheio ou bloqueado: o rascunho só não sobrevive ao recarregar.
  }
}

export default function MessageComposer({
  onSend,
  onSendMedia,
  onAddNote,
  onInstruct,
  pendingInstruction,
  pedido,
  onCancelInstruction,
  iaAtiva,
  clientId,
  readOnly,
  atende,
  rascunhoDe,
}: {
  onSend: (text: string) => void | Promise<void>;
  onSendMedia?: (media: OutgoingMedia) => void | Promise<void>;
  /** Grava a nota interna. Ausente = a aba não aparece. */
  onAddNote?: (body: string) => void | Promise<void>;
  /** Grava a orientação e reativa a IA. Ausente = a aba não aparece. */
  onInstruct?: (text: string) => void | Promise<void>;
  /** Orientação já dada e ainda não consumida pela IA. */
  pendingInstruction?: string | null;
  /**
   * PEDIDO DE AJUDA ABERTO (27/09/2026, desenho do dono): a caixa mostra o
   * pedido em cima e abre em "Orientar a IA". As abas são só orientar e responder
   * (nota interna some), e "Marcar resolvido" fica à direita. Orientar ou
   * responder daqui resolve o pedido; a próxima da fila entra em seguida.
   */
  pedido?: {
    handoff: Handoff;
    /** 1 = o mais antigo. */
    posicao: number;
    total: number;
    /** O resumo do próximo da fila, mostrado embaixo deste. */
    proximo?: string | null;
    /** Uma frase devolvida é mostrada acima da caixa (ex.: a orientação entrou na fila). */
    onOrientar: (texto: string) => void | string | Promise<void | string>;
    onResolvido: () => void | Promise<void>;
  };
  onCancelInstruction?: () => void | Promise<void>;
  iaAtiva?: boolean;
  clientId: string;
  /** Conta bloqueada por assinatura: some com a caixa de texto. */
  readOnly?: boolean;
  /**
   * Quem atende agora, só para a frase de contexto do CELULAR ("Você assume no
   * lugar de Ana"). O desktop segue com o aviso de sempre.
   */
  atende?: { quem: "ia" | "ninguem" | "voce" | "outro"; nome?: string };
  /**
   * A conversa dona do RASCUNHO (passo 4 de docs/plano-dados-e-estado.md, 2.9): o que a
   * pessoa está digitando fica guardado nesta aba, por conversa, e volta ao campo se a
   * tela recarregar ou a sessão vencer e ela entrar de novo. Ausente = sem rascunho.
   */
  rascunhoDe?: string;
}) {
  const supabase = createClient();
  // Com pedido aberto a caixa ABRE em orientar: é a resposta que o pedido espera.
  // Quem troca de pedido remonta a caixa (`key` no Thread), e o modo volta a ele.
  const [mode, setMode] = useState<Mode>(pedido ? "orientar" : "responder");
  const [resolvendo, setResolvendo] = useState(false);
  const [text, setTextCru] = useState(() => lerRascunho(rascunhoDe));
  const setText = (v: string) => {
    setTextCru(v);
    guardarRascunho(rascunhoDe, v);
  };
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  // Recusa de uma nota ou orientação (ex.: a IA parada no limite de uso do
  // mês, P1 item 6): o texto fica no campo e a frase diz o que fazer.
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [avisoAcao, setAvisoAcao] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canSend = !!text.trim() && !saving;

  const submit = () => {
    const t = text.trim();
    if (!t || saving) return;
    if (mode === "responder") {
      void onSend(t);
      setText("");
      return;
    }
    const action =
      mode === "nota" ? onAddNote : pedido ? pedido.onOrientar : onInstruct;
    if (!action) return;
    // Nota e orientação gravam no banco antes de limpar: se falhar, o que a
    // pessoa escreveu continua no campo em vez de sumir sem aviso.
    setSaving(true);
    setErroAcao(null);
    setAvisoAcao(null);
    void Promise.resolve<void | string>(action(t))
      .then((aviso) => {
        setAvisoAcao(typeof aviso === "string" ? aviso : null);
        setText("");
        // Depois de uma nota ou orientação o modo VOLTA para Responder (desenho
        // do mobile, e desde 23/09/2026 também no desktop): a próxima coisa escrita
        // quase sempre é para o cliente.
        setMode("responder");
      })
      .catch((e: unknown) =>
        setErroAcao(e instanceof Error && e.message ? e.message : "Não foi possível agora. Tente de novo.")
      )
      .finally(() => setSaving(false));
  };

  // Anexo: sobe o arquivo direto pro Storage (URL assinada) e dispara o envio.
  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!file || !onSendMedia) return;

    setUploading(true);
    setAttachError(null);
    try {
      const r = await fetch(`/api/clients/${clientId}/whatsapp-media/upload-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          mime: file.type,
          size: file.size,
        }),
      });
      const d = (await r.json()) as {
        error?: string;
        bucket?: string;
        path?: string;
        token?: string;
      };
      if (!r.ok || !d.bucket || !d.path || !d.token) {
        setAttachError(d.error ?? "Falha ao preparar o envio do arquivo.");
        setUploading(false);
        return;
      }
      const up = await supabase.storage
        .from(d.bucket)
        .uploadToSignedUrl(d.path, d.token, file);
      if (up.error) {
        setAttachError("Falha ao enviar o arquivo.");
        setUploading(false);
        return;
      }
      await onSendMedia({
        bucket: d.bucket,
        path: d.path,
        type: mediaTypeFromMime(file.type),
        mime: file.type || "application/octet-stream",
        filename: file.name,
      });
      setUploading(false);
    } catch {
      setAttachError("Não foi possível enviar o arquivo.");
      setUploading(false);
    }
  }

  // Conta bloqueada: a conversa continua visível (as mensagens seguem chegando),
  // mas não existe caixa de texto. Melhor tirar o campo do que deixar a pessoa
  // escrever e levar erro do servidor depois de ter escrito.
  if (readOnly) {
    return (
      <div className="shrink-0 px-5 pb-4 pt-2">
        <div className="mx-auto flex w-full max-w-[834px] items-center gap-2 rounded-lg border-l-[3px] border-l-danger bg-danger-surface px-3 py-2.5 text-apoio text-ink">
          <Lock size={14} className="shrink-0 text-danger-ink" />
          <span>
            Envio pausado enquanto a conta não está em dia. Você continua vendo
            as mensagens que chegam.
          </span>
        </div>
      </div>
    );
  }

  const placeholder = pedido && mode === "orientar" ? "Diga à IA o que responder ao cliente" : MODOS[mode].placeholder;
  // A FRASE DE CONTEXTO (AJUSTES-2 do desenho do mobile, e desde 23/09/2026
  // também no desktop, a pedido do dono): UMA frase dizendo a consequência de
  // enviar, que muda com o modo e com quem atende. Substituiu duas coisas que
  // diziam quase o mesmo em dois lugares: a faixa tingida de aviso ("A IA
  // reativa e usa sua orientação...") e o destino escrito ao lado dos modos
  // ("vai para a IA, não para o cliente"). O dono leu as duas como excesso.
  const contexto =
    mode === "nota"
      ? "Só o time vê. O cliente não recebe."
      : mode === "orientar"
        ? pedido
          ? "A IA responde ao cliente na hora."
          : "Instrução para a IA. O cliente não vê."
        : atende?.quem === "voce"
          ? "Vai para o WhatsApp do cliente."
          : atende?.quem === "outro" && atende.nome
            ? `Vai para o WhatsApp do cliente. Você assume no lugar de ${atende.nome}.`
            : atende?.quem === "ia" || (!atende && iaAtiva)
              ? "Vai para o WhatsApp do cliente. A IA pausa e você assume."
              : "Vai para o WhatsApp do cliente. Ao responder, você assume a conversa.";
  const modosDisponiveis = pedido
    ? (["orientar", "responder"] as Mode[])
    : (["responder", "nota", "orientar"] as Mode[]).filter(
        (m) =>
          m === "responder" ||
          (m === "nota" && !!onAddNote) ||
          (m === "orientar" && !!onInstruct),
      );

  return (
    <div className="shrink-0 px-3 pb-3 pl-4 pt-2 min-[1381px]:px-4 min-[1381px]:pb-4 min-[1381px]:pl-5 max-md:px-2 max-md:pb-[max(8px,env(safe-area-inset-bottom))]">
      {attachError && (
        <Aviso tom="danger" className="mx-auto mb-2 w-full max-w-[834px]">
          {attachError}
        </Aviso>
      )}
      {avisoAcao && pedido && (
        <p role="status" data-aviso-acao="" className="mx-auto mb-2 w-full max-w-[834px] text-apoio text-ink-2">
          {avisoAcao}
        </p>
      )}
      {erroAcao && (
        <Aviso tom="danger" data-erro-acao="" role="alert" className="mx-auto mb-2 w-full max-w-[834px]">
          {erroAcao}
        </Aviso>
      )}

      {/* UM BLOCO SÓ (23/12/2026): as abas em cima dizem para quem é o texto, o campo no
          meio e, embaixo, a frase que diz a consequência de enviar. A cor do modo mora em
          `.caixa-escrita` (app/globals.css): nota amarela, orientar lilás, resposta neutra. */}
      <form
        data-slot={pedido ? "pedido-caixa" : undefined}
        data-modo={mode}
        data-pedido={pedido ? "" : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="caixa-escrita mx-auto w-full max-w-[834px]"
      >
        {/* Orientação pendente colada no topo da casa. Ela vivia como cartão na
            coluna da direita, a duas colunas de distância do lugar onde a
            pessoa decide o que fazer com ela. */}
        {pendingInstruction && (
          <div className="flex items-start gap-2.5 bg-brand-surface px-4 py-2.5">
            <Sparkles size={15} className="mt-0.5 shrink-0 text-brand-ink" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-legenda font-semibold text-brand-ink">
                Orientação pendente
              </span>
              <span
                className="text-apoio text-ink-2"
                style={{ textWrap: "pretty" }}
              >
                {pendingInstruction}
              </span>
              <span className="text-legenda text-ink-3">
                A IA vai usar isto na próxima mensagem do cliente.
              </span>
            </span>
            {onCancelInstruction && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-chrome"
                    onClick={() => void onCancelInstruction()}
                    aria-label="Cancelar orientação"
                    className="text-ink-3"
                  >
                    <X size={15} />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top">Cancelar orientação</TooltipContent>
              </Tooltip>
            )}
          </div>
        )}

        {/* O PEDIDO, em cima, igual nas duas abas. */}
        {pedido && (
          <div className="flex items-start gap-2.5 border-b border-warn-line bg-warn-surface px-3.5 py-2.5 text-legenda text-warn-ink">
            <LifeBuoy size={16} className="mt-px shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-bold">
                  A IA pediu sua ajuda
                  {pedido.handoff.motivo && (
                    <span data-slot="pedido-motivo" className="font-medium">
                      {" "}
                      · {rotuloDoMotivo(pedido.handoff.motivo)}
                    </span>
                  )}
                </span>
                <span data-slot="pedido-posicao" suppressHydrationWarning>
                  {pedido.total > 1 ? `${pedido.posicao} de ${pedido.total} · ` : ""}
                  {haQuantoTempo(pedido.handoff.openedAt)}
                </span>
              </p>
              <h3 className="mt-0.5 text-corpo font-bold text-ink" style={{ textWrap: "balance" }}>
                {pedido.handoff.summary || "Ela não soube responder e passou para o time."}
              </h3>
              {pedido.proximo && (
                <p data-slot="pedido-proximo" className="mt-0.5 text-ink-2">
                  Depois deste: {pedido.proximo}
                </p>
              )}
            </div>
          </div>
        )}

        {(modosDisponiveis.length > 1 || pedido) && (
          <div className="flex items-center gap-2 px-2 pt-2 max-md:flex-wrap">
            <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)} className="max-md:flex-1">
              <TabsList variant="painel" data-slot="composer-modos" aria-label="Para quem você está escrevendo" className="max-md:w-full">
                {modosDisponiveis.map((m) => (
                  <TabsTrigger key={m} value={m} variant="painel">
                    {MODOS[m].rotulo}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
            {/* Fecha o pedido sem enviar nada. */}
            {pedido && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="chrome"
                    carregando={resolvendo}
                    onClick={async () => {
                      setResolvendo(true);
                      try {
                        await pedido.onResolvido();
                      } finally {
                        setResolvendo(false);
                      }
                    }}
                    className="ml-auto max-md:ml-0 max-md:h-10 max-md:w-full max-md:justify-center"
                  >
                    <Check size={14} />
                    Marcar resolvido
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="top">Fecha o pedido sem enviar nada ao cliente</TooltipContent>
              </Tooltip>
            )}
          </div>
        )}

        {/* O campo cresce com o texto (`field-sizing: content`) até o teto, e rola a partir
            dali; onde a propriedade não existe (Firefox hoje) o `rows` manda. */}
        <div>
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT_DA_MIDIA_ENVIADA}
            onChange={onPickFile}
            className="hidden"
            aria-hidden
          />
          <Textarea
            variant="limpo"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
            rows={1}
            aria-label={pedido && mode === "orientar" ? "Orientação para a IA" : placeholder}
            placeholder={placeholder}
            aria-describedby="composer-contexto"
            className="block max-h-[150px] min-h-[52px] px-4 pb-1 pt-2.5 text-mensagem [field-sizing:content] max-md:px-3"
          />

          <div className="flex items-center gap-2.5 px-2 pb-2">
          {/* Anexo só existe no modo Responder: nota e orientação não vão ao
              WhatsApp, então não há o que anexar. */}
          {mode === "responder" && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-control"
                  onClick={() => fileRef.current?.click()}
                  carregando={uploading}
                  disabled={!onSendMedia}
                  aria-label="Anexar arquivo"
                  className="max-md:size-11"
                >
                  <Plus size={17} />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top">
                {onSendMedia ? "Anexar arquivo" : "Anexos indisponíveis"}
              </TooltipContent>
            </Tooltip>
          )}

          <span
            id="composer-contexto"
            data-slot="composer-contexto"
            className={cn("min-w-0 flex-1 text-legenda text-ink-3", mode !== "responder" && "pl-2")}
            style={{ textWrap: "pretty" }}
          >
            {contexto}
          </span>

          {/* Roxo nos três modos: é a ação da caixa. O que muda é o rótulo. */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="submit"
                variant="brand"
                disabled={!canSend}
                className={cn(
                  "font-bold max-md:h-11 max-md:px-4 max-md:text-corpo",
                  // `disabled:opacity-100`: este botão desabilitado troca de cor, não desbota.
                  !canSend && "bg-[var(--chip-bg)] text-ink-3 disabled:opacity-100",
                )}
              >
                {MODOS[mode].acao}
                {saving ? <Loader2 size={14} className="animate-spin" /> : mode !== "nota" && <ArrowUp size={14} strokeWidth={2.2} />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">{MODOS[mode].acao} (Enter)</TooltipContent>
          </Tooltip>
          </div>
        </div>
      </form>
    </div>
  );
}

const MODOS: Record<Mode, { rotulo: string; placeholder: string; acao: string }> = {
  responder: { rotulo: "Responder", placeholder: "Escreva uma mensagem", acao: "Enviar" },
  nota: { rotulo: "Nota interna", placeholder: "Anotar algo sobre este contato", acao: "Salvar nota" },
  orientar: { rotulo: "Orientar a IA", placeholder: "Diga o que a IA deve responder", acao: "Orientar" },
};
