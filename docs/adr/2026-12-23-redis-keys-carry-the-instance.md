# The Redis keys of the attendance flow carry the instance
- Date: 2026-12-23
- Status: Accepted (H2 of `docs/plano-core-agente-v6.md`)
- Area: n8n

## Context
The seven Redis keys of `OBS Atendimento` were made of the phone alone (`msgs:`, `lockcount:`, `chegou:`, `pronto:`,
`ultima:`) or of the message id alone (`dedupe:`). One person writing to two companies inside the grouping time had both
messages joined into one turn, answered by one company. When one company writes to another, both instances may receive
the same WhatsApp id, and the second delivery was dropped as a repeat.

## Decision
- Every key carries `Dados.instance` first: `msgs:{instance}:{phone}`, `dedupe:{instance}:{messageId}`. One instance per
  company, and it is known before the company is read from the database.
- An empty `messageId` still passes (`Primeira entrega?`).
- The flow with the agent core branches is what runs, so `n8n/proposto/` is gone and `n8n/obs-atendimento.json` is the
  export of the published graph (93 nodes).

## Evidence
- 13 nodes changed at 04h41 UTC, no execution running. Published graph read back.
- The same message sent twice through the real webhook with a DDD 00 phone: one event recorded, the second execution
  stopped at the dedupe. The test rows were removed.
- Not exercised with a second company: writing test data in the other tenant is not allowed.

## Consequences
A company in `real` uses only the dedupe key; the grouping of the core is per company in Postgres. The others matter to
companies still on the old engine.
