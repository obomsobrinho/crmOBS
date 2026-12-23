import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";

import { cn } from "@/lib/utils";

/**
 * Chip.
 *
 * As não lidas eram DUAS pílulas incompatíveis: gradiente da marca na lista de
 * conversas, tinta cheia na coluna de navegação. Agora são uma só, no par
 * fill/on da marca. O gradiente saiu porque o próprio design system fecha o
 * escopo dele em "superfície decorativa a partir de 28px", e esta pílula tem
 * 18px, além de ser ESTADO (quantas conversas esperam), não decoração.
 */
/**
 * O `display` mora na VARIANTE, não na base. Três destes chips são span inline
 * hoje (contador, separador de dia e não lidas do rail) e três são flex: impor
 * `inline-flex` a todos mudaria a caixa de metade deles.
 */
const badgeVariants = cva(
  // `asChild` sobre <button> ou <a>: o chip clicável mostra o cursor de clique.
  "[a&,button&]:cursor-pointer [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** Chip com moldura: atendente e estado da IA no cabeçalho. */
        contorno:
          "flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-line bg-bloco px-2.5 text-legenda text-ink-2",
        /** Convite a preencher: ninguém assumiu a conversa ainda. */
        tracejado:
          "flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-2.5 text-legenda text-ink-3",
        /** Contador discreto ao lado de um rótulo. */
        contagem:
          "rounded-md bg-[var(--chip-bg)] px-1.5 py-0.5 text-legenda tabular-nums text-[var(--chip-fg)]",
        /** Não lidas. Uma só, para a lista de conversas e para o rail. */
        "nao-lidas":
          "flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-legenda font-semibold tabular-nums text-primary-foreground",
        /**
         * Pedidos de ajuda esperando (item "Pedidos" do menu). Âmbar porque é
         * ESTADO de espera, com o par `fill`/`on` (nunca `fill` como texto).
         */
        /** Contador neutro do menu: âmbar é só de quem espera. */
        contador:
          "flex h-[18px] min-w-5 shrink-0 items-center justify-center rounded-full bg-[var(--chip-bg)] px-1.5 text-legenda font-bold tabular-nums text-ink",
        pedidos:
          "flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-[var(--espera-bg)] px-1.5 text-legenda font-bold tabular-nums text-[var(--espera-fg)]",
        /**
         * Motivo do pedido de ajuda (06/10/2026, lib/motivos.ts). Neutro de
         * propósito: motivo não é bom nem ruim, então nada de verde, âmbar ou
         * vermelho (que são estado).
         */
        motivo:
          "inline-flex shrink-0 items-center rounded-full border border-line-soft bg-bloco px-2 py-0.5 text-legenda text-ink-2",
        /**
         * Solução do pedido de ajuda (08/10/2026, lib/solucoes.ts). Tom da MARCA
         * de propósito: dizer o que resolveu não é bom nem ruim, então nada de
         * verde, âmbar ou vermelho (que são estado). O que distingue as três é o
         * ícone e o rótulo.
         */
        solucao:
          "inline-flex shrink-0 items-center gap-1 rounded-full border border-brand-line bg-brand-surface px-2 py-0.5 text-legenda font-semibold text-brand-ink",
        /** Tag do contato. */
        /**
         * Uma sugestão de ação para o dono, como "Pode virar regra" na central (27/10/2026). Tom
         * da MARCA pelo mesmo motivo da `solucao`: não é estado (nem bom, nem ruim), é convite.
         */
        sugestao:
          "inline-flex shrink-0 items-center gap-1 rounded-full border border-brand-line bg-brand-surface px-2 py-0.5 text-legenda font-semibold text-brand-ink",
        tag: "flex items-center gap-1.5 rounded-full border border-line py-0.5 text-legenda",
        /**
         * Variação de um indicador (cartão `Stat`). O TOM vem de `lib/delta.ts`,
         * que sabe a direção certa de cada número: no tempo de resposta menos é
         * melhor, e sem essa regra o selo ficaria verde num atendimento que
         * piorou.
         *
         * Verde e vermelho aqui são ESTADO ("a conta melhorou / piorou"), o que é
         * uso legítimo. Mas cor de estado só significa algo se não estiver em
         * tudo: por isso o padrão é `delta-neutro` e o selo é OPCIONAL no cartão.
         * A referência que inspirou isto tem selo colorido em 100% dos cartões, e
         * é assim que verde deixa de ser estado e vira enfeite.
         *
         * `-ink` sobre `-surface`, nunca `-fill` como tinta.
         */
        "delta-bom":
          "inline-flex shrink-0 items-center gap-1 rounded-full border border-ok-line bg-ok-surface px-2 py-0.5 text-legenda font-semibold tabular-nums text-ok-ink",
        "delta-ruim":
          "inline-flex shrink-0 items-center gap-1 rounded-full border border-danger-line bg-danger-surface px-2 py-0.5 text-legenda font-semibold tabular-nums text-danger-ink",
        "delta-neutro":
          "inline-flex shrink-0 items-center gap-1 rounded-full border border-line-soft bg-bloco px-2 py-0.5 text-legenda font-semibold tabular-nums text-ink-2",
        /** Variação sem moldura, ao lado do número (painel): verde só na notícia boa. */
        solto: "inline-flex items-center gap-1 text-apoio font-semibold tabular-nums text-ink-3",
        "solto-bom": "inline-flex items-center gap-1 text-apoio font-semibold tabular-nums text-ok-ink",
        /**
         * Situação e alerta de um cliente na central do dono (14/10/2026,
         * docs/plano-central-clientes.md). Os quatro tons são ESTADO: `bom` (verde),
         * `aviso` (âmbar), `perigo` (vermelho) e `neutro` (sem cor). O tom vem de
         * `lib/admin-alertas.ts`, que sabe qual situação é qual; o chip não decide.
         * `-ink` sobre `-surface`, nunca `-fill` como tinta.
         */
        "estado-bom":
          "inline-flex min-w-0 shrink-0 items-center gap-1 rounded-full border border-ok-line bg-ok-surface px-2 py-0.5 text-legenda font-semibold text-ok-ink",
        "estado-aviso":
          "inline-flex min-w-0 shrink-0 items-center gap-1 rounded-full border border-warn-line bg-warn-surface px-2 py-0.5 text-legenda font-semibold text-warn-ink",
        "estado-perigo":
          "inline-flex min-w-0 shrink-0 items-center gap-1 rounded-full border border-danger-line bg-danger-surface px-2 py-0.5 text-legenda font-semibold text-danger-ink",
        "estado-neutro":
          "inline-flex min-w-0 shrink-0 items-center gap-1 rounded-full border border-line-soft bg-bloco px-2 py-0.5 text-legenda font-semibold text-ink-2",
      },
    },
    defaultVariants: { variant: "contorno" },
  },
);

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span";

  return (
    <Comp
      data-slot="badge"
      className={cn(badgeVariants({ variant, className }))}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
