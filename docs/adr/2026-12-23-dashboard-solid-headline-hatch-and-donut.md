# Dashboard: one solid headline, hatch for the other side, balloons and a donut

- Date: 2026-12-23
- Status: Accepted (branch)
- Area: dashboard, ui
- Supersedes: 2026-11-24-light-weight-and-color-from-the-login.md (color of the panel) and 2026-08-29-dashboard-empty-state-blocks-show-literal-xx.md

## Context
The panel had a gradient headline, tinted indicator cards, one color per reason and two cards with the literal "XX". Each was defensible alone; together nothing was the main thing. The owner approved a new screen on 2026-12-23 and required every number to stay the same.

## Decision
- **One purple block.** The headline is the flat `--headline` purple in both themes, with its number in Bebas Neue, 124px (112px below 1300). The font is loaded only by the routes that draw it.
- **Solid against hatch.** Solid is the subject of the sentence, hatch is the other side: company closed against open, AI against team, now against before. It replaces a second color, so green, amber and red stay state.
- **The queue moved to the top**, beside the greeting: it is the first thing the owner must know.
- **Balloons** show the conversations the AI handled alone: one each up to 60, then 40 in proportion, and the legend says so.
- **A donut** of at most five slices for the reasons, inside the operation and following its period. It had its own selector before.
- **A block without data is not rendered.** "XX" was honest, but it spent space to say nothing.
- **Variations lost the frame** and never turn red.
- The panel uses its own `--chart-ia` (lilac). `--chart-1` stays as it is until the central and Campanhas are redesigned: there the highlighted bar is told apart from the ramp by the solid brand.

## Differences from the approved screen
- "Assuntos em alta" is in the approved picture with sample data. It is not on the screen, because no data feeds it.
- The picture says weekends **and holidays** count as closed. The calculation (`dentroDoHorario`) looks only at weekday and hour, so the note says only what is true. Counting holidays would change the number and is the owner's decision.

## Consequences
The calculation modules did not change. The new pure functions (`horarioDoGrafico`, `marcasDoMovimento`, `baloesDaAutonomia`, `fatiasDeMotivo`, `saudacaoSP`) only decide drawing and text.

## Evidence
Old and new panel side by side on the same sample data: headline, the four periods of the operation, the reasons and both movement windows gave equal numbers. `lib/painel-desenho.test.ts`, `e2e/painel.design.spec.ts`, `e2e/painel-movimento-ponto.design.spec.ts` and `e2e/motivos.design.spec.ts` hold the rules. Not yet compared on a real company.
