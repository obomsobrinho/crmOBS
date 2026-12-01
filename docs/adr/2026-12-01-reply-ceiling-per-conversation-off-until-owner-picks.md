# Ceiling of agent replies per conversation in a rolling hour: built, off until the owner picks the number

Status: Accepted, 30 per hour (owner, 01/12/2026: a loose net, the AI recognizes the bot; branch `claude/agente-solido`)
Area: agent-ai

## Context

Sanglard (13/11/2026): Tony and an office bot exchanged four turns. A ceiling of agent replies per conversation in a rolling hour stops a loop that the bot lock did not catch. fazer.ai uses 60 per hour. The owner asked for the production distribution and a suggestion, not a number picked by the agent.

## Decision

- `TETO_DE_RESPOSTAS_POR_HORA` (`lib/teto-de-respostas.ts`) is 30 (null turns it off and reads nothing). The turn counts the AI replies of the conversation in the last hour (HEAD count on `chat_messages`, the `respostaDaIa` rule of `lib/mensagem.ts` repeated in the filter), and at the ceiling does not call the model, opens ONE help request (only if none is open) with the count in the summary and the usual notice, and records `silenced = teto_por_hora` and `diagnostics.tetoDeRespostas`. Never in `dryRun` nor in a retomada.

## Evidence

Production, 01/12/2026, read only (`agent_turns`, real turns that sent a reply, DDD 00 excluded), maximum replies of one conversation inside any rolling hour: 60 conversations at 1, 10 at 2, 4 at 3, 4 at 4, 1 at 6, 1 at 8, 1 at 10. The three above 4 are real people of a law office (many audios); the bot of Sanglard reached 4. A ceiling cannot separate the bot from people by count (people reach 10), so it is a loop guard: the suggestion in the report is 15.
