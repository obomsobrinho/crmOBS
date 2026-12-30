"use client";

import * as React from "react";
import { Tabs as TabsPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * Abas, em duas formas.
 *
 * `sublinhado` (padrão) é a do composer, descrita abaixo. `painel` é a bandeja
 * segmentada dos seletores de período.
 *
 * ⚠️ Existiu uma terceira, `segmentado`, com a aba ativa em roxo cheio. Ela foi
 * REMOVIDA em 30/08/2026 por não ter nenhum consumidor: o comentário aqui a
 * descrevia como "o alternador de modo do /agente", mas o `AgentConfigForm` usa
 * a variante padrão, e o alternador virou um botão. Variante sem uso é pior que
 * ausente, porque quem lê o design system a considera disponível e a adota sem
 * saber que ela nunca foi aprovada em tela nenhuma.
 *
 * ── sublinhado ──
 *
 * A ativa é rótulo em negrito com uma barra sólida de 3px embaixo, sem fundo
 * nenhum; a barra é quem carrega a cor do modo. Pílula e bloco cheio de cor já
 * foram tentados e os dois gritavam mais que o campo de escrita.
 *
 * A barra é desenhada pelo próprio TabsTrigger, e a cor chega por `barra`, que
 * vira a variável --aba-cor. Antes essa cor ia por `style` inline no elemento,
 * e era o único lugar da tela que pintava estado assim.
 *
 * Nada do visual padrão do shadcn sobrou: fundo de lista, pílula da ativa,
 * pseudo-elemento `after`, anel de foco e o `size-4` forçado nos ícones. O que
 * se aproveita aqui é o motor: `role="tablist"` de verdade (antes existia
 * `role="tab"` sem lista), navegação por seta e foco itinerante.
 *
 * ⚠️ NÃO existe `TabsContent` no composer, e é de propósito: os três modos
 * dividem UM editor só, e envolvê-lo em painéis o desmontaria a cada troca de
 * aba, perdendo foco e posição do cursor. O custo é que o `aria-controls` que
 * o Radix põe no gatilho aponta para um id que não existe. Decisão tomada:
 * aceitar. Ainda é melhor do que antes, quando não havia nem lista de abas.
 */
function Tabs({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col", className)}
      {...props}
    />
  );
}

const listaVariants = cva("flex items-center gap-1", {
  variants: {
    variant: {
      sublinhado: "",
      /**
       * A do painel: bandeja com moldura, e a aba ativa na superfície da MARCA,
       * nunca no fill. Roxo cheio num seletor de período roubaria a cor da série.
       *
       * A bandeja nasce na cor do CARTÃO, que é onde a operação a usa (ela
       * flutua sobre o canvas). Dentro de um cartão ela precisa recuar para o
       * canvas, e quem faz isso é o chamador, por className.
       */
      painel:
        "group/lista w-fit gap-[2px]",
      /** `pagina`: abas que são PÁGINAS (Campanhas e Leads), no tamanho de título. */
      pagina: "gap-6",
      /** `ficha`: the parts of an open record (Contatos), over the hairline of its header. */
      ficha: "shrink-0 gap-0.5 border-b border-line px-2 max-md:justify-between max-md:gap-0 max-md:px-1.5",
      /** `filtro`: a fila de recortes da lista, sem moldura; no celular rola de lado. */
      filtro:
        "justify-between gap-1.5 max-md:justify-start max-md:gap-5 max-md:overflow-x-auto max-md:[scrollbar-width:none]",
      /**
       * `faixa`: a faixa de chips do CELULAR (os estágios do pipeline), que
       * rola de lado e tem a borda de baixo. Quem usa esconde no desktop
       * (`md:hidden`) por className.
       */
      faixa:
        "shrink-0 gap-2 overflow-x-auto border-b border-line px-4 py-2.5 [scrollbar-width:none]",
      /**
       * `segmentos`: duas ou três abas lado a lado dentro de uma bandeja
       * (conversa e diagnóstico da bancada, no celular). Quem usa diz as colunas.
       */
      segmentos:
        "grid shrink-0 gap-1 rounded-lg border border-line bg-[var(--chip-bg)] p-1",
    },
  },
  defaultVariants: { variant: "sublinhado" },
});

function TabsList({
  className,
  variant,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> &
  VariantProps<typeof listaVariants>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(listaVariants({ variant, className }))}
      {...props}
    />
  );
}

const gatilhoVariants = cva(
  "group/aba flex cursor-pointer transition-colors disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        sublinhado: [
          "flex-col items-center gap-1.5 px-2.5 pt-1 text-legenda",
          "text-ink-3 hover:text-ink-2",
          "data-[state=active]:font-semibold data-[state=active]:text-ink",
        ],
        // Sem moldura; a ativa em cinza (23/12/2026). Direto sobre o canvas, a lista leva
        // `data-on-canvas`: o cinza de sempre some no fundo da página.
        painel: [
          "h-7 items-center gap-1.5 rounded-[7px] px-[9px] text-apoio font-semibold max-md:h-9",
          "text-ink-2 hover:bg-[var(--active-bg)] hover:text-ink",
          "data-[state=active]:bg-[var(--chip-bg)] data-[state=active]:text-ink group-data-[on-canvas]/lista:data-[state=active]:bg-[var(--tab-on-canvas)]",
        ],
        /** `pagina`: o título da página como aba; a ativa em tinta cheia com a barra da marca. */
        pagina: [
          "relative items-baseline gap-2 pt-1 pb-2 text-pagina font-semibold text-ink-3 hover:text-ink-2 max-md:py-2.5",
          "data-[state=active]:text-ink",
          "after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-full data-[state=active]:after:bg-[var(--aba-cor)]",
        ],
        /** `ficha`: 13px, the active one in full ink with a 3px bar. */
        ficha: [
          "relative h-10 items-center gap-1.5 px-2.5 text-apoio font-semibold text-ink-2 hover:text-ink max-md:h-11 max-md:px-2",
          "data-[state=active]:font-bold data-[state=active]:text-ink",
          "after:absolute after:inset-x-2 after:-bottom-px after:h-[3px] after:rounded-t-[3px] data-[state=active]:after:bg-ink",
        ],
        /** `bandeja`: one segment of a `segmentos` tray; the active one is lifted. */
        bandeja: [
          "h-[34px] items-center justify-center rounded-md text-apoio font-semibold text-ink-2 hover:text-ink max-md:h-11",
          "data-[state=active]:bg-raised data-[state=active]:font-bold data-[state=active]:text-ink data-[state=active]:shadow-[var(--panel-shadow)] dark:data-[state=active]:bg-[var(--line-strong)]",
        ],
        /** `chip`: a aba em pílula da faixa do celular; a ativa vira tinta cheia. */
        chip: [
          "h-10 items-center gap-2 rounded-full border border-line bg-[var(--chip-bg)] px-3.5 text-apoio text-ink-2",
          "data-[state=active]:border-[var(--chip-ativo-bg)] data-[state=active]:bg-[var(--chip-ativo-bg)] data-[state=active]:font-semibold data-[state=active]:text-[var(--chip-ativo-fg)]",
        ],
        /** `segmento`: a aba de uma bandeja `segmentos`; a ativa vira tinta cheia. */
        segmento: [
          "h-10 items-center justify-center rounded-md text-apoio font-semibold text-ink-2",
          "data-[state=active]:bg-[var(--chip-ativo-bg)] data-[state=active]:text-[var(--chip-ativo-fg)]",
        ],
        /**
         * `filtro`: texto com o número ao lado; a ativa é a tinta cheia com um traço de
         * 2px que encosta na borda de baixo do cabeçalho (Conversas, 23/12/2026).
         */
        filtro: [
          "relative shrink-0 gap-1 whitespace-nowrap pb-2.5 pt-[9px] text-legenda leading-[18px] font-semibold max-md:py-[13px]",
          "text-ink-2 hover:text-ink data-[state=active]:font-bold data-[state=active]:text-ink",
          "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-t-sm data-[state=active]:after:bg-ink",
        ],
      },
    },
    defaultVariants: { variant: "sublinhado" },
  },
);

function TabsTrigger({
  className,
  variant = "sublinhado",
  barra,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger> &
  VariantProps<typeof gatilhoVariants> & {
    /**
     * Cor da barra da aba ativa. Só em `sublinhado`.
     * ⚠️ Opcional no TIPO, nunca no resultado: sem valor a barra cai na cor da
     * marca. Antes, quem esquecesse a prop ganhava `--aba-cor` indefinida, a
     * barra saía transparente, e a aba ativa se distinguia só por negrito mais
     * um degrau de tinta. As três abas do `/agente` viveram assim desde que
     * nasceram, e o dono só conseguiu nomear o problema em 18/09/2026 ("não dá
     * para identificar qual está ativa"). Componente de base não pode ter um
     * jeito silencioso de sair errado.
     */
    barra?: string;
  }) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      style={{ "--aba-cor": barra ?? "var(--brand-fill)" } as React.CSSProperties}
      className={cn(gatilhoVariants({ variant, className }))}
      {...props}
    >
      {children}
      {variant === "sublinhado" && (
        <span
          aria-hidden
          data-slot="tabs-trigger-bar"
          className="h-[3px] w-full rounded-t-[3px] bg-transparent transition-colors group-data-[state=active]/aba:bg-[var(--aba-cor)]"
        />
      )}
    </TabsPrimitive.Trigger>
  );
}

/**
 * Painel de uma aba.
 *
 * ⚠️ `data-[state=inactive]:hidden` NÃO é enfeite. Com `forceMount`, que é como
 * a tela do agente usa isto, o Radix mantém os painéis inativos montados E
 * VISÍVEIS: ele só põe o atributo `hidden` quando o conteúdo não está presente,
 * e com `forceMount` ele está sempre presente. Sem esta linha os três grupos do
 * formulário apareciam empilhados, ou seja, exatamente a página de rolagem única
 * que as abas vieram resolver.
 *
 * Esconder por CSS em vez de desmontar é o ponto: `AgentBulletList` guarda o
 * rascunho ainda não adicionado num estado do pai, e desmontar faria o texto
 * sumir da tela continuando a ser salvo.
 */
function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 data-[state=inactive]:hidden", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
