# New design system: neutral base, smaller type, gray avatars, visible menu button

Status: Accepted

## Context
The owner approved two reference screens (Conversas and the dashboard, v3) and asked for the whole app to follow them, one phase at a time. The look of 2026-11-24 colored by mass and used 28px bold page titles; on the new screens color means state or AI, and nothing else.

## Decision
- Colors, type and heights in `app/globals.css` take the values of the spec, in both themes. Page titles go from 28/700 to 17/600; `text-titulo` merges into `text-pagina` and `text-destaque` into `text-numero`.
- The title font belongs to the type ROLE, not to the `h1` to `h3` tags. Card titles are Manrope.
- Fields are 36px and buttons 32px; entry screens stay at 40px (`--h-entrada`). Field text is 16px on mobile, because iOS zooms the page below that.
- One gray avatar for everybody. `avatarPair()` and `--av-1..8` are gone.
- White on the new amber fails contrast (2.77), so `--warn-on` is dark ink.
- Tabs lose the frame and the purple; a tab bar directly on the page background takes `data-on-canvas`, or the active one disappears.
- The menu has a visible collapse button (since 2026-12-24 the brand itself is the button, `2026-12-24-own-date-field-and-audio-player.md`); collapsed it is 64px, icons only, with the name in the tooltip and counters over the icon. Only Pedidos has an amber counter.

## Consequences
The owner gave up, knowingly, the weight and the dark gray support text he asked for on 2026-11-24. The solid headline, the tinted indicators and the team green are still the old ones until phases 2 and 3. This supersedes the type and avatar parts of `2026-11-24-light-weight-and-color-from-the-login.md`.

## Evidence
Showcase photographed before and after (50 screens at 1440 in light). Screen tests: 684 passed on the first run; the ones that locked old values received the new ones.
