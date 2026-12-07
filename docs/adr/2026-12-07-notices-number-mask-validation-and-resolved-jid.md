# Notices number: mask, validation before saving, and the JID Evolution confirms

Status: Accepted (owner approved on 07/12/2026: "ajusta isso no front e já suba uma versão")
Area: agent-ai, ui

## Context

On 07/12/2026 turn 6238 (Giovanna Karolynna) recorded `HTTP 400 ... "exists": false (3 tentativas)`. Her `notify_group_jid` had been saved with 13 digits (with the ninth digit) while her WhatsApp account is registered with 12. The field accepted any 10 to 15 digits and the route saved the typed spelling without asking WhatsApp, so every notice was refused. Owner rule: every form field has an input mask and validation BEFORE saving, in the front and on the server; incomplete or invalid data shows the error at once and is never saved.

## Decision

- ONE pure rule, `celularBR` (`lib/telefone-br.ts`): a complete Brazilian mobile (DDD from the real list of Anatel, `dddValido`, then 9 and 8 digits), with or without mask or 55. Used by `AvisosCampo` (error shown while typing, "Salvar destino" disabled), by the `PUT notify-target` route (400 with the same sentence) and by the Agenda new contact field and route. `telefoneDoCadastro` (Contatos) uses `dddValido` too.
- The route never saves the typed spelling: `resolverDestino` (`lib/aviso-destino.ts`, pure, the Evolution query comes in as a parameter) asks `chat/whatsappNumbers` for the typed spelling and then for the one without the ninth digit (`variantesDoCelular`), and saves the JID Evolution returns. Neither exists: 422 "Esse número não tem WhatsApp.".
- Safest behavior when the check cannot run: it refuses and saves nothing. No Evolution instance: 409 "conecte o WhatsApp para salvar o número". Instance exists but Evolution did not answer (disconnected, down, one spelling unanswered and the other without WhatsApp): 503 "não foi possível conferir o número no WhatsApp agora". A group never needs the check. Saving a wrong spelling is the incident itself, and the montagem only reaches this step connected.
- `ehNumeroDeAvisos`, `mesmoDestino` and `chaveTelefone` already compare by the key without the ninth digit, so a notices number saved as 12 or 13 digits is recognized from a conversation in either spelling (test in `lib/telefone-br.test.ts`). The test send and the notices send use the saved JID as is.

## Consequences

- A landline or an 8 digit mobile can no longer be a notices destination (WhatsApp needs a mobile).
- Saving the number depends on Evolution answering; if it is down the owner sees why and retries.
- Fields left without mask and validation are listed in `docs/handoff.md`.

## Evidence

Turn 6238, 07/12/2026 08:49; unit tests in `lib/telefone-br.test.ts`; `e2e/avisos.design.spec.ts` (error and disabled Save), `e2e/avisos.serial.spec.ts` (route refusals).
