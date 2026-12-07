# Tests prove the risk, CI runs the rest

Status: Accepted (owner, 07/12/2026). Supersedes the per-delivery part of `2026-12-01-tests-per-delivery-touched-area.md`.
Area: testing

## Context

On 07/12/2026 an agent ran the whole `sem-login` (1,190 cases) locally four times to deliver a phone mask, while `.github/workflows/checagens.yml` already runs typecheck, lint, unit, `checar`, build and the whole `sem-login` on every push. Three of those runs only re-read an unreadable report. None of them proved what mattered: that the saved number is the one the real WhatsApp account has. The owner: "it makes no sense to test something that was not even touched"; the CI was configured precisely so this would not happen.

## Decision

Per delivery, in this order:

1. Write the risk in one sentence: what breaks in the real world.
2. A bug first gets a test that reproduces the failure and fails (red); then the fix, the same test green.
3. The REAL proof comes before any suite: the real path with the real service (Evolution, Asaas, the database) and a controlled target (the owner's personal number, a test account, the OBS tenant), checking the end result (stored in the right format, message delivered). Never a real customer; say what was not proven.
4. Then only the tests the change touches (`npx vitest run --changed origin/main`, `npx playwright test --only-changed=origin/main --project=sem-login`) plus one neighbour that fits the risk. With login, only the specs of the touched area, as before. The whole `sem-login` and the whole unit suite are never run locally: CI runs both on every push. A report that cannot be read is fixed (reporter, file, path), never rerun blindly.
5. After the push, read the CI result for that commit; with no way to read it, say so in the report.
6. The report starts with the real proof (what, which target, result). "Suite passed" is not proof.

Unchanged: the paid batteries keep their triggers (`test:e2e:ia` for the prompt base, the guardrail or the model; `test:e2e:n8n` before asking the owner to test an attendance change), the full login suite stays out of routine and outside attendance hours, and a campaign or agent change is closed by the owner's real test on WhatsApp.

## Consequences

- A delivery stops costing a 6 to 13 minute suite that proves nothing about the risk; the cost moves to a real proof that does.
- A regression in an untouched area is caught by CI on push, not before it; the push is still the first place the whole suite runs.
- A real proof can write to a real account (the controlled target), so it is announced and limited to the owner's own number or test account.
