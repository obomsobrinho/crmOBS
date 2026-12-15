# Health switch (D1) and what O3 covers

Status: Accepted (owner decisions D1 and O3, 12/12/2026); built 15/12/2026 in `nucleo/fase-3`, not applied in production
Area: agent-ai, privacy

## Context

D1: health data only if the company turns it on, default off. O3 (owner, 12/12/2026): with the switch OFF, no text shows the health detail (summary, memory, pending, request, notice, qualification, dashboard); the acceptable wording is "cliente tem uma dúvida de saúde sobre o procedimento". With it ON, anamnesis with no further restriction.

## Decision

- `clients.guarda_dado_de_saude boolean not null default false`. The switch lives in Perfil > Empresa, owner only, enforced in `PUT /api/clients/[id]/saude` (`sessaoDaRota` with `dono`). Turning it OFF erases the health memories already kept, in the same call (`nucleo_apagar_memorias_de_saude` blanks text and embedding), after a confirmation dialog that says so (business row 6 recommendation).
- Enforced twice (spec 9): the consolidation instruction and one conditional prompt line carry the O3 rule when the switch is off; the SQL write function re-reads `clients.guarda_dado_de_saude` itself and drops `categoria = 'saude'` even if the caller sends it. Identity documents (CPF, RG shapes) are dropped by a separate code filter (TD25), because `mascarar` deliberately does not mask CPF.
- The one-line reply `summary` field (which feeds `conversation_qualifications`), the help-request text and the notice are free text: the instruction covers them on the core path, with no code filter (a keyword filter would be a guess). The paid case C08 is the alarm.

## Consequences and the limit, written down

- The CURRENT engine cannot change in phase 3 (golden trace). Its surfaces (`conversation_qualifications.summary`, the dashboard, the team notice of today's path) stay as they are until the company moves to the core. Saying the switch covered the old engine today would be false.
- Turning the switch back on starts health memory from zero for `saude` categories; other memories were never touched.
