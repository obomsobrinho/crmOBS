# The fixed "não entendi" phrase never goes out in a campaign conversation

Status: Accepted (owner, "agente sólido B", 30/11/2026; built 01/12/2026, branch `claude/agente-solido`)
Area: agent-ai

## Context

The base prompt tells the agent to answer a confusing message with "Não consegui entender direito, pode repetir?" (`### CASOS LIMITE`, `lib/agent-prompt.ts`). In the Lajinha campaign (12/11/2026) Tony sent it to bots that the lock did not catch (the origin read was broken). With the origin known, the lock (`lib/resposta-automatica.ts`) silences a bot before the model; whatever passes the lock reaches the model, and the phrase is the model's answer to an automatic message.

## Decision

- In a campaign conversation (origin known, not a retomada, guardrail not blocking), a reply in which any message belongs to the phrase family (`ehFraseDeNaoEntendi`: "não consegui entender", "não entendi", "pode repetir", without accents or case) is SILENCED: nothing goes out, no request, no card, `silenced = frase_fixa_campanha`, `diagnostics.fraseFixaEmCampanha`. The tokens were spent and count in the month.
- Outside campaigns nothing changes.

## Consequences

- A real person in a campaign whose message the agent did not understand (an audio that could not be transcribed, for example) gets no answer on that turn. Seen in the re-run of the 19 real cases: Belizário (a person, wrong number, audio) is now silent. The owner decides if that is acceptable (report of 01/12/2026).

## Evidence

- Re-run of the 19 real Lajinha cases (01/12/2026, `scripts/ensaio-do-prompt.mjs`, real model, dryRun) in the report: with the real timings the lock silences the bots; with the bots moved 10 minutes later (past the first-reply window) the model, now seeing the ORIGEM section, pitches instead of using the phrase.
- `e2e/falhas-do-turno.design.spec.ts`: the real `processTurn` silences the phrase in a campaign and lets it out outside one.
