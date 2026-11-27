# Agent as an entity: several agents per company, the default keeps its prompt in `clients`

Status: Accepted (delivery 1 of `docs/plano-agentes-por-campanha.md`, 27/11/2026, branch `claude/agentes-por-campanha`, not merged yet)
Area: agent-ai, data

## Context

Until now a company had exactly one agent: the live prompt lives in `clients` (`persona`, `agent_config`, `prompt_mode`, `regras_salvas`), the switch in `clients.agent_enabled` and `agent_published_at`, the history in `agent_publications`. The owner wants several agents on the same number (Tony sells the Atenda, another agent sells websites to chalets), each with its own prompt and switch, and a campaign choosing which one answers its replies (26/11/2026).

DeskcommCRM (MIT, read on 26/11/2026) models the agent as a table (`ai_agents` with immutable published versions in `ai_agent_versions`, `paused_at`, duplicate as draft). Moving our default agent into a new table would touch every route that reads or writes the prompt today: `agent-config` (PUT), `agent-rules`, `publish`, the montagem, the bench, the central and `processTurn`, and it would risk the one thing the owner asked not to break: Tony's assembled prompt, byte for byte. No test pins that prompt today.

## Decision

- New table `agentes`, one row per agent of a company. Every company gets one row with `padrao = true`, created by the migration for existing companies and by `provision_tenant` for new ones.
- **The default row has no prompt columns** (check: `persona`, `agent_config`, `prompt_mode` null when `padrao`). Its prompt, saved rules and switch stay in `clients`, read by the code of today. Extra agents keep prompt, saved rules, `ativo`, `publicado_em` and `pode_agendar` in their own row.
- Both shapes compile through the same `compilarDoTenant` (`lib/agent-prompt.ts`), which already takes an agent-shaped row. `compilePersona` stays the single dispatch.
- The default gains only an id, so campaigns, access lists (documents, media), `agent_turns`, `handoffs` and `agent_publications` can point to any agent uniformly.
- Name of the default: `agent_config.agentName` when present, else "Agente padrão". Never invented.
- Each agent has its own switch (owner, D8): `clients.agent_enabled` for the default, `agentes.ativo` for an extra. `clients.agent_published_at` (company montagem done) is still required for any agent to attend.
- Saved rules are per agent, with "copy to another agent"; documents and media say which agents can use them (`todos_os_agentes` + link tables; existing rows stay "all").
- OBS only for now (D5): screens and routes of extra agents open only for companies of an `ADMIN_USER_IDS` user, checked on the server. The schema is ready for every tenant.

## Consequences

- No existing route changes its contract: without `agenteId` everything means the default, as today. The default path of `processTurn` is the code of today, which is how "Tony identical" is guaranteed.
- Two places hold prompts (the `clients` row for the default, `agentes` for extras). Accepted until phase 2; moving the default into `agentes` is listed there and needs its own proof.
- Archiving never deletes; the default never archives.
- `agentes` and the access tables join `TABELAS_DO_CLIENTE` (`lib/admin-purga.ts`).

## Evidence

- `compilarDoTenant(row, regrasOverride?, agendaAtiva)` takes `{persona, agent_config, prompt_mode, regras_salvas}` (`lib/agent-prompt.ts:973`), called by `personaDoTenant` (`lib/agent-turn.ts:235`) and `agent-rules`.
- No snapshot of the assembled prompt exists in `e2e/` (only `toContain` in `regras-salvas.design.spec.ts` and `agenda-lib.design.spec.ts`). Delivery 1 adds the pure equality test and the logged md5 comparison against the real OBS row; the md5 is recorded here when it runs.
- Run on 27/11/2026, before any code change (main `c5a731d` code) and after delivery 1, against the real OBS row (advanced mode, agenda on, 15,797 chars): md5 `f17170059efc04c0825ebacdee572f15` with the agenda contract (the real turn) and `0788d9179562aa2df00aaf35020aabbd` without it, identical on both paths (`scripts/conferir-tony.mjs`, `e2e/tony-identico.auth.spec.ts`; pure twin `e2e/agente-do-turno.design.spec.ts`, 4 row shapes x 2 agenda states).
- Migration `supabase/migrations/20261127035052_agentes.sql` applied in production on 27/11/2026 at 00h50 (São Paulo): 12 companies, 12 default rows (OBS named "Tony" from `agentName`).
- Implementation choice: `agent_turns.agente_id` and `handoffs.agente_id` are null for the default (as `agent_publications`), so the turn reads nothing new to know the default id; `agente_motivo` says why.
