# The site's button marks the big decisions

Date: 2026-12-23

## Context
The owner likes the button of the institutional site (white pill, dark ink, moving green and purple ring) and asked to explore it more in the app. It existed as `Button variant="premium"`, used only by the highlighted plan of the pricing table. A prototype with four places was approved on 2026-12-23.

## Decision
- The premium button marks a step where the person decides something big: create the account, activate the agent, pay to get a paused account back, choose or change the plan.
- Everyday actions (send, save, assume, continue) stay `brand`. Used everywhere, the button would stop meaning anything.
- Its geometry is `size="decisao"` (44px, as on the site), with the arrow as the last icon; the arrow moves 4px on hover, never with reduced motion.
- In the plan tab, an open invoice makes paying the main action, so "Trocar de plano" goes back to `outline`.
- The login keeps the purple button (decision of the design brief: login unchanged).

## Consequences
A new use needs to be a decision of that weight. The appearance stays in `app/globals.css` (`.botao-premium`), outside the base layer strings, because the base enters the JS of every route.

## Evidence
`e2e/cobranca.design.spec.ts` checks the variant in the plan tab, the paused account and the pricing table; `e2e/telas.design.spec.ts` and the setup spec cover the other two.
