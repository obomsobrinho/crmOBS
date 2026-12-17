# Prompt: C06, the named time books by code

Paste below the line into the implementing agent, in `C:\Users\franck\Desktop\Desk\projetos\crm`, branch `main`.

---

The agent core (phases 0 to 3) is in production in observa on OBS; `real` was never turned on. One case still fails on purpose: C06. Chat with the owner in Portuguese (BR); code and docs in English; never an em dash or en dash.

## Read first
- `docs/nucleo-progresso.md`: lines about C06 (2026-12-15, 18/18 attempts offer neighbours instead of booking) and "Owner decision of 2026-12-16: C06 (named time)".
- `docs/nucleo-casos-de-teste.md`: C06, and the other booking cases C05, C07, C09, C10, C13, C17, C18 (they must not regress).
- Spec `docs/plano-core-agente-v6.md`: 10.1 (tools), 11 (the turn), 5.4 (idempotent actions), D19 (relative dates), 17.6 (C06 is in the capability set until it passes k of k twice).
- Code: `features/nucleo/server/pensar.ts`, `features/nucleo/server/ferramentas.ts`, `features/nucleo/regras/ferramentas.ts`, `features/nucleo/regras/datas-relativas.ts`, `features/nucleo/regras/hora-escrita.ts`, `features/nucleo/regras/regras-do-prompt.ts`, runner `features/nucleo/testes/casos-pagos/`.

## The owner's decision (do not reopen it)
- Day AND time named ("segunda às 13h", "amanhã umas 14h"): book at once, no offer of neighbours.
- Day only ("segunda"): offer the periods (manhã/tarde) that have free slots that day, per the agenda, and let the person choose.
- Prompt alone failed 18/18. This is a deterministic rule in code.

## Design (technical calls are yours; record them in the progress file)
Suggested shape, change it if the code shows a better seam:
1. A pure rule in `features/nucleo/regras/` (e.g. `horario-pedido.ts`) that reads the customer's batch and returns `{ tipo: "dia_e_hora", inicio } | { tipo: "so_dia", dia } | { tipo: "nenhum" }`, using the WRITTEN time of the message (`hora-escrita.ts`, `datas-relativas.ts`), zone only through `lib/fuso.ts`. "umas 14h", "14h", "às 14", "14:30" count as a named time. A range ("depois das 14h", "antes das 9:30", "de tarde") is NOT a named time. Ambiguous returns `nenhum`.
2. Book by code only when ALL hold: agenda on; the rule says `dia_e_hora`; that exact slot is free (same check as `ver_horarios`, minimum notice included); the service is unambiguous (one service, or the one named); the contact has no future booking already (C09/C10: never double book, never move one by itself). Then the core runs `marcar` through the same idempotent action path (`nucleo_acoes`, natural key customer message + service + start) and the model writes the reply already knowing the booking result, with the fixed sentence of D19. Any condition false: today's flow, unchanged (the model offers).
3. `so_dia`: code computes which periods have free slots that day and hands that to the model as the only offer allowed; if none, the next day with a free slot.
4. Observa: the booking is simulated exactly like every other write today (`so-grava.ts`); nothing new reaches a real calendar.
5. The prompt lines added on 2026-12-15 for "pedir é escolher" stay only if they do not contradict the code path; remove what becomes dead.

## Proof
- Offline first: unit tests for the pure rule (named time, approximate time, range, day only, after midnight 23:52 processed 00:31, slot taken, inside minimum notice, two services, existing booking), red before the code; then the `pensar` tests for both paths. `tsc --incremental false`, lint clean on touched files. Do not run whole suites CI already runs (`fechar-entrega` skill).
- Paid (owner's go given with this prompt): C06 5x, then C05, C07, C09, C10, C13, C17, C18 1x each. Cap US$ 1 in total; track real cost after every case and stop and report if it is reached. C06 passing 5 of 5 is the bar; any regression in the others is a stop.

## Forbidden
Migrations, deploy, push without the owner's order; n8n; `clients.nucleo_modo`; the base tail of the current engine (`buildBaseTail`) and anything that moves the current engine of other tenants; secrets in chat or files; Postgres port 5432; editing a case or its grader to make it pass; Giovanna Karolynna's tenant or numbers.

## Close
Update `docs/nucleo-progresso.md` (decisions you made, the paid table, cost), one commit, and give the owner at most 10 lines in Portuguese: did C06 pass 5/5, did any booking case regress, cost spent, what is left.
