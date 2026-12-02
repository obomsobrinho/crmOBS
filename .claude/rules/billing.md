---
paths:
  - "lib/billing.ts"
  - "lib/asaas.ts"
  - "app/api/billing/**"
  - "app/api/team/**"
  - "app/assinatura/**"
  - "components/BillingBanner.tsx"
  - "components/BillingCheckout.tsx"
  - "components/SubscriptionPanel.tsx"
  - "lib/auth.ts"
---
# Billing, access gate, plans

Billing is built. Since 15/10/2026 there is no beta switch: an expired trial blocks (read-only mode) unless the company is Vitalício.

- Access rule lives ONLY in `lib/billing.ts` (`accessState`, pure; its only import is `plural` from the pure `lib/format.ts`); server and browser use the same function. Never reimplement it.  (why: docs/adr/undated-subscription-access-gate-read-only-mode.md)
- Blocked account = READ-ONLY mode, never expelled. `/inbox`, `/perfil`, `/assinatura` stay open. Never block on unknown status, nor on `trialing` without `trial_ends_at`.  (why: docs/adr/undated-subscription-access-gate-read-only-mode.md)
- Enforce on the server at four points: `requireActiveTenant()` (`lib/auth.ts`) in EACH paid page (`/pipeline`, `/painel`, `/agente`, `/conhecimento`, `/equipe`), not in the layout; `processTurn` silent turn before model/RAG; `POST /api/send` returns 402; UI `readOnly` prop on `MessageComposer` plus the guard in `toggleIa`. Hiding a button is not the gate.  (why: docs/adr/undated-subscription-access-gate-read-only-mode.md)
- Subscription columns are written only by service_role (gateway webhook).
- There is NO beta switch (removed 15/10/2026; `BETA_ABERTO` has no effect): a company that must stay free is marked Vitalício (central, tab Financeiro, inside "Estender teste"). Never bring back a global switch that frees every tenant.  (why: docs/adr/2026-10-15-vitalicio-replaces-the-beta-switch.md)
- `accessState` returns a `kind` (`desativado`, `bloqueado`, `vitalicio`, `ativo`, `em_teste`, `teste_encerrado`, `carencia`, `atrasado_bloqueado`, `cancelado`, `desconhecido`); precedence deactivated, then manual block, then vitalício, then the stored status. Screens, filters, `contaDesativada` (`lib/auth.ts`) and the `processTurn` gate map from `kind`; never read `desativada_em`, `bloqueado_em` or `vitalicio_desde` elsewhere to decide access. `BillingRow` REQUIRES the three columns: every gate selects them. One SQL twin repeats the rule (the list filter of `admin_empresas_pagina`, commented as such): change them together.  (why: docs/adr/2026-10-15-vitalicio-replaces-the-beta-switch.md)
- Vitalício (`clients.vitalicio_desde`) = full access, never charged, never blocked by trial, payment or grace. Manual block (`clients.bloqueado_em`) = read-only mode, also over vitalício. Both (and `desativada_em`) change ONLY through `admin_mudar_conta`: the trigger `clients_guarda_da_conta` raises `42501` for any other writer of the marks AND for any other writer of the subscription columns of a vitalício company (fail loudly, never a silent revert). Every new signup still gets the 7-day trial.  (why: docs/adr/2026-10-15-vitalicio-replaces-the-beta-switch.md)
- Prices live in `lib/billing.ts` (`PLANS`); `clients.billing_plan` stores only WHICH plan. `planFor` returns `null` for no plan and `null` means NO limit; never default to a plausible plan.  (why: docs/adr/undated-plans-and-seat-limit.md)
- The owner is not an attendant: `billableSeats(total)` = `total - 1` (never "discount the dono role").  (why: docs/adr/undated-plans-and-seat-limit.md)
- Only the attendant seat limit is enforced (`seatState` + 409 in `POST /api/team/invite`, counted via service_role). `funnels`, `conversations`, `features` in `PLANS` are NOT enforced; do not enforce without a decision. Downgrading removes nobody.  (why: docs/adr/undated-plans-and-seat-limit.md)
- `lib/asaas.ts` is server-only; any `ASAAS_ENV` other than `producao` means sandbox. The Asaas key starts with `$`: escape as `\$aact_...` in `.env.local` (else it arrives EMPTY with no error), raw on Vercel.  (why: docs/adr/undated-asaas-billing-and-webhook.md)
- `POST /api/billing/subscribe` (owner-only) never marks an account `active` (subscribing is not paying); a plan change is a `PUT` on the existing subscription, never a second one; `DELETE` cancels and records the reason.  (why: docs/adr/undated-asaas-billing-and-webhook.md)
- `POST /api/billing/webhook` is public, authed by `asaas-access-token` (`ASAAS_WEBHOOK_TOKEN`), idempotent by `billing_events.asaas_event_id` UNIQUE (a duplicate returns 200). Tenant lookup: `billing_subscription_id`, then `billing_customer_id`, then `externalReference`.  (why: docs/adr/undated-asaas-billing-and-webhook.md)
- Event map lives ONLY in `atualizacaoDoEvento(evento, agora)` (`lib/billing.ts`, pure, only event to update): `PAYMENT_CONFIRMED`/`RECEIVED` -> `active`; `PAYMENT_OVERDUE` -> `past_due` + grace; `PAYMENT_REFUNDED` -> `past_due` no grace; `PAYMENT_DELETED` NEVER changes state. The webhook decides vitalício: its three tenant lookups select `COLUNAS_DO_TENANT` (`id, vitalicio_desde, ...`), and a vitalício company is never written (`billing_events.error = 'ignorado: cliente vitalicio'`). Subscribing a vitalício company is refused (409).  (why: docs/adr/undated-asaas-billing-and-webhook.md, docs/adr/2026-10-15-vitalicio-replaces-the-beta-switch.md)
- The webhook applies an event ONLY through `decisaoDoEvento` (`lib/billing.ts`, pure, the only caller of `atualizacaoDoEvento`): an event changes state only when `payment.subscription` equals the tenant's CURRENT `billing_subscription_id` (canceled = no subscription = nothing applies; the row keeps `billing_events.error` saying why), and a `past_due` tenant leaves only by paying its overdue charge with no other overdue left (`cobrancasEmAtraso`, folded from our own `billing_events`; never call Asaas in the webhook). Never apply an event without asking which subscription and which charge it is about.  (why: docs/adr/2026-12-02-webhook-applies-only-the-current-subscription.md)
- `/assinatura` is a cash register, not a storefront; CPF/CNPJ is required by the gateway and NEVER stored in our DB. `?plano=` preselects a row.  (why: docs/adr/undated-asaas-billing-and-webhook.md)
- Meta charges Official API service messages from 01/10/2026: any migration math needs variable cost, not zero.
