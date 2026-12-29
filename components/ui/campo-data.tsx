"use client";

import * as React from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";
import { dataLongaDoDia, diaBR, diaIsoSP, mesAnoDoDia, semanasDoMes, somarDias, somarMes } from "@/lib/fuso";
import { Button } from "./button";
import { gatilhoVariants } from "./select";

const INICIAIS = ["S", "T", "Q", "Q", "S", "S", "D"];
const PASSO: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/**
 * Campo de data da casa: o gatilho dos selects e um calendário próprio no lugar do que o
 * navegador desenha (24/12/2026). Datas são dias civis `AAAA-MM-DD`; vazio é `""`. A semana
 * começa na segunda, como na Agenda.
 */
export function CampoData({
  value,
  onValueChange,
  texto,
  min,
  max,
  className,
  ...props
}: Omit<React.ComponentProps<"button">, "value" | "onChange"> & {
  value: string;
  onValueChange: (dia: string) => void;
  /** O que o gatilho escreve no lugar da data (um período inteiro, por exemplo). */
  texto?: string;
  min?: string;
  max?: string;
}) {
  const [aberto, setAberto] = React.useState(false);
  const [hoje, setHoje] = React.useState("");
  const [foco, setFoco] = React.useState("");
  const grade = React.useRef<HTMLDivElement>(null);

  const limitar = (d: string) => (min && d < min ? min : max && d > max ? max : d);
  const fora = (d: string) => (!!min && d < min) || (!!max && d > max);
  const mes = foco.slice(0, 7);

  const mudarAberto = (v: boolean) => {
    if (v) {
      const agora = diaIsoSP(new Date());
      setHoje(agora);
      setFoco(limitar(value || agora));
    }
    setAberto(v);
  };
  const escolher = (d: string) => {
    onValueChange(d);
    setAberto(false);
  };
  // O foco do teclado acompanha o dia: depois de trocar de mês, o botão dele só existe no próximo desenho.
  const focar = (d: string) => {
    setFoco(d);
    requestAnimationFrame(() => grade.current?.querySelector<HTMLElement>(`[data-dia="${d}"]`)?.focus());
  };
  const trocarMes = (n: number) => limitar(`${somarMes(mes, n)}-01`);

  return (
    <PopoverPrimitive.Root open={aberto} onOpenChange={mudarAberto}>
      <PopoverPrimitive.Trigger
        type="button"
        {...props}
        data-slot="campo-data"
        data-valor={value}
        className={cn(gatilhoVariants({ size: "field" }), "w-full max-md:h-11", className)}
      >
        <span className={cn("truncate tabular-nums", !value && "text-ink-3")}>{texto ?? (value ? diaBR(value) : "Escolher dia")}</span>
        <CalendarDays size={15} className="text-ink-3" />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          aria-label="Calendário"
          data-slot="calendario"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            grade.current?.querySelector<HTMLElement>(`[data-dia="${foco}"]`)?.focus();
          }}
          className="anim-flutuante z-50 w-[284px] rounded-xl border border-line bg-raised p-3 shadow-[var(--panel-shadow)]"
        >
          {foco && (
            <>
              <div className="mb-2 flex items-center justify-between pl-1.5">
                <span className="text-apoio font-semibold first-letter:uppercase" aria-live="polite">
                  {mesAnoDoDia(foco)}
                </span>
                <div className="flex gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon-control"
                    aria-label="Mês anterior"
                    disabled={!!min && mes <= min.slice(0, 7)}
                    onClick={() => setFoco(trocarMes(-1))}
                  >
                    <ChevronLeft size={16} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-control"
                    aria-label="Próximo mês"
                    disabled={!!max && mes >= max.slice(0, 7)}
                    onClick={() => setFoco(trocarMes(1))}
                  >
                    <ChevronRight size={16} />
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-7 text-center text-legenda text-ink-3" aria-hidden>
                {INICIAIS.map((c, i) => (
                  <span key={i} className="py-1">{c}</span>
                ))}
              </div>
              <div
                ref={grade}
                className="grid grid-cols-7 gap-y-0.5"
                onKeyDown={(e) => {
                  const alvo =
                    e.key in PASSO ? somarDias(foco, PASSO[e.key])
                    : e.key === "PageUp" ? trocarMes(-1)
                    : e.key === "PageDown" ? trocarMes(1)
                    : null;
                  if (!alvo) return;
                  e.preventDefault();
                  focar(limitar(alvo));
                }}
              >
                {semanasDoMes(mes).flat().map((d) => (
                  <Button
                    key={d}
                    variant="nu"
                    size="none"
                    data-dia={d}
                    disabled={fora(d)}
                    tabIndex={d === foco ? 0 : -1}
                    aria-label={dataLongaDoDia(d)}
                    aria-pressed={d === value}
                    aria-current={d === hoje ? "date" : undefined}
                    onClick={() => escolher(d)}
                    className={cn(
                      "mx-auto flex size-9 items-center justify-center rounded-lg text-apoio tabular-nums hover:bg-[var(--active-bg)] disabled:opacity-35",
                      d.slice(0, 7) !== mes && "text-ink-3",
                      d === hoje && "font-semibold text-brand-ink",
                      d === value && "bg-primary font-semibold text-primary-foreground hover:bg-primary",
                    )}
                  >
                    {Number(d.slice(8))}
                  </Button>
                ))}
              </div>
              {!fora(hoje) && (
                <div className="mt-2 border-t border-line-soft pt-2">
                  <Button variant="ghost" size="control" className="w-full justify-center" onClick={() => escolher(hoje)}>
                    Hoje
                  </Button>
                </div>
              )}
            </>
          )}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
