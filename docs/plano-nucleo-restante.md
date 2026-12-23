# Agent core: what was left of the spec, and how it lands

Status: executed on 2026-12-23; section 6 waits on the owner. The owner asked for this spec and for its execution overnight, production included.
Parent: `docs/plano-core-agente-v6.md` (sections 13, 15, 19). State: `docs/nucleo-progresso.md`.

## 1. What this round delivers

| # | Item | Spec | Goes live how |
|---|---|---|---|
| R1 | Business hours required for the first activation | H5, D18 | Deploy |
| R2 | n8n grouping and dedupe keys carry the instance | H2 | n8n edit, `validateOnly` first |
| R3 | One retry inside the turn when the provider fails; alerts to the owner | 15.1 (retry only), 15.2 | Migration, then deploy |
| R4 | Knowledge: split by subject, whole small base, search by meaning and word, atomic replacement | 13 | Migration and deploy, new reading OFF per company until the paid regression passes |

## 2. R1, business hours

- `publishBlockers` gains `hasHours`. The rule is `horarioCadastrado` (`lib/horarios.ts`): a suggestion nobody checked does not count.
- Only the FIRST activation, like the other mandatory fields. Companies already on are not touched (both have hours).
- The wizard keeps "Ativar o agente" disabled and says why, next to the review.
- Done: the route answers 409 without hours, the button follows the same rule, tests of both.

## 3. R2, n8n keys

- Every Redis key of "OBS Atendimento" goes from `x:{phone}` to `x:{instance}:{phone}`. One instance per company, and `Dados.instance` exists from the first node, before the company is read.
- `dedupe:{messageId}` too: when one company writes to another, both instances may receive the same WhatsApp id, and the second one would be dropped. An empty `messageId` still passes (the OR of `Primeira entrega?`).
- Not changed: `n8n_chat_histories`, which nothing reads any more.
- Done: published graph read back, export in `n8n/`, one message through the real webhook with a DDD 00 phone.
- Back: the same edit with the old keys. The execution before the edit must be finished (keys live 120 s).

## 4. R3, provider failures and alerts

- **Retry**: a network failure, timeout, 429 or 5xx of the model gets ONE more call in the same turn, only if the time of the message (45 s) still allows it. A refusal by content or a wrong format does not. After that the queue of phase 1 takes over (growing waits, request to the team at the third failure).
- **Alerts** (15.2), to `destinosDoDono`, checked by the 5 minute cron, each one at most once per hour (claimed in SQL before sending, released if every send fails):
  - oldest message waiting more than 5 minutes past its time;
  - more than 20% of the executions failing in 15 minutes, with at least 3 failures (with this volume one failure alone would be 100%);
  - more than 5 sends with an unknown result in one hour.
- Only companies in `real` count. Test phones (DDD 00) do not.
- The backup vendor and the circuit breaker stay out: see section 6.

## 5. R4, knowledge

- **Ingestion** (every company, new uploads): split by heading and paragraph, and each chunk starts with the document and its subject. A document over the limit is refused with a clear message instead of cut in silence. The chunks are replaced in one transaction: if anything fails the old ones stay.
- **Reading** (core only, `clients.nucleo_conhecimento_novo`, default false):
  - small base (up to 6,000 tokens, estimated at 4 characters each): the documents this agent may use go whole in the stable prefix, no search;
  - bigger base: meaning (vector) and word (Portuguese full text, no accents) run together, joined by reciprocal rank fusion, best 5;
  - with the embedding down, words only.
- **Contradiction** (D8): the model is told to answer the rest, not that point, and to call a person.
- Measure: right document chunk among the 5 for the approved OBS questions, before and after. It costs only embeddings.
- **Why it stays off**: it changes what the model reads in every reply of OBS, and rule 12 of section 21 asks for the regression set before any change of the agent goes up. That set is paid and needs the owner's cap.

## 6. What does not land without the owner

| Item | What is missing |
|---|---|
| Privacy paragraph | He reads and approves the text (`docs/adr/2026-12-15-delete-one-contact.md`). It is a legal text of the company |
| Backup vendor (15.1) | Vendor chosen, account and key created by him |
| Giovanna in `real` (phase 6) | The privacy text, her WhatsApp connected again, his word |
| New knowledge ON for OBS | A cap for the paid regression |
| Current engine against the core on the same new phrases | A cap |
| Judge at 90 percent | A cap |
| Removing the old engine (phase 7) | Every company on the core, his word |
