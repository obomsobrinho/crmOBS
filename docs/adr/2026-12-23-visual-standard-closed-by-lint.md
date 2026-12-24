# The visual standard reaches every screen and is closed by lint

- Date: 2026-12-23
- Status: Accepted
- Area: ui, dashboard, onboarding, admin
- Supersedes: the per step colors of 2026-10-23 (`montagem-visual.ts`) and the tinted stage header of 2026-11-24
- Related: 2026-12-23-new-design-system-base-and-menu.md, 2026-12-23-dashboard-solid-headline-hatch-and-donut.md

## Context
The menu, the sign-in screens, Conversas and the dashboard got the new look first. The other screens kept uppercase labels, one color per setup step, tinted funnel headers and full purple charts. Two standards living together is how the third one is born, and nothing stopped the old classes from coming back.

## Decision
- **Labels are never shouted.** `text-rotulo` in normal case everywhere. `first-letter:uppercase` stays: it starts a sentence.
- **Setup steps share one frame** (lilac surface, purple ink, the same of the Agente sections). The icon tells the step apart, the color does not.
- **Funnel header without a tint.** The stage color lives in the dot. The board fades at the edge while there are columns to scroll to, and columns never get narrower. The mark of who answers sits half outside the avatar so it never covers the initials.
- **Agenda reads the name first**, in its own line when the height allows. The full text is in the native hint. The AI mark is the robot used in the rest of the app.
- **One chart purple.** `--chart-1` is the lilac (#a17ef0 light, #9a75ea dark) and absorbed `--chart-ia`. The highlighted column is `--chart-destaque`. The ramp of a donut is the approved one (`--chart-motivo-*`), also under `--chart-rampa-*`.
- **Hatch is only the other side of a comparison** (team against AI, no answer against answered). A slice that compares nothing ("Fixo", "Sem") keeps a plain fill.
- **Solid danger surface**, so a warning strip reads the same over any background.
- **Lint closes it.** `atenda/aparencia` (`eslint.config.mjs`) is an ERROR in `app`, `components`, `features` and `lib`: uppercase, `text-[Npx]`, `rounded-[N` and six digit hex. Out of it: `components/ui`, `app/design`, `features/legal`. An exception is one line with the reason.

## Consequences
- A rule of its own instead of one more selector in `no-restricted-syntax`, because that one is still a warning in three folders.
- Four exceptions today: the file extension tile, the mobile conversation name, the pricing table badge, the phone frame of the campaign preview.
- Two tests changed what they expect because the decision changed: the setup icons (one frame, five drawings) and the chart colors of the central.
- No number, text or layout of any screen changed.
