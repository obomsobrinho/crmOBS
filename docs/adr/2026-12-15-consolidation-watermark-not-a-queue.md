# The consolidation job is a watermark, not a queue

Status: Accepted (spec 5.7, 8.4; phase 3 plan TD1 to TD5, TD7, TD19, TD20); built 15/12/2026 in `nucleo/fase-3`, not applied in production
Area: agent-ai, data

## Context

After every reply, one model call consolidates what is new (spec 8.4). A queue table would need its own enqueue, claim and loss cases; a failure there must never delay or block the reply.

## Decision

- `nucleo_conversas.consolidada_ate` (bigint id of the last `chat_messages` row already consolidated) is the only state. A conversation is due when newer rows exist, the phone has been quiet for 60 s, no event or outbox part is pending, no lease is held and the last attempt backoff is over (`nucleo_consolidacoes_devidas`, TD2).
- The worker runs due consolidations last, at most 3 per call, only with at least 30 s of the call left (TD3). Replies never wait behind a memory write.
- One strict-JSON model call per job (TD4): new memories (each may replace one existing id), pending opened, pending resolved, summary or null. No tools. Bounded output (800 completion tokens) and input (newest 60 messages, 1,000 characters each, masked before the call, TD7).
- Filler since the watermark (under 20 customer characters) advances the watermark with no call (TD5).
- Every job writes one `nucleo_consolidacoes` row (state, tokens, cost, ms, error, mode, attempts, next attempt). Retry: 3 attempts, backoff 1, 10, 60 minutes, then `desistiu` with the watermark unmoved; the next customer message starts a fresh job (TD19, TD20).
- Writing is ONE transaction (`nucleo_consolidar_gravar`), idempotent by `(client_id, phone, ate_mensagem_id)`; ids the model returns are revalidated against the same company and phone inside it (TD9). A worker killed mid-job leaves nothing half written: the watermark either moved with everything or not at all.

## Consequences

- Nothing to enqueue means nothing lost; a failed call retries for free.
- The central panel can show consolidation failures per conversation (T3-25); the customer never sees anything.
- A contact with a long unconsolidated history is consolidated from its last 60 messages only; older text stays reachable by the old-conversation search (business row 9 recommendation).
