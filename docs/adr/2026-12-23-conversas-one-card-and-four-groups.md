# Conversas: one card, four groups, graphite team, no texture

Status: Accepted (branch, local; phase 2 of the owner's design spec of 2026-12-23)

## Context
The approved Conversas screen (v3) answers "where do I start?" by itself: people waiting first, then conversations nobody attends. Today's screen had three separate cards, green for the team, a drawn background and the writing mode hidden in a menu.

## Decision
- List, conversation and contact sheet are columns of ONE card, split by 1px lines. On mobile it is still one screen at a time.
- The list has four groups, always in this order: waiting for you, nobody attending, taken by the team, AI attending. A 2px side line carries the group color (`components/ui/linha-de-grupo.tsx`, `[data-grupo]` in `app/globals.css`).
- "Nobody attending" is derived in the browser from `quemAtende` (AI paused, no assignee, no open request). `inbox_pagina` still knows three groups and counts these rows inside the AI one, so the numbers of these two groups show only when the whole list is loaded. A wrong number is worse than none.
- The team is graphite (light in the dark theme), the AI is lilac, the customer is gray. Bubbles have no border; the 4px corner and the author's avatar mark the END of a sequence. Sending is purple: `--send-*` and `Button variant="send"` are gone, `Button variant="team"` is "Assumir".
- The writing modes are visible tabs and the whole box takes the color of the mode. With an open request the box shows it on top, with "Marcar resolvido" at the right.
- A conversation nobody attends shows a strip with "Ligar a IA" and "Assumir", the same handlers of the header.
- `FundoRede` is deleted. With no conversation open, the screen names who is waiting, from the list's own cache key (no extra query).

## Consequences
- Because rows of the two AI groups are mixed in the database order, scrolling can add a row to "nobody attending" above the point where the person is. A migration that gives `inbox_pagina` a fourth group fixes this and the missing numbers; it is the owner's call.
- The database does not store who sent each manual message, so the team bubble says "Você" and the takeover mark says "O time". No name is invented.
- `Você:` left the preview: the list knows a message went out, not whether the AI or a person wrote it.
- `FichaContato` is shared, so the sheet in Contatos changed too.

## Evidence
Photographed at 1440, 1280 and 390 in both themes against the approved prints; no horizontal or page scroll in any state.
