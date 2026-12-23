# Fundamentos: geometria

## Raio

| token | valor | uso |
| --- | --- | --- |
| `--radius-sm` | 6px | anel de foco |
| `--radius-md` | 8px | peça pequena |
| `--radius-lg` | 10px | raio **interno**: bloco dentro do cartão, campo, pílula retangular, botão |
| `--radius-xl` | 14px | raio de **cartão** |

⚠️ **A escala é LITERAL de propósito.** O padrão do shadcn deriva tudo de `--radius` por
`calc(var(--radius) * 0.6)`, o que daria 7,2px e 9,6px onde a casa tem 6px e 8px. Os componentes
da base pedem `rounded-sm` / `md` / `lg` / `xl` e caem aqui, que é o comportamento certo.

`--radius: 12px` existe só para o componente que eventualmente leia `var(--radius)` direto. **A
escala de verdade são os `--radius-*` literais.**

⚠️ O comentário de `components/ui/button.tsx` diz que `rounded-lg` é 12px. **O token é 10px.** É
comentário velho, não código errado.

Medido em 30/08/2026: **14px é o raio de cartão em todas as telas** (`/painel`, `/inbox`,
`/pipeline`, `/agente`, `/equipe`, `/perfil`). Sem divergência.

## Altura de controle

**Quatro degraus, e não sete controles todos em 40px.** Quem for do mesmo degrau tem a MESMA
altura, sempre; o que muda é o peso visual.

| token | altura | quem usa |
| --- | --- | --- |
| `--h-entrada` | 40px | campo e botão das telas de entrada (`TelaDeEntrada` troca `--h-field` por ele) |
| `--h-field` | 36px | campo de digitar, **o único que pode crescer** |
| `--h-primary` | 32px | ação principal de um bloco (assumir, convidar) |
| `--h-control` | 32px | ação secundária, aba, enviar, chip de filtro |
| `--h-chrome` | 28px | botão só de ícone da moldura (clipe, painel, tema) |

`components/ui/button.tsx` expõe cada degrau como `size`, mais `icon-control` (32 quadrado),
`icon-chrome` (28 quadrado) e `none` (para quem tem geometria própria).

## Respiro de cartão

**Cartão respira 16 por 18** (`px-[18px] py-4`) desde 23/12/2026 ([ADR](../adr/2026-12-23-new-design-system-base-and-menu.md)). Antes eram 24px (`p-6`). Decisão do dono em 30/08/2026: o painel usava 22 (vindo da prancha)
e o resto do produto já usava 24, e conviver com os dois é como um respiro vira dois.

Duas exceções, as duas deliberadas:

| onde | padding | por quê |
| --- | --- | --- |
| **cartão, o padrão** | **16 por 18** (`px-[18px] py-4`) | a regra |
| painel: manchete | `16px 22px 14px` | cartão de peso próprio, medida da prancha |
| bloco DENTRO de um cartão | 16px (`p-4`) | outro nível, não é cartão |

⚠️ Não existe token `--pad-cartao`: `p-6` já resolve para 24px pela escala do Tailwind (`--spacing`
é `.25rem`), e um token que só embrulha um utilitário existente é mais um nome para manter.

## Largura de coluna

Definida em 04/12/2026, depois do dono abrir o cadastro num monitor de 2000px: "não tem um
padrão de width máximo?". Duas medidas, e só duas, fora da casca do app:

| onde | medida | por quê |
| --- | --- | --- |
| telas de **entrada** (login, cadastro, definir senha) | grade do login (`TelaDeEntrada`): coluna `max-w-sm` + painel de marca | o resto da tela larga é do painel, não do campo |
| **fluxo** de tela cheia sem menu (montagem) | `max-w-fluxo` = `--container-fluxo`, 768px, em todos os passos e no rodapé | a coluna da configuração da agenda; cabe o QR ao lado das instruções |

⚠️ Uma largura por fluxo, nunca uma por passo: o trilho de progresso que muda de tamanho entre
passos parece tela quebrada (a mesma regra do assistente de Campanhas, que fica em `max-w-6xl`
por causa da prévia de celular ao lado). No celular nada muda: a coluna já é a tela.

## Foco

**Nunca no componente. É global**, em `globals.css`:

```css
*:focus-visible {
  outline: 2px solid var(--brand-ink);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
```

Ancorado em `--brand-ink` para funcionar também sobre superfície tingida.

**Campo de texto é a exceção e NÃO usa o anel.** Um retângulo destacado em volta de um campo que
já é um retângulo lê como erro, e era ele que aparecia a cada clique. O foco continua visível: a
moldura do próprio campo assume `--brand-line`. Botão e link seguem com o anel, porque não têm
moldura para acender.

## Cursor

O Tailwind v4 não põe `cursor: pointer` em `<button>` por padrão. O reset está em `@layer base`, e
**a camada importa mais que a especificidade**: o Tailwind emite os utilitários dentro de
`@layer utilities`, e regra SEM camada vence qualquer regra em camada. Solto fora da camada, o
reset ganhava de todo `cursor-*` de classe, e foi o que aconteceu com o card do pipeline
(`cursor-grab` aplicado, mãozinha de clique na tela). O `:where()` fica junto para o reset também
não ganhar por especificidade dentro da própria camada.

## Scrollbar

8px, em overlay, `--line-strong` no polegar e `--ink-faint` no hover, trilho transparente, sem
setas. A nativa com setinhas denuncia UI crua.
