"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { Input } from "@/components/ui/input";
import { lerCentavos, ROTULO_DO_TIPO, type TipoDeParcela } from "@/lib/financeiro";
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

/** Money typed in reais (numeric keypad on the phone). `lerCentavos` reads it. */
export function CampoDeValor({
  valor,
  aoMudar,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> & { valor: string; aoMudar: (v: string) => void }) {
  return (
    <Input
      inputMode="decimal"
      placeholder="0,00"
      autoComplete="off"
      {...props}
      value={valor}
      onChange={(e) => aoMudar(e.target.value.replace(/[^\d.,]/g, ""))}
      className="tabular-nums"
    />
  );
}

/** Null when empty or not an amount above zero. */
export function centavosDe(texto: string): number | null {
  const v = lerCentavos(texto);
  return v ? v : null;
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

/** "2 de 3", "Entrada", "Mensalidade 03/2027". */
export function rotuloDaParcela(p: { tipo: TipoDeParcela; vencimento: string }, ordem: number, total: number): string {
  if (p.tipo === "parcela") return `${ordem} de ${total}`;
  if (p.tipo === "mensal") return `Mensalidade ${p.vencimento.slice(5, 7)}/${p.vencimento.slice(0, 4)}`;
  return ROTULO_DO_TIPO[p.tipo];
}

/** Position among the installments of the same kind (canceled ones left out). */
export function ordemNaCobranca<P extends { id: number; tipo: TipoDeParcela; canceladaEm: string | null }>(
  todas: P[],
  p: P
): [number, number] {
  const irmas = todas.filter((x) => x.tipo === p.tipo && !x.canceladaEm);
  return [irmas.findIndex((x) => x.id === p.id) + 1, irmas.length];
}

/** "há 12 dias" when late, "vence hoje" or "vence 20/11" otherwise. */
export function prazo(vencimento: string, hoje: string): { atrasada: boolean; texto: string } {
  const dias = Math.round((Date.parse(hoje) - Date.parse(vencimento)) / 86_400_000);
  if (dias > 0) return { atrasada: true, texto: `Atrasada há ${dias} ${dias === 1 ? "dia" : "dias"}` };
  if (dias === 0) return { atrasada: false, texto: "Vence hoje" };
  const data = vencimento.slice(0, 4) === hoje.slice(0, 4) ? diaMes(vencimento) : diaBR(vencimento);
  return { atrasada: false, texto: `Vence ${data}` };
}
