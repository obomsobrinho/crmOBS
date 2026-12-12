# Agent core: the app sends to WhatsApp, not n8n

Status: Accepted (spec 4.2 and 10.3, owner 11/12/2026); built 12/12/2026, not in production yet
Area: agent-ai, n8n

## Context

Today n8n splits the reply, sends each part through Evolution and records one row. A send with no answer is invisible, and nothing stops the second part when a person takes over.

## Decision

- For a company in `real`, n8n is only the pipe: it hands the message to `/api/nucleo/entrada` and nothing else.
- The sender (`features/nucleo/server/enviar.ts`) takes one part at a time per conversation from `nucleo_saida`, checks again before EACH part (person, agent off, new message before the first part), and records `chat_messages` when Evolution accepts.
- Three outcomes: accepted, refused (10 s, 1 min, 5 min, then the company is told), unknown. An unknown send is looked for in WhatsApp and NEVER repeated (D24).
- The holding reply "Recebi sua mensagem, já te respondo por aqui." does not exist in `real`: an outside failure waits and retries, and a help request opens at the third failure.

## Consequences

- The app holds the send, so a test phone (DDD 00) is skipped in code, like the n8n "Telefone real?" guard.
- The old engine is untouched for companies not in `real`.
