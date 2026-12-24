# Own date field and audio player, page tabs, and the brand opens the menu

- Date: 2026-12-24
- Status: Accepted
- Area: ui
- Supersedes: the separate collapse button of 2026-12-23-new-design-system-base-and-menu.md

## Context
The owner used the new look in production and pointed at what still came from the browser: the native date popup, the native audio bar (0:00 / 0:00 before playing, a speed menu floating over the conversation). He also could not tell that Campanhas and Leads are two pages, and did not want the collapse icon beside the brand.

## Decision
- **`CampoData`** (`components/ui/campo-data.tsx`): the select trigger plus a calendar in a Radix Popover. Values are civil days `YYYY-MM-DD`, the week starts on Monday like the Agenda, days out of `min`/`max` cannot be chosen. No calendar library: the grid is forty lines, and Campanhas and Agente are close to their JS ceiling. The weeks of a month come from `semanasDoMes` (`lib/fuso.ts`), shared with the Agenda's mini calendar.
- **`PlayerAudio`** (`components/ui/player-audio.tsx`): play, waveform, time and speed (1x, 1.5x, 2x). One audio at a time. The waveform and the duration are read from the file itself (`lib/onda-audio.ts`), never decorative. Used by the conversation and by the bench.
- **The text of a received audio is labeled "Transcrição"**, smaller than a message, so nobody takes it for something the person typed. A failed transcription says so. The rule is `transcricaoDoAudio` (`thread/bolhas.ts`).
- **Tabs `pagina`**: for tabs that are pages. Title size, solid ink and the brand bar on the active one.
- **The brand is the button** that opens and closes the menu, with the tooltip and the label saying so.
- Lint (`atenda/aparencia`) refuses `type="date"` and `<audio controls>`.

## Consequences
- An audio is downloaded when its player shows on screen, not only on play: that is the price of showing duration and waveform. Above 1.5 MB (about 10 minutes of voice) it is not decoded and the bar is flat.
- A browser that cannot decode the format keeps the flat bar and reads the duration from the file header.
- The date is chosen, not typed. Arrow keys and Page Up / Page Down move inside the calendar.
- Time fields (`type="time"`) are still the browser's.
