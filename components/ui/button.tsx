import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Botão da casa.
 *
 * O vocabulário das variantes é o MESMO dos tokens do globals.css (brand, send,
 * warn, danger) e o dos tamanhos é o mesmo da escala de controle (field 40,
 * primary 36, control 32, chrome 28), de propósito: dois dicionários para uma
 * coisa só é como se perde um design system.
 *
 * Sete coisas saíram do arquivo original do shadcn, e cada uma mudaria pixel:
 *
 * 1. `[&_svg:not([class*='size-'])]:size-4`. O `size-4` é CSS e vence o atributo
 *    `width` do lucide, então ele engordaria para 16px todo ícone nosso de 13,
 *    14 e 15px. Só `[&_svg]:shrink-0` continua, que é o que já fazíamos à mão.
 * 2. `outline-none` e o anel de foco. O foco já é global no globals.css:
 *    contorno de 2px em --brand-ink, com opt-out para campo. O anel do shadcn
 *    empilharia um segundo indicador em cima do nosso.
 * 3. `transition-all` virou `transition-colors`, que é o que a tela usa.
 * 4. `bg-accent` virou `var(--active-bg)`: no shadcn `accent` é superfície de
 *    hover, aqui `accent` é a cor da marca e está em uso como TEXTO em outras
 *    telas. Ver a nota da ponte no globals.css.
 * 5. O raio é `rounded-md`, que aqui vale 10px: o degrau de botão da casa.
 * 6. `disabled:pointer-events-none` virou `disabled:cursor-not-allowed`, senão
 *    o botão desabilitado perde o cursor de "não pode" que ele tem hoje.
 * 7. As variantes `dark:` sumiram: nossos tokens já viram sozinhos por tema.
 *
 * `justify-center` fica só nos tamanhos de ícone. Nenhum botão de texto da tela
 * tem essa declaração hoje, e adicioná-la mexeria em quem tem espaço sobrando.
 */
const buttonVariants = cva(
  // A base tem só o que vale para TODO botão. Raio, respiro entre ícone e
  // rótulo e peso da fonte moram no `size`, porque são geometria: assim
  // `size="none"` significa mesmo "sem geometria", e o botão de ícone nu (o X
  // que aparece no hover da linha) não herda um raio de 12px que ele nunca teve.
  //
  // `flex`, e não o `inline-flex` do shadcn: os botões da tela usam `flex` hoje,
  // sem exceção, e trocar o display muda a caixa de quem mora em linha.
  "flex shrink-0 cursor-pointer items-center transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** Ação principal. É o antigo `.btn-primary`. */
        brand: "bg-primary text-primary-foreground hover:brightness-[1.08]",
        /** O time agindo: "Assumir" na conversa. Grafite, a cor de quem é gente (23/12/2026). */
        team: "bg-team text-[var(--team-on)] hover:brightness-125 dark:hover:brightness-90",
        /** Nota interna. O âmbar aqui é estado, não decoração. */
        warn: "bg-[var(--warn-fill)] text-[var(--warn-on)] hover:brightness-110",
        /** Ação destrutiva com fundo cheio. */
        danger: "bg-destructive text-[var(--danger-on)] hover:brightness-[1.08]",
        /**
         * O botão premium do site (03/12/2026, "está virando algo nosso"): pílula
         * branca, tinta escura, anel em gradiente que corre. A aparência inteira
         * mora em `.botao-premium` (app/globals.css), fora da string, porque
         * a base entra no JS de toda rota. Só nos passos em que a pessoa decide algo grande (criar
         * conta, ativar o agente, pagar para voltar a usar, plano): no dia a dia a
         * ação principal é `brand`. Fora da tabela de planos, com `size="decisao"`
         * e a seta no fim, que anda no hover.
         */
        premium: "botao-premium",
        /** The action over the solid purple block (`--headline`), the same in both themes. */
        claro: "bg-white text-[#3b0496] hover:bg-[#efe7ff]",
        /** Ação secundária com moldura. */
        outline: "border border-line-strong text-ink hover:bg-[var(--active-bg)]",
        /**
         * O `outline` que LIGA E DESLIGA: pílula de escolha (tom de voz, dia
         * da semana, modelo). O estado aceso sai do `aria-pressed`, e não de
         * uma classe condicional na tela, então quem usa só passa o
         * `aria-pressed` que o leitor de tela já precisava. Eram três cópias da
         * mesma sopa de classe (22/09/2026).
         */
        alternavel:
          "border border-line-strong text-ink hover:bg-[var(--active-bg)] aria-pressed:border-brand-line aria-pressed:bg-brand-surface aria-pressed:text-brand-ink",
        /**
         * CHIP DE FILTRO (02/10/2026): o recorte de uma lista (Conversas,
         * Clientes). Também liga e desliga pelo `aria-pressed`: ativo vira tinta
         * cheia (par `--chip-ativo-bg`/`--chip-ativo-fg`). Eram três cópias da
         * mesma sopa de classe, e a cópia da lista de conversas carregava um
         * comentário sobre sobrescrever o hover do `outline`: aqui o hover só
         * muda a tinta do chip apagado, então a armadilha não existe.
         */
        chip:
          "border border-line bg-[var(--chip-bg)] text-ink-2 not-aria-pressed:hover:text-ink aria-pressed:border-[var(--chip-ativo-bg)] aria-pressed:bg-[var(--chip-ativo-bg)] aria-pressed:text-[var(--chip-ativo-fg)]",
        /**
         * Sem moldura, com realce de fundo no hover. É o ghost da ÁREA DE
         * CONTEÚDO (conversa, painel do contato).
         */
        ghost: "text-ink-2 hover:bg-[var(--active-bg)] hover:text-ink",
        /**
         * O mesmo, na COLUNA DE NAVEGAÇÃO, que tem superfície própria e por
         * isso um realce próprio (--rail-hover). São duas regiões diferentes do
         * produto, não duas opiniões sobre a mesma coisa.
         */
        rail: "text-ink-2 hover:bg-[var(--rail-hover)] hover:text-ink",
        /** Ação de texto na cor da marca (`ink`, nunca `fill`, que é fundo). */
        "brand-ghost": "text-brand-ink hover:bg-[var(--active-bg)]",
        /**
         * LINHA de uma lista de ações (folha "Mais" do celular, escolher
         * estágio, escolher modelo): tinta cheia e realce de fundo no hover. A
         * geometria vem do `size` `linha` ou `linha-alta`.
         */
        linha: "text-ink hover:bg-[var(--active-bg)]",
        /** A linha da ação que sai ou apaga: o hover assume o vermelho de estado. */
        "linha-perigo":
          "text-ink hover:bg-danger-surface hover:text-danger-ink",
        /**
         * Ação em forma de LINK (02/10/2026): texto na cor da marca, sublinhado
         * no hover. Para "Conectar com QR code" e afins, que não são botão de
         * verdade nem navegam para outra página.
         */
        link: "text-brand-ink hover:underline",
        /** O mesmo link em tinta discreta, para dentro de um parágrafo de apoio. */
        "link-discreto": "text-ink-2 underline-offset-2 hover:underline",
        /**
         * SEM APARÊNCIA: nenhuma cor e nenhum realce. É para a linha que
         * desenha a própria aparência (cabeçalho de acordeão, linha de uma
         * lista com estado de selecionada, item da barra de baixo). Existe para
         * ela continuar sendo um Button (cursor, carregando, teclado) em vez de
         * um `<button>` cru; quem usa responde pelas cores.
         */
        nu: "",
        /**
         * Ação destrutiva discreta: nasce apagada e só se assume no hover.
         * O realce usa o par `surface`/`ink` do vermelho, nunca `fill`: no tema
         * escuro `--danger-fill` como TEXTO dá 3,2:1 sobre a superfície de
         * conteúdo, enquanto `--danger-ink` dá 9,0:1.
         */
        "danger-ghost":
          "text-ink-3 hover:bg-danger-surface hover:text-danger-ink",
      },
      size: {
        /** 40px. Mesmo degrau do campo de digitar. */
        field: "h-[var(--h-field)] gap-2 rounded-md px-3 text-apoio font-semibold",
        /** 44px, a medida do botão do site. Só com a variante `premium`. */
        decisao: "h-11 justify-center gap-2.5 px-[22px] text-cartao",
        /** 36px. Ação principal de um bloco. */
        primary:
          "h-[var(--h-primary)] gap-2 rounded-md px-3 text-apoio font-semibold",
        /** 32px. Ação secundária, aba, enviar, chip de filtro. */
        control:
          "h-[var(--h-control)] gap-2 rounded-md px-2.5 text-apoio font-semibold",
        /** 28px. Moldura. */
        chrome:
          "h-[var(--h-chrome)] gap-2 rounded-md px-2 text-legenda font-semibold",
        /** 48px: a linha de uma lista de ações dentro de uma folha. */
        linha: "h-12 gap-3 rounded-md px-3 text-left text-corpo",
        /** A linha com título e descrição empilhados: 48px no mínimo. */
        "linha-alta":
          "min-h-12 flex-col items-stretch justify-center rounded-md px-3 py-2 text-left text-corpo",
        /** Ação em forma de link: o rótulo de apoio com um ícone ao lado. */
        link: "gap-1 text-apoio font-medium",
        /** 28px, raio de 8px e respiro de 10px: a medida do chip de filtro. */
        chip: "h-[var(--h-chrome)] gap-1.5 rounded-md px-2.5 text-legenda font-semibold",
        /**
         * 36px quadrado: a AÇÃO PRINCIPAL quando ela é só ícone.
         *
         * Entrou em 21/09/2026, quando o botão de enviar perdeu o rótulo a
         * pedido do dono. A escala de ícone tinha `control` e `chrome`, e faltava
         * o degrau de `primary`: sem ele o enviar cairia para 32px e ficaria do
         * mesmo tamanho do clipe ao lado, perdendo a hierarquia que o desenho
         * dá à única ação verde do produto.
         */
        "icon-primary":
          "h-[var(--h-primary)] w-[var(--h-primary)] justify-center rounded-md",
        /** 32px quadrado. */
        "icon-control":
          "h-[var(--h-control)] w-[var(--h-control)] justify-center rounded-md",
        /** 28px quadrado: clipe, painel, tema. */
        "icon-chrome":
          "h-[var(--h-chrome)] w-[var(--h-chrome)] justify-center rounded-md",
        /** Nada. Para quem tem geometria própria, como o ícone nu de remover. */
        none: "",
      },
    },
    defaultVariants: {
      variant: "brand",
      size: "control",
    },
  },
);

/**
 * `carregando` (26/09/2026, pedido do dono: "botão salvando bloqueado é
 * horrível"). O que era horrível é o `disabled:opacity-50`: a ação que a pessoa
 * ACABOU de pedir desbotava como se tivesse sido recusada. Carregando, o botão:
 *
 * - mantém a cor cheia (`disabled:opacity-100` só enquanto carrega; desabilitado
 *   por falta de dado continua desbotado, porque ali é recusa mesmo);
 * - troca o ícone próprio por um spinner, no mesmo lugar, então o rótulo não
 *   pula para o lado;
 * - segue `disabled`, que é o que impede o clique duplo (salvar duas vezes grava
 *   duas linhas em `agent_publications`);
 * - diz `aria-busy` ao leitor de tela.
 *
 * O rótulo de gerúndio ("Salvando…") continua a cargo de quem usa: é texto de
 * tela, não geometria. Com `asChild` não há spinner, porque o Slot exige um
 * filho só.
 *
 * ⚠️ Sem biblioteca: o giro é o `animate-spin` do Tailwind, e com
 * `prefers-reduced-motion` ele para (o ícone parado já diz "trabalhando").
 */
function Button({
  className,
  variant = "brand",
  size = "control",
  asChild = false,
  carregando = false,
  disabled,
  children,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    carregando?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      data-carregando={carregando || undefined}
      aria-busy={carregando || undefined}
      disabled={disabled || carregando}
      className={cn(
        buttonVariants({ variant, size, className }),
        carregando &&
          "cursor-progress disabled:cursor-progress disabled:opacity-100 [&>svg:not([data-spinner])]:hidden",
      )}
      {...props}
    >
      {/* ⚠️ Com `asChild` o filho vai SOZINHO: o Slot do Radix exige um
          elemento só, e até um `false` ao lado dele quebra a tela inteira
          ("Slot failed to slot onto its children"). Foi o que derrubou o
          pipeline no celular na primeira versão desta prop. */}
      {asChild ? (
        children
      ) : (
        <>
          {carregando && (
            <Loader2
              data-spinner
              size={15}
              aria-hidden
              className="animate-spin motion-reduce:animate-none"
            />
          )}
          {children}
        </>
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
