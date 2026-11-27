# The automatic exit line leaves the owner's campaigns

Status: Accepted (owner, 27/11/2026); takes effect with delivery 3 of `docs/plano-agentes-por-campanha.md`. Supersedes the exit line part of `docs/adr/2026-10-29-owner-prospecting-campaigns.md` (D4) and of `docs/adr/2026-11-11-campaign-lock-phrases-clean-names-and-sent-text.md`.
Area: admin, product

## Context

Since 29/10/2026 every campaign message ends with a line appended by code (`LINHA_DE_SAIDA`, `features/campanhas/regras.ts`, applied by `textoParaLead`), which the owner cannot remove by editing the variant. Its text became "Se não fizer sentido pra vocês, é só me avisar que eu não mando mais." on 11/11/2026, when removing it was considered and rejected: without a written exit people press Report/Block, and reports are what most often bans a number on the unofficial API.

On 27/11/2026, while designing campaigns as sequences of texts and files (`docs/plano-agentes-por-campanha.md`), the owner saw the line glued to the last part of his sequence and decided: "não precisa disso, pode remover isso! nem automático eu quero, se eu quiser adiciono ali no texto".

## Decision

- `textoParaLead` stops appending `LINHA_DE_SAIDA`; the constant goes away. A campaign sends exactly the parts the owner wrote. An exit, when wanted, is written by him in the sequence.
- Unchanged: stop detection. A reply with `FRASES_DE_PARADA` or SAIR sets `parou_em`, and that lead never enters a campaign again (`prospeccao_leads_do_filtro`, `reivindicar_envio`).
- Scope: the owner's campaigns only. Tenant active messaging (reminders, birthdays, future Follow-up) keeps its "responda SAIR" exit (`CLAUDE.md`).

## Consequences

- The risk recorded on 11/11/2026 (more Report/Block without a written exit) is now the owner's choice per campaign.
- Delivery 3 updates in the same commit: `features/campanhas/regras.ts`, the cron, `e2e/campanhas-lib.design.spec.ts` and `e2e/campanhas.design.spec.ts` (they assert the line), the `.claude/rules/admin.md` lines that cite `LINHA_DE_SAIDA` (cron and message builder), and the campaign exception in `CLAUDE.md` (Active messaging).
- Texts already sent keep the line in `prospeccao_campanha_leads.texto`; nothing is rewritten.
