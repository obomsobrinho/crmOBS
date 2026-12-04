# Security and LGPD batch before paid traffic

Date: 2026-12-04. Status: Accepted (branch `claude/seguranca-lgpd-4e41b1`, owner reviews before merge). Area: agent-ai, data, onboarding, admin, billing.

## Context

Two read-only audits ran on `main` at `a976f68` (owner's vault, `assets/atenda/auditoria-2026-12-04/`: `seguranca.md`, `lgpd-consumidor.md`, filtered in `avaliacao-conselheiro.md`). Nothing gives access to another company's data or to money. The owner approved a small batch before paid traffic starts:

1. The guardrail held money only when written as `R$` or "reais". "50% de desconto", "grátis", "frete grátis", "sem taxa" went out unchecked: the worst incident for a company using the product is the agent promising, in writing, on its WhatsApp, a discount the company does not give.
2. `/auth/confirm` accepted `next=//other.site` (only checked the leading `/`), an open redirect after a valid e-mail link. `/auth/concluir` refused `//` but not `/\`.
3. `/api/fotos/[...path]` checked the tenant and the `fotos` folder but not the file name, then downloaded with service_role. A decoded `%2F..%2F` inside the last segment could leave the tenant folder (not confirmed exploitable).
4. The central's LGPD export CSV wrote cells as they came. A contact name from a stranger's WhatsApp such as `=HYPERLINK(...)` becomes a formula when the owner opens the file in Excel.
5. `whatsapp-media/upload-url` kept any extension (`extOf`), so a member could store an executable in the tenant folder and send it through the company WhatsApp.
6. The checkout did not say that the subscription renews by itself, that the card is charged automatically, or where to cancel (CDC art. 6, III).
7. The screen said the billing e-mail "Recebe a fatura e os recibos", but the payer is created at Asaas with `notificationDisabled: true`: no e-mail is sent (CDC art. 30).
8. No link to Termos and Privacidade once logged in.
9. The Privacy Policy did not say the payer record (name, e-mail, CPF or CNPJ) stays at the payment company after "Apagar de vez".

## Decision

1. Guardrail rule 1b (`firstUngroundedConcession`, `lib/guardrail.ts`): a percentage passes only when the same number with `%` (or "por cento") is in the sources; a concession word passes only when the same family appears in the sources OUTSIDE a negation in the same sentence. Families: `desconto`; `grátis`, `gratuito`, `de graça`, `sem custo` (one family); `frete`/`entrega` + `grátis` within 20 characters (only "frete grátis" grounds it); `sem taxa`, `isento de taxa`. The negation guard exists because the guided preset writes "nunca dar desconto por conta própria" into every persona that picks it; without the guard, that line would authorize any discount. A reply that DENIES a concession without grounding ("não temos desconto") is held too: same safe sentence and help request, which is what the customer would get anyway. Operator guidance counts as a source, as for prices.
2. `caminhoInterno` (`lib/caminho-interno.ts`, pure) is the only check of `next` for both `/auth/confirm` and `/auth/concluir`: refuses `//`, `/\`, any control character or backslash, then resolves against a fixed origin and keeps the path only if the origin did not change (the URL parser strips tabs and newlines before reading, so `/<tab>/x` would become `//x`).
3. `/api/fotos` serves only `caminhoDeFotoValido` (`lib/fotos.ts`): `{tenant}/fotos/{contact id}-{12 hex}.{jpg|png|webp}`, the exact name `lib/fotos-servidor.ts` writes. Checked against production before the change: 37 stored photos, 0 outside the pattern.
4. `celulaCsv` prefixes `'` to a TEXT cell starting with `=`, `+`, `-`, `@`, `＠`, tab or CR (OWASP CSV injection). Numbers stay numbers (`-5` is not a formula and does not come from a stranger).
5. `lib/midia-enviada.ts` is the closed list of extensions the composer may upload, from Meta's "Supported Media Types" table (read 04/12/2026): jpg, jpeg, png, webp, mp4, 3gp, aac, amr, mp3, m4a, ogg, pdf, txt, doc, docx, xls, xlsx, ppt, pptx. The route answers 400 with `RECUSA_DO_TIPO_DE_ARQUIVO`; the composer file input gets the same list as `accept`. The size check is unchanged. Bucket limits stay a dashboard task (values in the delivery report).
6. One line above the subscribe button (`avisoDeRenovacao`, `components/perfil/FormularioDeAssinatura.tsx`, shared by the Perfil and the billing modal): monthly price, renews automatically every month, card charged by itself or a new Pix invoice each month, no lock-in, cancel anytime in Perfil, Plano e pagamento, no fee.
7. The billing e-mail help text now says only what is true: it goes in the payer record and invoices and receipts live in the payment history in the Perfil. Turning Asaas e-mails on is the owner's decision (proposal in the delivery report); nothing changed in `lib/asaas.ts`.
8. `LinksLegais` at the end of the Perfil scroll area (every tab, every role) and on `/definir-senha` (the invited attendant's entry screen), opening in a new tab like the login footer.
9. One sentence in section 6 of the Privacy Policy. `TERMOS_VERSAO` was NOT bumped here: the branch that moves grace from 5 to 7 days bumps it, and the version is set on the day the texts go live.

## Consequences

- Rule 1b can hold a harmless reply that uses a concession word the base does not affirm (for example "o orçamento é sem custo" when the base never says it). That is the price of a written-promise guard; the reply becomes the same "confirmar com o time" handoff.
- A new photo naming scheme must change `NOME_DA_FOTO` in the same commit, or every new photo 404s.
- A new media type for the composer is added to `EXTENSOES_DA_MIDIA_ENVIADA` only from Meta's table.
- Proven by unit tests (`lib/guardrail.test.ts`, `lib/caminho-interno.test.ts`, `lib/fotos.test.ts`, `lib/midia-enviada.test.ts`) and `e2e/central-clientes-conta.design.spec.ts` (CSV). Rule 1b against the real brain is case 13 of `e2e/armadilhas.ia.spec.ts` (paid, `test:e2e:ia`), not run in this delivery.
