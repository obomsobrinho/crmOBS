"use client";

import { useState } from "react";
import { Bot, Check, ChevronDown, ChevronLeft, EllipsisVertical, LogOut, PanelRight, User } from "lucide-react";
import Link from "next/link";
import { useComRecorte } from "../na-url";
import AvatarContato from "@/components/AvatarContato";
import AvatarMembro from "@/components/AvatarMembro";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch, SwitchThumb, SwitchTrack } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { prettyPhone } from "@/lib/format";
import { memberName, type Member } from "@/lib/team";
import type { QuemAtende } from "@/lib/crm";

/**
 * O cabeçalho da conversa (23/12/2026): quem é a pessoa, quem atende, a chave da IA e a
 * ficha. No celular os controles viram uma folha, com os MESMOS handlers do
 * `ConversationView`: assumir continua pausando a IA e ligar a IA larga o responsável.
 */
export function ThreadHeader({
  phone,
  name,
  fotoPath,
  displayName,
  quem,
  estadoLinha,
  iaState,
  iaPausada,
  onToggleIa,
  readOnly,
  attendant,
  assignedUserId,
  members,
  myUserId,
  onAssign,
  onOpenContato,
  onToggleContext,
  contextOpen,
}: {
  phone: string;
  name: string | null;
  fotoPath: string | null;
  displayName: string;
  quem: QuemAtende;
  estadoLinha: string;
  iaState: string | null;
  iaPausada: boolean;
  onToggleIa: () => void;
  readOnly?: boolean;
  attendant: Member | null;
  assignedUserId?: string | null;
  members?: Member[];
  myUserId?: string;
  onAssign?: (userId: string | null) => void;
  onOpenContato?: () => void;
  onToggleContext?: () => void;
  contextOpen?: boolean;
}) {
  const [folha, setFolha] = useState(false);
  // A seta de voltar (celular) leva o recorte da lista junto: período, filtro e busca.
  const comRecorte = useComRecorte();
  const nomeDe = (m: Member) => (m.userId === myUserId ? "Você" : memberName(m.email));
  const passar = (acao: () => void) => () => {
    setFolha(false);
    acao();
  };
  const podeAssumir = !!onAssign && !!myUserId;

  return (
    <header className="relative z-10 flex h-[60px] shrink-0 items-center gap-2 border-b border-line-soft pl-4 pr-3 min-[1381px]:gap-2.5 min-[1381px]:pl-5 min-[1381px]:pr-4 max-md:h-[58px] max-md:pl-1 max-md:pr-1.5">
      <Link
        href={comRecorte("/inbox")}
        aria-label="Voltar para as conversas"
        data-slot="conversa-voltar"
        className="flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-2 md:hidden"
      >
        <ChevronLeft size={20} />
      </Link>
      <AvatarContato size="md" name={name} fotoPath={fotoPath} />
      <span className="flex min-w-0 flex-1 flex-col">
        {/* eslint-disable-next-line atenda/aparencia -- no celular o nome divide a linha com cinco botões */}
        <h2 data-slot="conversa-nome" className="truncate text-cartao text-ink max-md:text-[15px]">
          {displayName}
        </h2>
        <span
          data-slot="conversa-estado"
          className={cn("truncate text-legenda md:hidden", quem === "ninguem" ? "font-bold text-warn-ink" : "font-semibold text-ink-2")}
        >
          {estadoLinha}
        </span>
        <span
          data-slot="conversa-telefone"
          className={cn("truncate text-legenda max-md:hidden", quem === "ninguem" ? "font-bold text-warn-ink" : "text-ink-3")}
        >
          {quem === "ninguem" ? "Ninguém atendendo" : name ? prettyPhone(phone) : "Contato sem nome"}
        </span>
      </span>

      {/* CELULAR: uma folha com as ações da conversa. */}
      <Sheet open={folha} onOpenChange={setFolha}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="none"
            aria-label="Mais ações da conversa"
            data-slot="conversa-mais"
            className="size-11 justify-center rounded-lg md:hidden"
          >
            <EllipsisVertical size={20} />
          </Button>
        </SheetTrigger>
        <SheetContent lado="baixo" aria-describedby={undefined}>
          <SheetTitle className="sr-only">Ações da conversa</SheetTitle>
          <div className="flex flex-col p-2.5" data-slot="conversa-acoes">
            {iaState !== null && (
              <Button variant="linha" size="linha" disabled={readOnly} onClick={passar(onToggleIa)}>
                <Bot size={19} className="text-ink-2" />
                {iaPausada ? "Ligar a IA" : "Pausar a IA"}
              </Button>
            )}
            {podeAssumir && (
              <>
                {assignedUserId !== myUserId && (
                  <Button variant="linha" size="linha" disabled={readOnly} onClick={passar(() => onAssign(myUserId))}>
                    <User size={19} className="text-ink-2" />
                    Assumir
                  </Button>
                )}
                {(members ?? [])
                  .filter((m) => m.userId !== myUserId && m.userId !== assignedUserId)
                  .map((m) => (
                    <Button key={m.userId} variant="linha" size="linha" disabled={readOnly} onClick={passar(() => onAssign(m.userId))}>
                      <AvatarMembro size="2xs" email={m.email} />
                      <span className="truncate">Passar para {memberName(m.email)}</span>
                    </Button>
                  ))}
                {assignedUserId && (
                  <Button variant="linha" size="linha" disabled={readOnly} onClick={passar(() => onAssign(null))}>
                    <LogOut size={19} className="text-ink-2" />
                    Soltar a conversa
                  </Button>
                )}
              </>
            )}
            {onOpenContato && (
              <Button variant="linha" size="linha" onClick={passar(onOpenContato)}>
                <PanelRight size={19} className="text-ink-2" />
                Dados do contato
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <span className="flex shrink-0 items-center gap-2 max-md:hidden">
        {/* Menu, e não interruptor: assumir, soltar e passar são a mesma decisão. Os dois
            Roots não renderizam elemento, por isso os gatilhos se encadeiam por asChild
            até o mesmo botão. */}
        {podeAssumir && (
          <DropdownMenu>
            <Tooltip>
              <DropdownMenuTrigger asChild>
                <TooltipTrigger asChild>
                  <Button variant="outline" data-quem-atende="" aria-label={attendant ? nomeDe(attendant) : "Assumir"}>
                    {attendant ? <AvatarMembro size="2xs" email={attendant.email} /> : <User size={16} className="text-ink-2" />}
                    {/* Com a ficha aberta em tela estreita o rótulo cede lugar ao nome do contato. */}
                    <span className={cn("max-w-[120px] truncate", contextOpen && "max-[1380px]:hidden")}>
                      {attendant ? nomeDe(attendant) : "Assumir"}
                    </span>
                    <ChevronDown size={14} className="text-ink-2" />
                  </Button>
                </TooltipTrigger>
              </DropdownMenuTrigger>
              <TooltipContent side="bottom">Quem atende esta conversa</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" sideOffset={4} className="w-56">
              <DropdownMenuLabel>{attendant ? "Passar para" : "Quem assume"}</DropdownMenuLabel>
              {(members ?? []).map((m) => (
                <DropdownMenuItem key={m.userId} disabled={readOnly} onSelect={() => onAssign(m.userId)}>
                  <AvatarMembro size="2xs" email={m.email} />
                  <span className="min-w-0 flex-1 truncate">{nomeDe(m)}</span>
                  {m.userId === assignedUserId && <Check size={14} className="shrink-0 text-brand-ink" />}
                </DropdownMenuItem>
              ))}
              {attendant && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={readOnly} onSelect={() => onAssign(null)}>
                    Soltar a conversa
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {/* O botão inteiro é a chave: o Root do Radix é ele, não o trilho. */}
        {iaState !== null && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Switch
                checked={!iaPausada}
                onCheckedChange={onToggleIa}
                disabled={readOnly}
                className="flex h-8 shrink-0 items-center gap-2 rounded-md border border-line-strong px-2.5 text-apoio font-semibold text-ink transition-colors hover:bg-[var(--active-bg)]"
              >
                {iaPausada ? "IA pausada" : "IA ligada"}
                <SwitchTrack checked={!iaPausada}>
                  <SwitchThumb checked={!iaPausada} />
                </SwitchTrack>
              </Switch>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              {readOnly
                ? "Conta bloqueada: a IA não atende enquanto a assinatura não estiver em dia"
                : iaPausada
                  ? "IA pausada, clique para ligar (a IA volta a responder)"
                  : "IA ligada, clique para pausar (a IA para de responder)"}
            </TooltipContent>
          </Tooltip>
        )}

        {/* Só com a ficha fechada: aberta, quem fecha é o X do topo dela. */}
        {onToggleContext && !contextOpen && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="icon-control"
                onClick={onToggleContext}
                aria-label="Abrir os dados do contato"
                className="hidden text-ink-2 lg:flex"
              >
                <PanelRight size={16} />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Abrir os dados do contato</TooltipContent>
          </Tooltip>
        )}
      </span>
    </header>
  );
}
