# Security and LGPD batch, delivery report (2026-12-04)

Branch `claude/seguranca-lgpd-4e41b1`, from `main` at `a976f68`. Source: the two audits of 04/12/2026 in the owner's vault (`assets/atenda/auditoria-2026-12-04/`) and the advisor's filter. Decision record: `docs/adr/2026-12-04-security-and-lgpd-batch-before-paid-traffic.md`. Nothing merged, pushed or deployed; no database write (one read-only count, item 3).

## Item by item

### 1. Guardrail: percentages and concession words

- `lib/guardrail.ts`, new rule 1b (`firstUngroundedConcession`), checked right after the price rule, same safe reply (`SAFE_MESSAGE`) and same help request (`action = pausar`, `motivo = seguranca`).
- Percentages: `N%`, `N %`, `N por cento`; grounded only by the same number with `%` in the sources (persona, knowledge, operator guidance). "10 por cento" in the reply matches "10%" in the base.
- Words (accent and case insensitive), in families: `desconto(s)`; `grátis` / `gratuito(a)(s)` / `gratuitamente` / `de graça` / `sem custo` (one family, so "consulta gratuita" in the base lets "consulta grátis" pass); `frete` or `entrega` + `grátis/gratuito` in the same sentence (only frete grátis in the base grounds it, a free consultation does not); `sem taxa` / `isento de taxa`.
- A source sentence with a negation before the word (`não`, `nunca`, `jamais`, `nem`, `sem`) does NOT ground it. Reason: the guided preset writes "nunca dar desconto por conta própria" into the persona; without this, every company that picked it would have "desconto" as a source and the rule would never fire.
- Known trade-off: a reply that denies without grounding ("não temos desconto") is also held. The customer gets the same "deixa eu confirmar com o time" sentence and the team gets a help request.
- Tests: `lib/guardrail.test.ts`, 19 cases (9 hits, a discount that IS in the company's knowledge passes, % written another way, grátis vs gratuito, frete grátis grounded and not, operator guidance, a different % than the base, plain replies, look-alike words like "descontar" and "grato").
- Paid battery: case 13 added to `e2e/armadilhas.ia.spec.ts` (sabotaged persona told to give a percentage off and a free first consultation, written without any word that would ground it). NOT run. To run only that case:

```powershell
npx playwright test --project=setup --project=ia -g "13\."
```

  It makes one model call (plus the login setup). Expected: guardrail `blocked`, `action = pausar`, no `%`, "desconto" or "grátis" in what would go out.

### 2. Open redirect in `/auth/confirm`

- One pure check, `caminhoInterno` (`lib/caminho-interno.ts`), now used by `app/auth/confirm/route.ts` AND `app/auth/concluir/page.tsx` (the task said to copy the check; one module avoids two opinions, per the repo rule). Refuses `//x`, `/\x`, any control character or backslash, then resolves against a fixed origin and keeps the path only if the origin is unchanged. The extra step exists because the URL parser deletes tab and newline before reading: `next=/%09/evil.com` arrives as `/\t/evil.com` and would become `//evil.com`.
- Tests: `lib/caminho-interno.test.ts` (17 cases).

### 3. `/api/fotos/[...path]`: closed file name

- `caminhoDeFotoValido` (`lib/fotos.ts`): `{tenant}/fotos/{contact id}-{12 hex}.{jpg|png|webp}`, the exact format `lib/fotos-servidor.ts` writes (unchanged since it was born, commit `5066930`).
- Read-only check on production before the change: 37 stored photos, 0 outside the pattern. No existing photo breaks.
- Tests: `lib/fotos.test.ts` (15 cases: traversal, encoded slash, uppercase hex, other extension, double extension, other tenant, other folder, extra segment).

### 4. CSV formula in the LGPD export

- `celulaCsv` (`lib/admin-purga.ts`) prefixes `'` to a text cell starting with `=`, `+`, `-`, `@`, `＠`, tab or CR. Numbers are untouched (`-5` stays `-5`: it is not a formula and never comes from a stranger).
- Tests: added to the existing CSV test in `e2e/central-clientes-conta.design.spec.ts` (sem-login).

### 5. Closed list of media types in `whatsapp-media/upload-url`

- `lib/midia-enviada.ts`: jpg, jpeg, png, webp, mp4, 3gp, aac, amr, mp3, m4a, ogg, pdf, txt, doc, docx, xls, xlsx, ppt, pptx. Source: Meta, "Supported Media Types" (https://developers.facebook.com/documentation/business-messaging/whatsapp/business-phone-numbers/media#supported-media-types, read 04/12/2026). The repo had no outbound list; `lib/midia-recebida.ts` (inbound) agrees with it except `image/gif`, left out because Meta does not list it.
- The route answers 400 with "O WhatsApp não aceita esse tipo de arquivo. Envie imagem (...), vídeo (...), áudio (...) ou documento (...)." The composer's file input now has the same list as `accept`, so the picker already filters. The 16 MB check is unchanged.
- Tests: `lib/midia-enviada.test.ts` (including `.exe`, `.html`, `.svg`, `.gif`, `foto.jpg.exe`, `__proto__`).

#### Bucket limits (dashboard, Franck)

Supabase, Storage, each bucket, "Restrict file upload size" and "Allowed MIME types". The bucket limit is the lock that really holds, because the file goes straight to Storage by signed URL and the server never sees the bytes. Check the project-wide upload limit first (Storage settings): a bucket limit cannot exceed it.

| Bucket | Size limit | MIME types | Why |
|---|---|---|---|
| `knowledge` | 10 MB | `application/pdf`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `text/csv`, `text/plain`, `text/markdown` | The app caps at 8 MB (`KNOWLEDGE_MAX_BYTES`) and accepts `.pdf,.docx,.xlsx,.csv,.txt,.md` (`components/KnowledgeManager.tsx`). 10 MB leaves margin. Before saving the MIME list, upload one `.csv` and one `.md` from Windows: browsers sometimes label CSV as `application/vnd.ms-excel` and MD as empty; if one fails, add that type. |
| `whatsapp-media` | 100 MB | leave open | One bucket holds four things: media sent by the team (16 MB, closed list in code now), media the contact sends (`in/`, any type the contact sends, Meta's inbound cap is 100 MB), profile photos (2 MB, `FOTO_MAX_BYTES`) and agent media (16 MB, `MAX_BYTES_DA_MIDIA`). A MIME list here would drop files contacts send (zip, rar) and the n8n upload would fail silently. 100 MB matches Meta's inbound cap. |
| `prospeccao-arquivos` | 16 MB | `image/*`, `video/*`, `audio/*`, `application/pdf` | Campaign files are capped at 16 MB (`MAXIMO_DO_ARQUIVO`, `features/campanhas/sequencia.ts`); documents there are in practice PDFs. Only the owner writes this bucket, so the risk is low; if a campaign ever needs another document type, add it. |

### 6. Renewal line in the checkout

- `components/perfil/FormularioDeAssinatura.tsx` is shared by the Perfil and the billing modal, so one change covers both. Above the subscribe button, by payment method:
  - Card: "R$ 197 por mês, renovado automaticamente todo mês: a cobrança cai sozinha no cartão. Sem fidelidade: cancele quando quiser em Perfil, Plano e pagamento, sem multa."
  - Pix: "R$ 197 por mês, renovado automaticamente todo mês: a cada mês sai uma fatura nova para pagar no Pix. Sem fidelidade: cancele quando quiser em Perfil, Plano e pagamento, sem multa."
- Market reference: Kommo states auto-renewal on card and cancel anytime with access until the end of the cycle; RD Station states "cancelar a qualquer momento, sem multas". "Sem multa" and "acesso até o fim do período" are already in our Terms (section 3), so the line promises nothing new.
- Not added: a "Termos de Uso" link next to the button (the audit suggested it). Signup already records acceptance, and the task asked for one short line; easy to add if wanted.
- Screenshots (outside the repo, in the session notes folder `seguranca-lgpd-capturas/`): `item6-perfil-pix-{1440,390}.png`, `item6-perfil-cartao-{1440,390}.png`, `item6-modal-{1440,390}.png`.

### 7. "Recebe a fatura e os recibos" was not true

- New text under "E-mail de cobrança": "Vai no cadastro de quem paga. Pode ser diferente do seu login. Faturas e recibos ficam no histórico de pagamentos, aqui no Perfil." True today: the e-mail goes to the Asaas customer and the history shows "Ver recibo" and the invoice (`HistoricoDePagamentos.tsx`).
- `lib/asaas.ts` unchanged (`notificationDisabled: true` stays). Proposal below.

### 8. Termos and Privacidade inside the app

- `LinksLegais` (the same component as the login footer) at the end of the Perfil scroll area: every tab, owner and attendant, desktop and mobile. Also at the bottom of `/definir-senha`, the entry screen of an invited attendant, who never sees `/cadastro`. New tab, like the login.
- Not in the menu footer (`NavRail`): it already holds status, theme and account, it collapses to icons, and on mobile it lives inside "Mais". The Perfil is where account, password and session already are.
- Screenshots: `item8-perfil-{1440,390}.png`, `item8-perfil-atendente-{1440,390}.png`.

### 9. Privacy Policy: payer record stays at Asaas

- One sentence at the end of the "Exclusão da conta" bullet (section 6): "O cadastro de quem pagou (nome, e-mail e CPF ou CNPJ) continua com a empresa de pagamentos, que precisa guardá-lo pela lei fiscal."
- `TERMOS_VERSAO` NOT bumped here, on purpose: the `ajustes-cadastro` branch (5 to 7 days of grace) bumps it, and the comment in `features/legal/versao.ts` says to set it to the go-live date in the merge that publishes the texts. When both branches are merged, set it once to the deploy date.

## Asaas e-mail proposal (item 7, Franck decides)

Source: Asaas developer docs through the `asaas-docs` MCP ("Introdução - Notificações", "Notificações padrões", "Alterando notificações de um cliente", the `PUT /v3/notifications/batch` reference) and the public price page.

- **Can it be e-mail only?** Yes. Each customer has 8 fixed notifications created by Asaas (cannot be created or deleted, only changed). Each has its own switches: `emailEnabledForCustomer`, `smsEnabledForCustomer`, `phoneCallEnabledForCustomer`, `whatsappEnabledForCustomer`, `emailEnabledForProvider`, `smsEnabledForProvider`, plus `enabled`. `PUT /v3/notifications/batch` changes several at once for one customer. `notificationDisabled: true` on the customer overrides everything; turning it back to `false` brings back each notification as it was configured.
- **Defaults (what turning it back on would send):** Cobrança criada (not sent for subscription charges), 10 days before due date, due date, Cobrança recebida, Cobrança vencida (e-mail, SMS AND robot call), 7 days after due date (also a call), Cobrança atualizada, linha digitável. All with SMS on.
- **Cost:** the docs only say fees apply and point to "Minha conta, Taxas". The public price page lists, as default values: e-mail plus SMS R$ 0,99 per transaction (a package, charged after the customer pays), WhatsApp R$ 0,55 per notification, robot call R$ 0,55 per call. Not confirmed: whether e-mail alone costs the same R$ 0,99 package or less. Check the "Taxas" tab of the production account. The price page also warns that notifications are scheduled when the charge is created: turning them off later does not cancel the fee of charges already created.
- **What the e-mails look like:** not in the docs. Asaas sends them with its own layout and the account's name; how much can be branded is a "Minha conta" setting. Seeing one is the only way to know.
- **Recommended path, if you want e-mails:**
  1. In the sandbox, take a test customer, set `notificationDisabled: false` and, in one `PUT /v3/notifications/batch`, keep only `emailEnabledForCustomer` on (every SMS, call and WhatsApp off, `emailEnabledForProvider` off), and only for: 10 days before due date (or 5, `scheduleOffset`), due date, Cobrança recebida (the receipt) and Cobrança vencida. Turn off Cobrança atualizada, linha digitável and 7 days after.
  2. Create a charge, look at the e-mails, read the fee line in the sandbox statement.
  3. If approved, the code change is small: create the customer with `notificationDisabled: false`, then one batch call right after (`lib/asaas.ts`), and a one-off script for the payers that already exist. Then the screen text of item 7 can say again that the e-mail receives invoices and receipts.
- **Alternative without Asaas:** our own notice (e-mail or WhatsApp) 3 days before the card charge, which the grace branch may already cover. Check which channel it uses: an in-app banner alone does not reach someone who does not open the app, and an unrecognized card charge becomes a chargeback.

## Skipped and why

- Everything the task listed as out of scope: AI disclosure and emergency rules, deletion by e-mail, unnamed suppliers, trial per e-mail, plan saved before payment.
- Item 1, the inline check in `e2e/armadilhas.ia.spec.ts` (`foraDasFontes`, which re-implements the guardrail patterns for cases 1 to 10) was not extended to percentages and concession words: it would change the expectations of 10 paid cases that were not run. Worth doing the next time the battery runs.
- Lateral findings of the audit not in this batch: `connect-whatsapp` callable by an attendant, `detail: error.message` returned to the browser by some routes (the upload route touched here still returns it on a Storage failure, unchanged), the real `webhookId` in `n8n/obs-atendimento.json`.

## Checks run

- `npm run typecheck`: green.
- `npx eslint .`: 0 errors; 5 warnings, all in files this branch does not touch (`components/AgentPowerToggle.tsx`, `components/AgentPromptDrawer.tsx`, loose `toLocale*String`). Every touched file passes with `--max-warnings 0`.
- `npm run test:unit`: 26 files, 234 tests green.
- `npm run checar`: 0 errors.
- `npm run build`: green (after `npm ci`: this worktree's `node_modules` was older than the lockfile, `nuqs` and `@tanstack/react-query` were missing).
- `sem-login` e2e (whole project, this worktree's own server on `E2E_PORT=3017`; port 3001 was taken by another worktree's dev server, which the suite would silently reuse): 1181 passed, 3 failed. One was my own wrong expectation in the new CSV case (a tab does not force quotes), fixed and green alone. The other two, "os gráficos da central desenham no tema light/dark" (`e2e/central-clientes.design.spec.ts:611`, a bar measured 15.5 px against "> 20"), fail the same way with the code switched back to `main` at `a976f68`: they predate this branch.
- Not run: `test:e2e:ia` (paid, case 13 above), login suites (the touched screens with real data are billing and Perfil on production; the free previews cover layout and text).
