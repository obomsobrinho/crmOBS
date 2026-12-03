# A late payer reaches the open invoice from /assinatura, read-only
- Date: 2026-12-02
- Status: Accepted (branch `claude/cobranca-correcoes`, button text pending the owner's approval)
- Area: billing

## Context
Sandbox run of 02/12/2026 (`docs/relatorio-cobranca-sandbox-2026-12-02.md`, bugs B1, B2 and B6).
- B1: with January overdue and February and March generated, the screen sent the owner to the March
  invoice. `openPayment` took the first `PENDING`/`OVERDUE` of the Asaas list, which comes newest first.
- B2: the `past_due` screen had no way to pay. The only button reaching Asaas was "Trocar para este
  plano" with the current plan, a `PUT` on the subscription, which then returned the wrong invoice (B1).
- B6: any Asaas 4xx became a 400 with the gateway's message, so a wrong or disabled API key would reach
  the owner as "A chave de API fornecida é inválida".

## Decision
- `cobrancaEmAberto` (`lib/billing.ts`, pure, unit-tested) picks the oldest `OVERDUE`, else the
  `PENDING` with the earliest `dueDate`; `openPayment` uses it (no open charge: the newest, as before).
- `GET /api/billing/fatura`: owner-only through `sessaoDaRota`, no `ativa` (a blocked account must
  reach it), READ-ONLY. It returns the `invoiceUrl` of `openPayment` when that charge is open, else 404.
- `/assinatura` in `past_due` (`carencia` or `atrasado_bloqueado`) with a subscription shows "Pagar a
  fatura em aberto" above the plan list; the plan change stays as it was. The text is the owner's to
  approve.
- Asaas 401 and 403 are our credential: `erroDeCredencialDoAsaas` (`lib/asaas.ts`) turns them into 502
  with "Não conseguimos falar com o meio de pagamento agora. Tente de novo em alguns minutos." and logs
  the detail on the server. Other 4xx keep each route's previous mapping.

## Consequences
The preview `/design/assinatura?estado=atraso` shows the late-payer screen, proven in `sem-login`
(`e2e/telas.design.spec.ts`, route intercepted, never Asaas).
