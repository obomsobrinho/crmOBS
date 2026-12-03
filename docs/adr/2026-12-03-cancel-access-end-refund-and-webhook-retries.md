# Cancel access end, refund after cancel, one-off charges and webhook retries

Date: 2026-12-03. Status: Accepted (branch `claude/cobranca-correcoes`). Area: billing.

## Context

The pre-merge review of the billing branch left five questions that change business behavior, so they went to the owner instead of being fixed:

1. Canceling during the trial (nothing paid yet) blocked the account at once, although the trial was still running.
2. The end-of-access date had two computations: the Perfil card showed one (`fimDoPeriodoPago` in the browser summary), the `DELETE` recorded another (its own read of the charges). They could drift, so the screen could promise a date the server would not keep.
3. A `PAYMENT_REFUNDED` arriving after the cancel was ignored (the account no longer has a subscription, B4 of 02/12/2026), so a company refunded for the month kept access until the end of the period it no longer paid for.
4. A one-off charge (no `payment.subscription`) paid by a `past_due` company does not take it out of the overdue state. Question: should it?
5. The webhook had two failure paths that never heal on retry: an event recorded in `billing_events` whose processing died before `processed_at` (the retry hit the UNIQUE and answered "duplicate" without applying it), and a malformed body answered 400. With Asaas SEQUENTIAL delivery, 15 consecutive failures stop the queue for every company.

## Decision (owner, 03/12/2026: "Sim, aplica as 5")

1. Canceling during the trial keeps access until the trial ends (`motivo: "teste"`).
2. One rule, `fimDoAcessoAoCancelar` (`lib/billing.ts`, pure): the latest FUTURE date among the end of the paid period, the trial end (only while `em_teste`) and the current `grace_until` (only while `cancelado_no_periodo`, a reactivated and canceled again account keeps what it already had). Grace (`carencia`) is never a paid period. No future date means read-only at once. `acessoAoCancelar` (`lib/billing-respostas.ts`) feeds it from the subscription's charges; the `DELETE` records its `ate` in `grace_until`, and `GET /api/billing/conta` returns the same object as `resumo.acessoAoCancelar`, which is what the card says (date and reason, or "modo leitura na hora").
3. `PAYMENT_REFUNDED` of a subscription that is not the current one, on a `canceled` account, writes `canceled` with `grace_until = null`: the refund cuts the access at once. A refund with no subscription (one-off charge), or on an account that is not canceled, follows the rule of 02/12/2026 (ignored unless it is the current subscription). Vitalício is never written.
4. A paid one-off charge does NOT unlock a `past_due` account: unchanged, now pinned by a test.
5. Webhook:
   - A retried event whose row has `processed_at` null is processed now (`eventoAindaPorAplicar`); one already processed still answers 200 "duplicate" with no side effect. A failed read of the existing row answers 500 (the retry comes back later).
   - A row without `processed_at` never counts as applied in the overdue history (`eventoDoHistorico`).
   - A body that will never succeed (not JSON, not an object, no `id` or `event`) is recorded with our own id (`invalido:<uuid>`, `event = 'CORPO_INVALIDO'`, `error = 'ignorado: <reason>'`) and answers 200. Only what can succeed on retry answers non-200: wrong token (401), missing env (500), insert or read failure (500).

## Consequences

- Never turn the Zod shadow check of the webhook (`esquemaDoEventoAsaas`, `conferirNaSombra`) into a rejection with a non-200 status: a mismatch would stop the sequential queue of every company. When it leaves shadow mode, a mismatch is recorded like a malformed body and answers 200.
- `cancelado_no_periodo` now also covers a canceled trial; its message says "fim do período já pago ou do teste", and the central says "acesso até o fim do período". The SQL twin `admin_empresas_pagina` is unchanged (it filters by `subscription_status = 'canceled'` and both canceled kinds map to "cancelado").
- An event with no tenant (`semTenant`) stays with `processed_at` null; a retry of it looks the tenant up again, which is the useful behavior.

## Evidence

- Unit tests in `lib/billing.test.ts` (`fimDoAcessoAoCancelar`, refund after cancel, one-off charge on `past_due`, `eventoAindaPorAplicar`, `eventoDoHistorico`) and `lib/billing-respostas.test.ts` (`acessoAoCancelar`).
- Asaas docs: a webhook delivery must answer 200; 15 consecutive failures interrupt the queue; delivery is at least once.
