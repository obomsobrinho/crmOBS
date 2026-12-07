# Tests per delivery: the touched area, then the owner's real test

Status: Accepted (owner, 01/12/2026); the per-delivery part is superseded by `2026-12-07-tests-prove-the-risk-ci-runs-the-rest.md` (the whole no-login suite is no longer run locally, CI runs it). Narrows `docs/adr/2026-08-27-run-both-e2e-suites-before-closing-a-step.md`.
Area: testing

## Context

Every delivery closed with the whole no-login suite (about 1,100 cases, 5 minutes), the whole login suite (real production database, only outside attendance hours, on 13/11 it took Supabase to p90 9.8 s) and, often, paid AI batteries. Asked whether this is what the market does, the answer was no: the usual practice is cheap checks on every push automatically, the logged and database suites only for the touched area and against a test database, the full suite nightly, and paid model evaluations only when the prompt, the model or the guardrail change. The owner agreed with all of it except a separate Supabase test project, which he does not want for now. For him the test that matters is direct: create the campaign, send it to WhatsApp, see the replies and that everything went out right.

## Decision

- Per delivery: types, lint, unit, build, the performance budget, the whole no-login suite and, with login, ONLY the specs of the touched area (`fechar-entrega`).
- The full login suite is not routine. When it runs, it runs outside attendance hours (it writes to production).
- Paid batteries keep their triggers: `test:e2e:ia` for the prompt base, the guardrail or the model; `test:e2e:n8n` before asking the owner to test an attendance change.
- A campaign or agent change is closed by the owner's real test on WhatsApp.
- The cheap checks move to GitHub, automatic on every push (to be built). No Supabase test project for now (owner).

## Consequences

- A delivery stops costing a night run. A regression in an area nobody touched is caught later (the case of 2026-08-27: renamed panel headers broke logged tests for six days); the automatic checks on push and the owner's real test are the net.
- The rule of `data.md` (load tests and synthetic tenants only on a test project) stays: without that project, scale tests simply do not run.
