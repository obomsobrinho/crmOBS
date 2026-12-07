# Help-request notice: retry, recorded reason, pending until delivered, and an update notice with a 30 minute throttle

Status: Accepted (owner approved on 06/12/2026 after the daily summary of 05/12/2026)
Area: agent-ai, data, admin

## Context

On 05/12/2026 turn 6230 (11:13 BRT, Giovanna Karolynna) opened help request 917 and the team notice got `sendText` false, recorded only as `{"etapa":"aviso_pedido","erro":"recusado pela Evolution"}`. The same contact wrote again at 12:03 (turn 6231): the open request was only updated, and an update never notified. The team was never told and request 917 stayed open. Requests 918 and 919 (06/12/2026, same company) show the same failure: the notice failed three times in two days for one company, so a single refusal is not rare noise there.

## Decision

- ONE sender for the team notices of the turn (`enviarAvisoAoTime`, `lib/aviso-envio.ts`): up to 3 attempts, 3 s and 6 s apart, inside the same `after` (`enviarComTentativas`, `lib/aviso-tentativas.ts`, pure). Used by the help-request notice, the campaign lead notice and the agenda notice. Campaign sends, the AI usage notice and the manual send do not use it.
- The failure says why: `enviarTexto` (`lib/evolution.ts`, never throws) returns `HTTP <status>: <Evolution message>` or "tempo esgotado (timeout)", and the stored text ends with "(3 tentativas)". `sendText` still returns a boolean for its other callers. `falhaDoTurno` now strips JIDs, phones and any run of 10 digits or more (`semDadosDoContato`), because Evolution repeats the number in its error body; `falhas` keeps no contact data.
- `handoffs.avisado_em` (additive, nullable): set only when a notice was DELIVERED. Null on an open request means the team does not know about it (pending). `avisoDoPedidoAberto` (`lib/fila-de-pedidos.ts`, pure) decides: a pending request (oldest first) is notified on the contact's next real turn, even one that only says thanks; a request updated by the turn notifies again when its last notice is 30 minutes old or more (`INTERVALO_DO_AVISO_MS`); one notice per turn, pending first. Never in `dryRun`, never in the `retomada`, never in a turn that opened a new request (that one already notifies).
- The update notice reuses `textoDoAviso` with `atualizacao: true`: title "Pedido de ajuda atualizado", the new summary, a line saying the request was already open, and the link to the SAME request.
- Migration `20261207012651`: the column and a backfill that sets `avisado_em = opened_at` for every existing request, except OPEN requests whose opening turn (same company and phone, within 1 minute before to 2 minutes after `opened_at`) recorded `aviso_pedido` in `agent_turns.falhas`. Today that is 917, 918 and 919; they notify on the contact's next turn.
- Central: `admin_cliente_contatos` and the "Visão geral" lines "Contatos (conversas com mensagem)" and "Contatos ativos (mensagem em 30 dias)". One `conversations` row is one contact (unique `(client_id, phone)`); total counts rows with `last_message_at` not null, active counts those with a message in the last 30 days; the DDD 00 phone and the notices number (`grafiasDoNumeroDeAvisos`) are out.

## Consequences

- A refusal now costs up to 9 s of the `after` of that turn (the reply to the customer is already sent). `/api/agent` has `maxDuration` 60.
- Two simultaneous turns of one contact can both send a notice before either writes `avisado_em` (no claim). Accepted: the worst case is one duplicate notice, never a lost one.
- If the notice is delivered but the `avisado_em` write fails, the failure is recorded (`aviso_pedido`) and the pending notice goes again on the next turn (a duplicate, never a loss).
- The old rule "an update never sends a WhatsApp notice" (docs/adr/2026-10-08-open-request-updated-by-new-client-info.md) is replaced by this one.

## Evidence

- `e2e/falhas-do-turno.design.spec.ts` (real `processTurn` against a fake database, Evolution and model): refused notice = 3 attempts and a stored reason without the phone; pending sent and marked; pending refused again stays unmarked; thanks after a notice sends nothing; an update 10 minutes after the notice sends nothing, 40 minutes after sends and marks.
- Unit tests: `lib/aviso-tentativas.test.ts`, `lib/falhas-do-turno.test.ts`, `lib/fila-de-pedidos.test.ts`, `lib/admin-cliente.contatos.test.ts`.
