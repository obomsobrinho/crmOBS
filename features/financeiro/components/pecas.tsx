"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { Input } from "@/components/ui/input";
import { digitarValor, lerCentavos, valorNoCampo } from "@/lib/financeiro";
import { prettyPhone } from "@/lib/format";
import { diaBR, diaMes } from "@/lib/fuso";

// Small pieces shared by the Financeiro screens.

/** The key of one dialog: made when it opens, kept for its retries. */
export function useChave(): string {
  const [chave] = useState(() => crypto.randomUUID());
  return chave;
}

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
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  valor: number | null;
  aoMudar: (centavos: number | null) => void;
}) {
  const campo = useRef<HTMLInputElement>(null);
  const texto = valor ? valorNoCampo(valor) : "";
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
        const v = digitarValor(e.target.value);
        if (v !== undefined) aoMudar(v);
      }}
      onPaste={(e) => {
        e.preventDefault();
        const v = lerCentavos(e.clipboardData.getData("text"));
        if (v !== null) aoMudar(v || null);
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

/** A form dialog: full screen on the phone, header, scrolling body and fixed footer. */
export function Dialogo({
  titulo,
  descricao,
  onFechar,
  rodape,
  children,
  ...props
}: {
  titulo: string;
  descricao?: string;
  onFechar: () => void;
  rodape: React.ReactNode;
  children: React.ReactNode;
  "data-financeiro": string;
}) {
  return (
    <Dialog open onOpenChange={(v) => !v && onFechar()}>
      <DialogContent tamanho="gestao" aria-describedby={undefined} {...props}>
        <div className="border-b border-line px-5 py-4">
          <DialogTitle>{titulo}</DialogTitle>
          {descricao && <DialogDescription className="mt-1">{descricao}</DialogDescription>}
        </div>
        <AreaRolavel className="min-h-0 flex-1">
          <div className="flex flex-col gap-3 px-5 py-4">{children}</div>
        </AreaRolavel>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">
          <Button variant="outline" size="field" className="mr-auto px-4 max-md:h-11" onClick={onFechar}>
            Voltar
          </Button>
          {rodape}
        </div>
      </DialogContent>
    </Dialog>
  );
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
