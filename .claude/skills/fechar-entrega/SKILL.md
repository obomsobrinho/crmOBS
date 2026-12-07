---
name: fechar-entrega
description: Close a delivery in this CRM: the risk in one sentence, the real proof first, then only the tests the change touches; CI runs the rest on push. Use whenever a step is being closed, code is about to be committed or the user says a delivery is done.
---

# Close a delivery

**GitHub already runs the cheap checks on every push and pull request** (`.github/workflows/checagens.yml`):
`npm run typecheck`, `npx eslint .`, `npm run test:unit`, `npm run checar`, `npm run build` and the WHOLE
`sem-login`, with fake variables and nothing that touches the database, Evolution, n8n or a paid model.
So locally you never run the whole `sem-login` nor the whole unit suite (owner, 07/12/2026: "it makes no
sense to test something that was not even touched"). Decision and reasons:
`docs/adr/2026-12-07-tests-prove-the-risk-ci-runs-the-rest.md`.

## The order

1. **Write the risk in one sentence**: what breaks in the real world if this is wrong.
2. **Bug fix**: first a test that reproduces the failure and fails (red), then the fix, the same test green.
3. **The real proof, before any suite**: exercise the real path with the real service (Evolution, Asaas, the
   database) and a CONTROLLED target (the owner's personal number, a test account, the OBS tenant), and check
   the end result: stored in the right format, message delivered, charge created. Never a real customer. If a
   real proof would send a message or write where it must not, say what you did NOT prove.
4. **Then only the tests the change touches**, plus one neighbour that makes sense for that risk:
   ```bash
   npx vitest run --changed origin/main
   ```
   ```bash
   npx playwright test --only-changed=origin/main --project=sem-login
   ```
   With login (`--project=logado`, `logado-serial`, `atendente`) only the specs of the touched area, as before
   (they write to production; outside attendance hours when heavy). One serial spec runs alone with
   `--no-deps` and the session of `e2e/.auth/dono.json`.
5. **Types, lint and build** are in CI; run `npm run typecheck` or `npx eslint <files>` locally only when you
   want the error before the push. Run `npm run build` locally only when the change can break it (routes,
   config, imports across the server/browser line), and `npm run test:orcamento` (performance budget, after
   the build, own `next start` on 3005, the owner's session) only when the change touches a migrated route or
   the base layer.
6. **After the push, read the CI result for that commit** (`gh run list --branch main --limit 3`, then
   `gh run view <id>`). If you cannot read it, say so in the report; do not run the suite locally instead. If a
   report cannot be read, fix the reading (reporter, file, path), never rerun blindly.
7. **The report starts with the real proof**: what was proven, with which target, the result. "Suite passed"
   is not proof.

## Paid batteries (triggers unchanged)

**`npm run test:e2e:ia` is NOT part of this.** 12 paid calls to the real brain per run; say the cost first.
Run it when:

1. The **base text** changed: `buildBaseTail` or `buildPersona` in `lib/agent-prompt.ts` (it reaches every
   tenant on the next message, the persona is assembled on read).
2. The **guardrail rule** changed (`lib/guardrail.ts`).
3. The **model** changed (`OPENAI_AGENT_MODEL`) or the prompt assembly in `lib/agent.ts`.

Also before a release and on every model change, as a baseline. Touching `lib/agent-turn.ts` is NOT a reason
by itself: the battery sends a FIXED configuration in the body and never goes through the code that assembles
the persona from the tenant.

`npm run test:e2e:n8n` runs before asking the owner to test an attendance change. A campaign or agent change is
closed by the owner's real test on WhatsApp.

## Before the commit

- `git status` clean of untracked files: temporary files and debug reports go to the session scratchpad,
  never the repo root.
- Test writes only on the OBS tenant (17/09/2026). The tenant with 7 contacts serves real people and never
  receives a test write. Credentials in `.env.e2e.local`: `E2E_EMAIL`, `E2E_PASSWORD`,
  `E2E_ATTENDANT_EMAIL`, `E2E_ATTENDANT_PASSWORD`.
- Commit message in the repo style (`git log -8` shows the tone: the why, what changed, how it was proven).
  **Never an em dash or en dash** in it. No AI footer unless the owner asks.
- If the delivery closed an item of the "Plano da demo", mark it in the table of `docs/proximos-passos.md` and
  update sections 3 and 4 of `docs/handoff.md`.
