# Proposed flows (not in production)

`obs-atendimento.json` here is the production flow of commit `f60b8b5` plus the agent core nodes
(docs/plano-core-agente-v6.md, 4.4 and 18). The files in `n8n/` stay the mirror of production.

What changes, by `clients.nucleo_modo`:

- `desligado` (or the column not there yet): nothing changes.
- `observa`: a copy of each message goes to `/api/nucleo/entrada` after the flow saved it. No retry,
  the flow goes on if it fails.
- `real`: right after the Redis dedupe the message goes only to the core (3 tries, then a notice to the
  group). Media goes up by the existing signed upload and a second call hands over its path.

Before importing: apply the two `20261212*` migrations and deploy the app. Not validated inside n8n:
import as a new inactive workflow first, check that it validates and compare the credentials, then ask
the owner before replacing the live one. Secrets are placeholders, as in the rest of `n8n/`.
