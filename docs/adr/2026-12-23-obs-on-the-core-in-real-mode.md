# OBS answers through the agent core (`nucleo_modo = real`)

- Date: 2026-12-23
- Status: Accepted (owner, 23/12/2026: "pode ligar")
- Area: agent-ai, n8n

## Context
The core had run in `observa` on OBS since 12/12/2026 and never answered anybody. The owner wants to resume his
campaigns on 23/12 and see how it performs.

## Decision
- `clients.nucleo_modo = 'real'` on OBS only, since 23/12/2026 00h48 (São Paulo). Giovanna stays in `observa`.
- The way back is one update to `observa`: n8n goes back to `/api/agent` on the next message. No deploy.
- Price on OBS is a rule of its own prompt (publication 123): never a price; with ORIGEM or the Atenda named, the
  plans page; a site or a system, a talk with the team; no way to tell, ask which of the two.
- "É sobre X ou Y?" is an accepted reply to a price question, once per conversation (`perguntouDeQual`,
  `features/nucleo/regras/travas.ts`). The lock that keeps a price question from being dropped refused it and made the
  AI open a help request.
- When a person of the team writes first to somebody who is not a contact yet, the contact is created and its AI
  pauses (`nucleo_mensagem_do_time`, migration `20261223035439`), as n8n does outside the core.

## Evidence
Six conversations through production n8n with DDD 00 phones, right after the switch:
- campaign lead asking "quanto é?": plans page, no price;
- menu bot in a campaign: one request for a person, then silence (`agent_turns.robo` filled, which the campaign cron reads);
- SAIR in a campaign: silence, no model;
- audio: transcribed and answered;
- "qual o valor?" with no product: wrong, fixed above;
- the team writing first to somebody new: AI not paused, fixed above.

The database cron reached `/api/nucleo/rodar` (202). A campaign send never comes back as "somebody typed": of 106 sends,
50 leads never became a contact, and the reconciliation ignores what we send.

## Consequences
- Not proven: delivery on a real phone and the "Lead da campanha respondeu" notice, which never go out to DDD 00. The
  owner's own message proves them.
- The privacy paragraph the spec asks for before `real` (draft in `2026-12-15-delete-one-contact.md`) is still not
  approved nor published. No other company goes `real` before it.
