# The billing webhook applies an event only for the current subscription and the overdue charge
- Date: 2026-12-02
- Status: Accepted (branch `claude/cobranca-correcoes`, pending the owner's review)
- Area: billing

## Context
Sandbox run of 02/12/2026 (`docs/relatorio-cobranca-sandbox-2026-12-02.md`, bug B4, severe). The
webhook found the tenant (subscription, then customer, then `externalReference`) and applied
`atualizacaoDoEvento` without asking which charge the event was about. With the account already
`canceled` and `billing_subscription_id` null, the `PAYMENT_RECEIVED` of the December charge (the one
Asaas sends about 32 days after a card payment, `creditDate 2027-01-04`) turned it `active` for good
(`billing_events` id 28): full access with no subscription, and no future event would take it down.
By the same reading of the code, a tenant `past_due` for January left the delay with the late
December `RECEIVED` without paying January.

## Decision
- The decision lives in `decisaoDoEvento(evento, agora, conta, cobranca, emAtraso)` (`lib/billing.ts`,
  pure, unit-tested in `lib/billing.test.ts`). The effect of each event is still `atualizacaoDoEvento`.
- Vitalício first, as before (`ignorado: cliente vitalicio`).
- An event that would change state applies only when `payment.subscription` equals the tenant's
  current `billing_subscription_id`. A tenant without a subscription, or an event of another
  subscription (or of a charge without subscription), is recorded with `billing_events.error`
  explaining why and changes nothing.
- A `past_due` tenant leaves the delay through `PAYMENT_CONFIRMED`/`RECEIVED` only when the paid charge
  is in the overdue list and no other overdue charge remains. The overdue list comes from our own
  history, without calling Asaas in the webhook: `cobrancasEmAtraso` folds the tenant's
  `billing_events` of the current subscription (excluding the event being processed): an applied
  `PAYMENT_OVERDUE` adds the charge, a `PAYMENT_CONFIRMED`/`RECEIVED`/`DELETED` (applied or not)
  removes it. An empty list (no overdue history, e.g. `past_due` from a refund, or a failed read)
  keeps the old behavior: the payment frees the account.
- Minimal version on purpose. The fuller fix in the report (read `GET /subscriptions/{id}` and its
  payments on every event and derive the state from Asaas) was not taken.

## Consequences
- A canceled account is never reactivated by a late event; resubscribing creates a new subscription,
  and only its events count.
- A charge created by hand in the Asaas panel outside the subscription no longer frees an account.
- The webhook reads `billing_events` once more, only when the tenant is `past_due` (index
  `billing_events_client_created_idx`).
- Known gaps: the overdue list is only as good as our event history (a lost `PAYMENT_OVERDUE` delivery
  means the old behavior for that charge); `past_due` from a refund still leaves with any payment of
  the current subscription.
