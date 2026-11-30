# Campanhas JS ceiling raised from 480 to 490 kB

Status: Accepted (owner, 30/11/2026)
Area: performance (B8, `docs/plano-dados-e-estado.md` section 3)

## Context

B8 caps the compressed JS each route loads on a hard load. Campanhas and Nova busca carry the owner's exception of 480 kB (D15, 14/11/2026). On `main` (`72644cf`) Campanhas measured 491,970 bytes: 62 bytes under the ceiling (the round of `bytes / 1024` must stay at or under 480).

Delivery 2 of `docs/plano-agentes-por-campanha.md` (the `/agente` agent list and per-agent form, 30/11/2026) added no code to Campanhas, but the bundler regrouped the shared Radix Menu module into a chunk of its own that Campanhas also loads: 492,700 bytes (481 kB), +730 bytes. Measured by listing every script the page loads in both builds. Moving the "Copiar para..." menu out and loading the agent list on demand did not change it.

The owner, on 30/11/2026: the ceiling is abusive for 1 kB; what decides performance is how the app queries, caches and loads data. "Pode subir."

## Decision

- Campanhas and Nova busca: ceiling 490 kB (`TETO_KB`, `e2e/desempenho.orcamento.spec.ts`; the plan table and `.claude/rules/ui.md` follow).
- The other ceilings are unchanged. The delivery 3 sequence editor still loads on demand (plan section 7), so it does not count against this number.

## Consequences

- About 9 kB of headroom again for Campanhas; a bundler regroup of shared modules no longer stops a delivery that does not touch the route.
- The owner asked for a review of the performance rules against reference software (data access, cache and loading versus bundle size); its findings come before any further change to the budget.
