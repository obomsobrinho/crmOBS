# One retry inside the turn, and alerts to the owner
- Date: 2026-12-23
- Status: Accepted (15.1 and 15.2 of `docs/plano-core-agente-v6.md`)
- Area: agent-ai

## Context
- A short failure of the provider sent the message to the queue: at least 10 seconds more for the customer.
- `classeDaFalha` recognised a provider failure by `name === "AgentError"`, but the class never set its name, so a real
  outage was treated as our own bug: four attempts in under three minutes and the message was given up, instead of the
  30 minutes the owner decided (F5). The tests did not see it because they threw a look-alike with the name written by hand.
- Nobody told the owner when the attendance stopped.

## Decision
- `AgentError` has its name and `passageira` (network, timeout, 429, 5xx). The core tries such a call once more in the
  same message, only with at least 5 seconds of the 45 left; then the queue takes over. A refusal or a wrong format is
  not repeated. The current engine is unchanged.
- Three alerts, measured by the 5 minute cron call before it empties the queue: message waiting over 5 minutes; over
  20 percent of failures in 15 minutes, with at least 3; over 5 sends with no known result in one hour.
- Claimed in SQL before sending, once per hour each, released when no destination received it.
- The minimum of 3 failures is ours: with a handful of messages one failure is already over 20 percent.

## Consequences
- With the app itself down there is no alert: the one who measures is the app.
- The backup vendor and the circuit breaker wait for the owner to choose the vendor and create the key.

## Addendum, same day: the empty answer
- With `gpt-6-luna` the provider sometimes answers 200 with no text and no tool: 1 of 37 production rounds and 1 of 24
  rehearsals after the switch. It was not `passageira`, so the message waited for the queue (40 s instead of 27).
- `AgentError.vazia` marks it, and `valeRepetirNoTurno` gives it the same single retry inside the turn. The queue's
  judgement (`falhaPassageira`, `classeDaFalha`) is unchanged. The error text now carries `finish_reason`.
