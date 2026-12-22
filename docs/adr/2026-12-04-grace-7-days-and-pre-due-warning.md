# Grace of 7 days and a warning 3 days before the due date

Date: 2026-12-04. Status: accepted (owner, "concordo, 7 dias").

## Context

Billing went live in production on 03/12/2026 (`ASAAS_ENV=producao`). The grace after a
late payment was 5 days (`PAST_DUE_GRACE_DAYS`), and nothing told a paying company that
its invoice was about to be due: the first sign was the overdue banner. The owner agreed
to 7 days of grace and to a warning 3 days before the due date.

## Decision

- `PAST_DUE_GRACE_DAYS` = 7. The Terms of Use say "7 dias de carência"; a unit test in
  `features/legal/documento.test.ts` reads the constant, so the text and the code cannot
  drift. The Privacy Policy never mentioned the number. `TERMOS_VERSAO` moves to the day
  this goes live. Accounts already in grace keep the `grace_until` stored when their
  `PAYMENT_OVERDUE` arrived (5 days); only new overdue events get 7.
- New warning, pure rule `avisoDoVencimento` (`lib/billing.ts`): only for `kind` `ativo`,
  from `DUE_WARN_DAYS` (3) civil days before the due date until the day itself, in the
  same amber top banner as the other warnings (`FaixaDeAvisoDaConta`,
  `components/BillingBanner.tsx`). Pix reads "Sua fatura vence em N dias."; a card payer
  reads "A mensalidade será cobrada no seu cartão em N dias.", because Asaas charges the
  card by itself and asking to pay would be false. Owner only: the attendant cannot pay
  and the link opens the owner's tab.
- Where the due date comes from: our own `billing_events`, never Asaas. The layout runs
  on every page load, and a gateway call there would make the screen wait for a third
  party and spend its quota. For a monthly subscription that is up to date, the next due
  date is the end of the paid period: `fimDoPeriodoPago` (last paid due date plus one
  month), the same rule the cancel flow already uses. The paid events
  (`PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`) carry `payment.dueDate` and
  `payment.billingType` and are already delivered by the webhook.
  `lib/vencimento-servidor.ts` reads the current `billing_subscription_id` and those
  events (service_role, two small reads on the `client_id` index), inside a `Suspense` of
  the layout, and only when the account is `ativo` and the viewer is the owner. It is
  not in `getMyClient`, which every navigation awaits.

## Alternatives rejected

- `PAYMENT_CREATED` events (Asaas creates each subscription charge 40 days before it is
  due, by default): exact due date, but on 04/12/2026 `billing_events` had no
  `PAYMENT_CREATED` row at all, so the event is not enabled in the webhook; it would need
  a change in the Asaas dashboard.
- A stored column (`clients.billing_proximo_vencimento`, written by the webhook): zero
  reads per page, but a migration, and the same number derivable from what is stored.
- `GET /v3/subscriptions/{id}/payments` per page load: the gateway on the critical path.

## Consequences

- An early Pix payment of the next charge moves the paid period a month ahead, so the
  warning does not show for a charge already paid.
- The payment method is the one of the LAST paid charge: someone who switched from Pix
  to card reads the Pix sentence once, until the first card charge is paid.
- Before the first payment the account is still `trialing` and the trial-end warning
  covers it; a subscription with no paid event yet shows nothing.
- Preview: `/design/vencimento`.
