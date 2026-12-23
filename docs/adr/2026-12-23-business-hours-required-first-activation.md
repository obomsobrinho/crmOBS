# Business hours are mandatory for the first activation
- Date: 2026-12-23
- Status: Accepted (H5 and D18 of `docs/plano-core-agente-v6.md`)
- Area: onboarding

## Context
Reminders, the AI coming back after 10 minutes, the daily list and an expired slot all wait for business hours. Without
hours the core stays silent in each of them. The wizard brings a suggestion that nobody may have looked at.

## Decision
- `publishBlockers` gained `hasHours`, decided by `horarioCadastrado` (`lib/horarios.ts`): the unchecked suggestion does
  not count, and neither does a week with every day closed.
- Enforced by `PUT /api/clients/[id]/publish` on the first activation only. The hours are read there with a query of
  their own, because `getMyClient` never carries `agent_config`.
- In the wizard the button stays disabled with the reason written (`razao-horario`), next to the review, where
  "Conferir" opens the hours without leaving the step.

## Consequences
A company already on is not affected, not even when it turns the agent off and on. Both companies of today have hours.
