# Documents and media say which agents can use them; the agent media is registered on screen

Status: Accepted (owner, D2 of `docs/plano-agentes-por-campanha.md`; migration applied 01/12/2026 with the owner's OK during attendance hours: additive only).
Area: agent-ai, data

## Context

With several agents on one number (Tony sells the Atenda, "Sites para chalés" sells websites), a company PDF of plans and prices must reach the chalet agent and never Tony. Before, every knowledge document and every `agent_midias` row was per company, and media rows entered only through the database (no screen). The plan asked to change `match_knowledge_chunks` and time old against new on the test project, which does not exist.

## Decision

- `knowledge_documents.todos_os_agentes` and `agent_midias.todos_os_agentes` (boolean, default true: everything that existed stays "all agents"), plus link tables `knowledge_documento_agentes` and `agent_midia_agentes` with composite keys to `agentes (client_id, id)` and to the item of the same company. Tenant members read (RLS); service_role writes; nothing for `anon`.
- The rule lives once in `lib/acesso-do-agente.ts` (`liberadoParaOAgente`): `todos` true (or null) is everyone; false is only the linked agents. The default agent has its `agentes` row (`padrao = true`) and respects the restriction like any other; in the turn it is `agenteId = null`.
- `match_knowledge_chunks` does NOT change. A new `match_knowledge_chunks_do_agente` (same body plus the link filter, `p_agente_id` null = the default row) is called only when the company has at least one restricted document; the restricted count runs in the same `Promise.all` as the chunk count, so the unrestricted path is the exact old one. A failed restricted count gives no knowledge at all (a document of another agent never leaks).
- Media: `lerMidias` embeds the link with the linked agent's `padrao` mark in the same read and filters with `liberadoParaOAgente` before `catalogoDasLinhas`; at most `MAX_MIDIAS_DA_EMPRESA` (20) rows per company, which the register route also enforces.
- One write per choice: `definir_acesso_por_agente` (SQL, one transaction: column plus links; at least one non archived agent of the same company; "only these" never silently becomes "all"). Route `PUT /api/clients/[id]/acesso`.
- Registering media on screen: `POST /api/clients/[id]/midias/upload-url` (signed upload URL in `whatsapp-media`, path `{client_id}/biblioteca/{uuid}.{ext}`, never the file through the route), then `POST /api/clients/[id]/midias` (checks the object exists, `problemaDaMidia`, chave unique) and `PATCH` (texts and on/off; file and key never change, because the history points to them). Never deleted: switching off takes it out of the turn. Formats: video MP4, image JPG or PNG, document PDF only, up to 16 MB (`FORMATOS_DA_MIDIA`, `lib/midias.ts`). "Only these" on a new media: the row is born restricted to nobody and the links follow; if the second write fails, the media stays with nobody and the screen says so.
- Screens and routes exist only in the product owner's companies (`ehAdmin`), checked on the server by `sessaoDoDonoDoProduto` in every route and by the page; other companies see `/agente` unchanged.

## Consequences

- Nothing changed for any company on deploy: no document or media is restricted until the owner chooses.
- The unrestricted RAG path is byte for byte the old call. The restricted path adds a join and an `exists`.
- The measurement the plan asked for on a test project is replaced, until that project exists, by a read-only `EXPLAIN ANALYZE` on production (below). A scale test (thousands of chunks) still needs the test project.

## Evidence

- Tony identical after the change: `scripts/conferir-tony.mjs` md5 `0788d9179562aa2df00aaf35020aabbd` without agenda and `f17170059efc04c0825ebacdee572f15` with agenda, before and after (01/12/2026).
- Real queries (service_role, read-only): the media embed `agent_midia_agentes(agente_id, agentes(padrao))` reads; old and new search return the same 5 chunk ids for the OBS default (11, 18, 17, 12, 14).
- `EXPLAIN ANALYZE` on OBS (11 chunks): old 1.5 ms, new 3.8 ms.
- `e2e/midias-do-agente.serial.spec.ts`: signed upload, register restricted and off, duplicate key 409, nobody and outsider agent 400, all clears the links, edit, 404 for another company's item; everything it creates is removed.
