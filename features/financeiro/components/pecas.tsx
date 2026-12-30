"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import { digitarValor, lerCentavos, valorNoCampo } from "@/lib/financeiro";
import { prettyPhone } from "@/lib/format";
import { diaBR, diaMes } from "@/lib/fuso";
import { useFimDaLista } from "@/lib/use-fim-da-lista";
import { cn } from "@/lib/utils";
import { envioSemResposta } from "./envio";

// Small pieces shared by the Financeiro screens.

export function Campo({ rotulo, erro, children }: { rotulo: string; erro?: string | null; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-rotulo text-ink-3">{rotulo}</span>
      {children}
      {erro && (
        <span role="alert" className="text-legenda text-danger-ink">
          {erro}
        </span>
      )}
    </label>
  );
}

/**
 * THE money field: it formats while typing, filling from the cents (1,0,0,0,0 shows 100,00), with the
 * caret always at the end. A pasted "1.234,56" or "1234.56" is read as reais. Null = empty.
 */
export function CampoDeValor({
  valor,
  aoMudar,
  zero,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  valor: number | null;
  aoMudar: (centavos: number | null) => void;
  /** A typed 0,00 is a value, different from an empty field. */
  zero?: boolean;
}) {
  const campo = useRef<HTMLInputElement>(null);
  const texto = valor || (zero && valor === 0) ? valorNoCampo(valor) : "";
  const irAoFim = (el: HTMLInputElement) => el.setSelectionRange(el.value.length, el.value.length);
  useLayoutEffect(() => {
    if (campo.current && document.activeElement === campo.current) irAoFim(campo.current);
  }, [texto]);
  return (
    <Input
      placeholder="0,00"
      autoComplete="off"
      {...props}
      ref={campo}
      type="text"
      inputMode="numeric"
      value={texto}
      onChange={(e) => {
        const v = digitarValor(e.target.value, zero ? texto : undefined);
        if (v !== undefined) aoMudar(v);
      }}
      onPaste={(e) => {
        e.preventDefault();
        const v = lerCentavos(e.clipboardData.getData("text"));
        if (v !== null) aoMudar(zero ? v : v || null);
      }}
      // A click in the middle goes back to the end; selecting everything to replace it still works.
      onSelect={(e) => {
        const el = e.currentTarget;
        if (el.selectionStart === el.selectionEnd && el.selectionStart !== el.value.length) irAoFim(el);
      }}
      className="tabular-nums"
    />
  );
}

interface OLugar {
  voltar?: string;
  painel?: boolean;
  /** Told when something is typed and not saved (`useTrocaDeFormulario`). */
  onSujo?: (sujo: boolean) => void;
}
const Lugar = createContext<OLugar | null>(null);

/**
 * The `Dialogo` inside opens in place, in the page (the tabbed contact card), instead of over it. With
 * `voltar` it takes the whole tab, under a way back; with `painel`, a whole side panel, with its own
 * scroll and footer; with neither, it is a box under the row that asked.
 */
export function NoLugar({ voltar, painel, onSujo, children }: OLugar & { children: React.ReactNode }) {
  const lugar = useMemo(() => ({ voltar, painel, onSujo }), [voltar, painel, onSujo]);
  return <Lugar.Provider value={lugar}>{children}</Lugar.Provider>;
}

/**
 * A form in place does not cover the page, so another action can take its place: `seguir` asks first when
 * something was typed. `onSujo` goes to the `NoLugar` around the form; `pergunta` is rendered by the caller.
 */
export function useTrocaDeFormulario(onFicar?: () => void) {
  const sujo = useRef(false);
  const onSujo = useCallback((v: boolean) => void (sujo.current = v), []);
  const [depois, setDepois] = useState<{ ir: () => void } | null>(null);
  const seguir = (ir: () => void) => (sujo.current ? setDepois({ ir }) : ir());
  const pergunta = depois && (
    <PerguntaDeDescarte
      onFicar={() => {
        setDepois(null);
        onFicar?.();
      }}
      onDescartar={() => {
        setDepois(null);
        depois.ir();
      }}
    />
  );
  return { onSujo, seguir, pergunta };
}

/** In place, a link of the page (another contact, the menu) also asks before it throws the form away. */
function useLinkComPergunta(ativo: boolean) {
  const [destino, setDestino] = useState<string | null>(null);
  useEffect(() => {
    if (!ativo) return;
    const aoClicar = (e: MouseEvent) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element).closest?.<HTMLAnchorElement>("a[href]");
      if (!link || link.target === "_blank" || link.origin !== window.location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      setDestino(link.pathname + link.search + link.hash);
    };
    // Capture: before the link's own handler.
    document.addEventListener("click", aoClicar, true);
    return () => document.removeEventListener("click", aoClicar, true);
  }, [ativo]);
  return { destino, setDestino };
}

/**
 * A form dialog: full screen on the phone, header, scrolling body and fixed footer. While `travado`
 * (sending) nothing closes it. With `sujo` (something was filled) a click outside is ignored, and Esc
 * and Voltar ask before discarding.
 */
export function Dialogo({
  titulo,
  descricao,
  onFechar,
  travado = false,
  sujo = false,
  rodape,
  children,
  ...props
}: {
  titulo: string;
  descricao?: string;
  onFechar: () => void;
  travado?: boolean;
  sujo?: boolean;
  rodape: React.ReactNode;
  children: React.ReactNode;
  "data-financeiro": string;
}) {
  const lugar = useContext(Lugar);
  const caixa = useRef<HTMLElement>(null);
  useEffect(() => {
    // A field with `autoFocus` already has it.
    if (!caixa.current || caixa.current.contains(document.activeElement)) return;
    caixa.current.focus({ preventScroll: true });
    caixa.current.scrollIntoView({ block: "nearest" });
  }, []);
  const [perguntando, setPerguntando] = useState(false);
  const router = useRouter();
  const { destino, setDestino } = useLinkComPergunta(!!lugar && sujo);
  const onSujo = lugar?.onSujo;
  useEffect(() => {
    onSujo?.(sujo);
    return () => onSujo?.(false);
  }, [sujo, onSujo]);
  const fechar = () => {
    if (travado) return;
    if (sujo) setPerguntando(true);
    else onFechar();
  };
  const pe = (
    <>
      <Button variant="outline" size="field" className="mr-auto px-4 max-md:h-11" disabled={travado} onClick={fechar}>
        Voltar
      </Button>
      {rodape}
    </>
  );
  const pergunta = (perguntando || destino !== null) && (
    <PerguntaDeDescarte
      onFicar={() => {
        setPerguntando(false);
        setDestino(null);
      }}
      onDescartar={() => {
        onFechar();
        if (destino !== null) router.push(destino);
      }}
    />
  );
  if (lugar?.painel) {
    return (
      <section ref={caixa} tabIndex={-1} aria-label={titulo} className="flex min-h-0 flex-1 flex-col focus-visible:outline-none!" {...props}>
        <header className="flex shrink-0 items-start gap-3 px-4 pb-2 pt-4">
          <h2 className="min-w-0 flex-1 text-saudacao">{titulo}</h2>
          <Button variant="ghost" size="icon-control" className="-mr-1.5 max-md:size-11" disabled={travado} onClick={fechar} aria-label="Fechar edição">
            <X size={18} />
          </Button>
        </header>
        <AreaRolavel className="min-h-0 flex-1">
          <div className="flex flex-col gap-3 px-4 pb-6 pt-2">{children}</div>
        </AreaRolavel>
        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line px-4 py-3">
          {rodape}
          <Button variant="ghost" size="field" className="px-4 max-md:h-11" disabled={travado} onClick={fechar}>
            Voltar sem salvar
          </Button>
        </footer>
        {pergunta}
      </section>
    );
  }
  if (lugar) {
    return (
      <section
        ref={caixa}
        tabIndex={-1}
        aria-label={titulo}
        className={cn("flex flex-col gap-3 focus-visible:outline-none!", !lugar.voltar && "rounded-lg border border-line bg-raised p-4")}
        {...props}
      >
        {lugar.voltar && (
          <Button variant="ghost" size="control" className="-ml-2.5 self-start max-md:h-11" disabled={travado} onClick={fechar}>
            <ArrowLeft size={15} />
            {lugar.voltar}
          </Button>
        )}
        <h3 className={lugar.voltar ? "text-pagina" : "text-cartao"}>{titulo}</h3>
        {lugar.voltar && descricao && <p className="text-apoio text-ink-2">{descricao}</p>}
        {children}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">{pe}</div>
        {pergunta}
      </section>
    );
  }
  return (
    <Dialog open onOpenChange={(v) => !v && fechar()}>
      <DialogContent
        tamanho="gestao"
        aria-describedby={undefined}
        onInteractOutside={(e) => {
          if (travado || sujo) e.preventDefault();
        }}
        // Esc with a suggestion list open closes only the list.
        onEscapeKeyDown={(e) => {
          if ((e.target as HTMLElement).closest?.('input[role="combobox"][aria-expanded="true"]')) e.preventDefault();
        }}
        {...props}
      >
        <div className="border-b border-line px-5 py-4">
          <DialogTitle>{titulo}</DialogTitle>
          {descricao && <DialogDescription className="mt-1 line-clamp-2 break-words">{descricao}</DialogDescription>}
        </div>
        <AreaRolavel className="min-h-0 flex-1">
          <div className="flex flex-col gap-3 px-5 py-4">{children}</div>
        </AreaRolavel>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{pe}</div>
        {pergunta}
      </DialogContent>
    </Dialog>
  );
}

/** Asked before something typed is thrown away. */
export function PerguntaDeDescarte({ onFicar, onDescartar }: { onFicar: () => void; onDescartar: () => void }) {
  return (
    <Dialog open onOpenChange={(v) => !v && onFicar()}>
      <DialogContent aria-describedby={undefined} data-financeiro="descartar">
        <DialogTitle>Descartar o que foi preenchido?</DialogTitle>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="field" className="px-4 max-md:h-11" onClick={onFicar}>
            Continuar editando
          </Button>
          <Button variant="danger" size="field" className="px-4 max-md:h-11" onClick={onDescartar}>
            Descartar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A dialog opened again while the outcome of its last send is still unknown. */
export function AvisoSemResposta({ escopo, confira }: { escopo: string; confira: string }) {
  if (!envioSemResposta(escopo)) return null;
  return (
    <p role="status" className="rounded-lg border border-line bg-bloco px-3 py-2 text-apoio" data-financeiro="sem-resposta">
      O último envio não teve resposta. {confira}
    </p>
  );
}

/** The end of an infinite list: the next page, or a retry when it failed (never a loop). */
export function FimDaLista({
  q,
}: {
  q: { hasNextPage: boolean; isFetchingNextPage: boolean; isFetchNextPageError: boolean; fetchNextPage: () => unknown };
}) {
  const fim = useFimDaLista(q.hasNextPage && !q.isFetchNextPageError, q.isFetchingNextPage, () => void q.fetchNextPage());
  if (q.isFetchNextPageError) {
    return <ErroDoBloco frase="Não deu para carregar o resto da lista." aoTentar={() => void q.fetchNextPage()} tentando={q.isFetchingNextPage} />;
  }
  return q.hasNextPage ? <div ref={fim} className="h-6" aria-hidden /> : null;
}

export function nomeNaTela(nome: string | null, phone: string | null): string {
  if (nome) return nome;
  return phone ? prettyPhone(phone) : "Contato apagado";
}

/** "há 12 dias" when late, "vence hoje" or "vence 20/11" otherwise. */
export function prazo(vencimento: string, hoje: string): { atrasada: boolean; texto: string } {
  const dias = Math.round((Date.parse(hoje) - Date.parse(vencimento)) / 86_400_000);
  if (dias > 0) return { atrasada: true, texto: `Atrasada há ${dias} ${dias === 1 ? "dia" : "dias"}` };
  if (dias === 0) return { atrasada: false, texto: "Vence hoje" };
  const data = vencimento.slice(0, 4) === hoje.slice(0, 4) ? diaMes(vencimento) : diaBR(vencimento);
  return { atrasada: false, texto: `Vence ${data}` };
}
