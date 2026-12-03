# Billing lives in the Perfil and in a modal; Pix or card is chosen in the app
- Date: 2026-12-02
- Status: Accepted (branch `claude/cobranca-correcoes`, waiting for the owner's approval on screen)
- Area: billing

## Context
The design of 02/12/2026 (owner's vault, `assets/atenda/design-perfil-assinatura-2026-12-02/`) replaced
the `/assinatura` page. Points raised by the owner on that page: the blocked screen was a dead end, the
plan list promised items nothing enforces (conversations per month, funnels, report per attendant,
priority support), boleto was offered, the payment method was chosen only inside Asaas, a trial
subscriber paid on the day of subscribing, and a plan change could reprice the charge already issued.

## Decision
- `/assinatura` is no longer a screen: it redirects to `/perfil?aba=plano` (keeping a valid `?plano=`),
  so old links and the site still work. The Perfil has three tabs (Você, Empresa, Plano e pagamento; the
  last one owner-only, `?aba=` in the URL through nuqs) and the plan tab holds situation, usage, plans,
  payment data, history (10 per page, `GET /api/billing/pagamentos`) and cancel.
- A blocked company lands on `/regularizar` (`ROTA_DA_COBRANCA`, `lib/billing.ts`) from
  `requireActiveTenant` and `GuardaDaTela`: placeholder blocks behind a billing modal that does not
  close, with exits to Conversas (read-only) and the Perfil. In Conversas the same modal shows once per
  tab session and closes; in the Perfil it never opens. The menu marks the locked screens
  (`TELAS_TRAVADAS_NO_BLOQUEIO`) with a lock. Read-only mode is unchanged: `/inbox` and `/perfil` stay open.
- The owner sees in the modal what the gateway says is missing (`GET /api/billing/conta`, owner-only,
  no `ativa`): an open invoice to pay, a payment on its way, or, with no subscription, plan then payment
  method in two steps. An attendant is told the owner settles it; a manual block points to
  `BRAND.whatsappAjuda`.
- No boleto. The subscription is born with `billingType` `PIX` or `CREDIT_CARD` chosen on our screen
  (`FormaDePagamento`); `PUT /api/billing/conta` changes it later, and also the payer's name, e-mail and
  CPF/CNPJ (sent to Asaas, never stored by us).
- First due date = `primeiroVencimento` (`lib/billing.ts`): the latest of today, the end of the trial
  (`em_teste`) and the end of the paid period (`cancelado_no_periodo`, which is how a canceled account
  reactivates). When it is today the owner goes straight to the invoice; otherwise the screen says when.
- Plan change: the new value applies from the next charge, no proration. `updatePendingPayments` updates
  EVERY pending charge (Asaas doc), so it is sent only when every open charge is due after today
  (`podeAtualizarPendentes`); a charge due today or overdue keeps its value. `billing_plan` changes at
  once, so an upgrade frees the attendant limit immediately and a downgrade lowers it (nobody removed).
- The plan tab shows ONLY the current plan (name, price, situation, no list of what it includes: that lives behind "Trocar de plano", owner, 03/12/2026) and the pay button; "Trocar de plano" (or "Escolher plano") opens the three plans in a dialog, because showing every plan all the time pushes a change (owner, 02/12/2026). Payment data starts collapsed, with no helper lines under the fields. The three Perfil tabs share the same card pattern (`components/perfil/pecas.tsx`).
- The plans appear as a pricing table in the format of the plans section of the site (`/atenda`, repo `obm2.0`, `src/content/atenda.ts`; owner, 03/12/2026, after rejecting a shorter version): three glass cards side by side (stacked on a phone, "Mais vendido" first), badges exactly "Para começar", "Mais vendido", "Mais completo", the middle card (Profissional) larger with the brand-tinted glass and the site's premium button, the others with outline buttons, name, big price "/mês", the SAME lines in the same order on the three cards, seven at most (clients per month, attendants, the two extras, "IA que responde só com o que você ensinou", "Pedido de ajuda com aviso no seu WhatsApp", "Funil e painel do atendimento"; owner, 03/12/2026: the full site list was filler) (what the plan has: green check in a light green circle, the `human` tokens; what it lacks: an X and the line faded; the lines with a number show each plan's number), and the button at the foot. Line texts are the site ones; numbers come from the code (`linhasDoPlano`, `SELO_DO_PLANO`, `lib/planos-na-tela.ts`). The site extras "Transferir conversas entre atendentes" and "Suporte prioritário" are listed as on the site: the owner confirmed (03/12/2026) "Transferir conversas" with an X on Essencial and a check on Profissional and Avançado, and "Suporte prioritário" only on Avançado for now, although nothing in the code locks either by plan; which plan has them lives in ONE place, `RECURSOS_A_MAIS`. The glass card (`.cartao-vidro`) and the premium button (`.botao-premium`, `Button variant="premium"`) come from the site (`obm2.0`, `.glass-card` and `.btn-premium`, dark only there) and are adapted to both themes in `app/globals.css` (owner, 03/12/2026: the premium button "está virando algo nosso"). The current plan is marked in its card. One component, `components/perfil/TabelaDePlanos.tsx`, in the Perfil dialog and in step 1 of the billing modal, both under the same centered header (`CabecaDosPlanos`): the site's title and subtitle with "seu atendimento" in place of "sua clínica" (the product is not only for clinics), "entre em contato" opening the OBS WhatsApp (`BRAND.whatsappAjuda`, the site's number, without the site's preset text, which says "Vim pelo site"). On a computer the whole choice fits without scrolling at 1280x720, 1366x768 and 1440x900 (owner, 03/12/2026; proven in `e2e/cobranca.design.spec.ts`); a phone scrolls. No footer note about extra attendants under the table. Weights follow the owner's reference: big bold title, smaller subtitle, bold badge, plan name and price, light list.
- The "Seu plano" card is compact (owner, 03/12/2026): name, status badge and price on one line, next charge and payment method on the next, the button at the right of the same block.
- The Perfil shows only data that already exists (owner, 03/12/2026, no new column): "Você" has the signup date (`auth.users.created_at`, read with `getUser` on this page only, since the token does not carry it) and, for the owner, the number that receives the notices (`notify_group_jid`, only when it is a number, not a group; no person phone exists anywhere: `auth.users.phone` and the metadata are empty). The AI state sits in Empresa > Atendimento, next to the WhatsApp and the notices, because it belongs to the company and is the same for every member: a read-only account comes first (`access.blocked`, the turn is silent), then `estadoDaIa` (`lib/custo-ia.ts`). Address, age and sex were asked for and left out: new personal data needs a decision (privacy policy).
- Plans show only what the system enforces: attendants, one WhatsApp number and AI for about N
  conversations, N from the monthly cap (`conversasDoTeto`, `lib/custo-ia.ts`). Text in
  `lib/planos-na-tela.ts`.

## Consequences
- `BillingCheckout`, `SubscriptionPanel`, `/design/assinatura` and `/design/cancelamento` were removed.
  Previews: `/design/perfil?estado=&papel=&aba=` and `/design/regularizar?estado=&papel=&onde=`, fake
  data only (`app/design/perfil/ficticio.ts`), proven in `e2e/cobranca.design.spec.ts`.
- Not done by decision: the late-payment notice by e-mail or phone, an owner phone field (needs a
  column), an editable company name, a summary of the legal pages.
- Open: a card subscription whose first invoice is opened before the due date may be charged at once
  (Asaas behavior not verified in sandbox).
