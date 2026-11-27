# Plan: several agents on one number, the campaign picks who answers, generic campaign sequences

Status: design approved by the owner on 27/11/2026 (canvas `https://claude.ai/artifact/8KYvgaCHnjnzGbBZfgBVTt`, private). Spec approved by the owner on 27/11/2026 (night run: deliveries on branch `claude/agentes-por-campanha`, no merge or deploy before his approval on screen).
Decisions: D1 to D8 asked one at a time on 26 and 27/11/2026, listed in section 2. ADRs: `docs/adr/2026-11-27-agent-as-entity-default-stays-in-clients.md`, `docs/adr/2026-11-27-turn-agent-resolver.md`, `docs/adr/2026-11-27-campaign-exit-line-removed.md`.
Reference: DeskcommCRM (`github.com/melgarafael/DeskcommCRM`, MIT, `Copyright (c) 2026 Rafael Melgaço`; keep the notice if any excerpt is copied), read on 26/11/2026.

## 1. Why

The owner wants ONE WhatsApp number with several agents: Tony (sells the Atenda), an agent that sells websites to chalets and inns, and others later, each one switchable. A campaign picks the agent that answers its replies; whoever did not come from a campaign keeps the default agent. First use: the OBS campaign to 44 chalets and inns of the Caparaó region (21 with a phone), a sequence of messages with each lead's own site preview in PDF.

## 2. Owner decisions (26 and 27/11/2026)

| | Decision |
|---|---|
| D1 | The approach is a SEQUENCE sent by the campaign on the first contact (texts and files, the lead's PDF in the middle), not a single text |
| D1a | Every spreadsheet column becomes a message field (`{destaque}`, `{cidade}`, `{pdf}`...). The per-lead sentence comes ready in the sheet. No AI writing, no review screen |
| D1b | Files come from a link (fixed or a list field) or from one uploaded file for everyone. Nothing from a link is stored: the cron downloads into memory and hands the file to Evolution, the lead receives the FILE, never the link |
| D1c | The automatic exit line leaves campaigns; the owner writes one in the text if he wants (ADR `2026-11-27-campaign-exit-line-removed`) |
| D2 | Separate per agent: saved rules belong to each agent (with "copy to another agent"); every knowledge document and media item says which agents can use it |
| D3 | "Can book in the agenda" per agent; the agenda itself stays one per company |
| D4 | A contact born from a campaign stays with that campaign's agent FOREVER |
| D5 | OBS only for now (companies of an `ADMIN_USER_IDS` user) |
| D6 | `/agente` opens on a list of agents, then the form of the chosen one |
| D7 | Help requests and notices always say which agent was attending (in OBS companies; client tenants have only the default and see no change) |
| D8 | Each agent has its own switch: turning Tony off silences only who would fall on Tony |

Design review (`design:design-critique`, 27/11/2026) applied: same step bar and footer on the four wizard steps, PDF tag not red, "⋯" menu on each agent card, variant covers the whole sequence, Up/Down besides drag.

## 3. What the code is today (main `72644cf`, checked 26/11/2026)

- One agent per company. `processTurn` reads `persona, agent_config, prompt_mode, regras_salvas` from `clients` (`lib/agent-turn.ts:287-296`) and assembles through `personaDoTenant` (:235-267) -> `compilarDoTenant` (`lib/agent-prompt.ts:973`), which already takes an agent-shaped row `{persona, agent_config, prompt_mode, regras_salvas}`.
- No test pins the assembled prompt (only `toContain`).
- `origemDaCampanha` (`features/campanhas/server/origem.ts`) runs AFTER the persona (:574 vs :488-497) and does not return the campaign id.
- Campaigns (`prospeccao_*`, service_role only, owner only): lead is global (`prospeccao_leads`), list membership in `prospeccao_busca_leads`, the send in `prospeccao_campanha_leads`. One text per lead, up to 3 variants. The cron sends straight to Evolution (`sendText`, `lib/evolution.ts:196`), no n8n.
- `agent_midias.tipo in ('video','image')`, per company, no screen. The n8n `obs-atendimento.json` has video and image branches only.
- Own agenda exists (`agenda_config`, `agendaDoTurno`), per company.
- Side finding, out of scope: `teto_diario` is always 10 (the wizard never writes it, the cron uses the constant).

## 4. Data model (additive migrations)

### 4.1 Agents
- New table `agentes`: `id uuid pk`, `client_id uuid not null -> clients`, `nome text not null`, `padrao boolean not null default false`, `persona text`, `agent_config jsonb`, `prompt_mode text check in ('guiado','avancado')`, `regras_salvas jsonb not null default '[]'`, `ativo boolean not null default false`, `publicado_em timestamptz` (first activation, never cleared), `pode_agendar boolean not null default false`, `criado_em`, `atualizado_em`, `arquivado_em` (never deleted).
- `unique (client_id, id)` for composite FKs; partial unique index: one `padrao` per `client_id`; check: a `padrao` row has `persona`, `agent_config`, `prompt_mode` null (its prompt lives in `clients`, ADR `agent-as-entity-default-stays-in-clients`).
- The migration inserts one `padrao` row per existing company; `provision_tenant` creates it for new companies. Name of the default: `agent_config.agentName` when present, else "Agente padrão" (never invented). For the default, `ativo` mirrors nothing: its switch stays `clients.agent_enabled`.
- RLS: tenant members read (`(select auth.uid())`), writes service_role only; nothing for `anon`.
- `agent_publications.agente_id uuid null` (null = default, as today).
- `agent_turns.agente_id uuid null`, `agent_turns.agente_motivo text null` with a check on the resolver reasons (section 5).
- `handoffs.agente_id uuid null` (who was attending when the request opened).
- `lib/admin-purga.ts`: `agentes` and the two access tables join `TABELAS_DO_CLIENTE` in delete order.

### 4.2 Access to documents and media
- `knowledge_documents.todos_os_agentes boolean not null default true` and `agent_midias.todos_os_agentes boolean not null default true`, plus link tables `knowledge_documento_agentes (documento_id, agente_id)` and `agent_midia_agentes (midia_id, agente_id)` with composite FKs to `agentes (client_id, id)`.
- Everything that exists stays "all agents": nothing changes for today's turns.
- `match_knowledge_chunks` gains `p_agente_id` (null = no filter). The function and the index it uses change in the same migration; timed old against new on the test project, never production (`data.md`).
- `agent_midias.tipo` accepts `document` (check widened), for an agent that sends a company PDF (for example plans and prices) when asked.

### 4.3 Campaigns
- `prospeccao_campanhas.agente_id uuid null`, composite FK `(client_id, agente_id) -> agentes (client_id, id) on delete set null (agente_id)`. null = the company default.
- New table `prospeccao_partes (campanha_id, variante smallint 0..2, ordem smallint, tipo text check in ('texto','audio','imagem','video','documento'), texto text, origem text check in ('link','arquivo') null, link text null, arquivo_path text null, mime text null, nome_arquivo text null)`, pk `(campanha_id, variante, ordem)`. Text parts use `texto`; file parts use `link` (may contain fields) or `arquivo_path` (uploaded, one for everyone, no fields).
- Existing campaigns keep working: a campaign with no `prospeccao_partes` rows sends its `prospeccao_variantes` text as one text part (read path converts; no data migration).
- Uploaded files (`origem = 'arquivo'`) live in a private bucket `prospeccao-arquivos`, path `{campanha_id}/{uuid}`, service_role only; deleted with the campaign (soft delete purges the folder in the 03h tick). Files from links are never stored.
- `prospeccao_busca_leads.campos jsonb not null default '{}'`: the extra columns of the imported sheet for that lead in that list (key = normalized header). The lead is global, each sheet brings its own columns, so fields belong to the list membership.
- `prospeccao_campanha_leads.texto` keeps the whole sequence as sent, with a marker per file part (`[documento: Prévia do site - Chalés da Toscana.pdf]`), for ORIGEM and history.
- Retention: no new unbounded table (parts are per campaign, fields per list membership).

### 4.4 Types and grants
- `lib/database.types.ts` regenerated in the same delivery as each migration. Every new table and function states its grants (`revoke ... from anon, public`).

## 5. The turn (`processTurn`)

### 5.1 Resolver
- Pure rule `lib/agente-do-turno.ts` (no I/O): `escolherAgente({ origem, agentes, primeiraMensagemEm, lento, erro })` -> `{ agenteId, motivo }`.
- Reasons: `padrao` (no lead or no campaign agent), `campanha`, `campanha_desativado`, `campanha_arquivado`, `campanha_nao_compila`, `reativacao`, `lento`, `erro`.
- "Born from the campaign": the most recent campaign send of THIS company to the phone whose `enviado_em` is before the contact's first message in this company. A contact who already talked before the send keeps whoever attended (`reativacao`). Valid on every turn, forever (D4).
- Fixed order: campaign agent (active, not archived, compiles) -> default. Never silences a turn because of routing; a paused campaign agent falls to the default (DeskcommCRM silences here; we do not).

### 5.2 Reads and order
- `origemDaCampanha` also returns `campanhaId`, the campaign agent row (one embed through the FK) and the contact's first message time (one indexed read, only when the phone is a lead).
- The origin promise starts in the SAME `Promise.all` as the `clients` read (:287). The resolver waits at most 500 ms; slow or failed -> default, with `agente_motivo = lento | erro`. The same promise is still awaited later for the bot lock and the ORIGEM section, exactly as today, so the ceiling never changes the lock.
- Default path: the code of today (`personaDoTenant` on the `clients` row). Extra agent: `compilarDoTenant` on the `agentes` row. One function, two sources.

### 5.3 Per agent vs per company
- Per agent: persona, saved rules, knowledge filter, media catalog filter, `pode_agendar` (false: `agendar` leaves the action enum and the turn takes today's path of a company without agenda), the switch (D8).
- Per company, unchanged: account gates, AI cap (`consumo_ia_mensal`), business hours and calendar, `notify_group_jid`, history, help requests, pipeline, bot lock.
- The switch gate (:388): `agent_published_at` of the company still required; then the chosen agent's switch (`clients.agent_enabled` for the default, `agentes.ativo` for an extra). Default off + campaign agent on: the campaign lead is attended, everyone else is silent.

### 5.4 Logging
- `agent_turns.agente_id` and `agente_motivo` on every turn; no customer text.
- `handoffs.agente_id` set when a request opens. "Salvar como regra" saves to that agent.

### 5.5 Bench (`dryRun`)
- `POST /api/playground` accepts `agenteId` (tests that agent in edit) and "como lead de campanha" through the existing `origemOverride` (the conversation starts with the campaign sequence in the history). It is a selector inside the "Testar" drawer, not a card on the form.

## 6. Campaign sending (cron)

- On the lead's turn the cron sends the whole sequence of the lead's variant, in order, with `delay` (Evolution presence, "digitando") of a random 3 to 8 s per part, inside the 120 s tick.
- Text parts: `textoParaLead` replaces `{saudacao}`, `{empresa}` and every list field. A field used in the sequence and empty for the lead -> the lead stays out of the queue with a warning (shown in Contatos and Confirmar).
- File parts: link (fields replaced) or uploaded file. The cron downloads into memory, checks type and size (16 MB), and sends base64 (`POST /message/sendMedia/{instance}` with `mediatype` image, video or document, `mimetype`, `fileName`, `caption`; audio through `POST /message/sendWhatsAppAudio/{instance}`, voice note; both accept base64, checked in the Evolution v2 docs on 27/11/2026). Google Drive share links (`drive.google.com/file/d/<id>/...`) are converted to direct download.
- Links are checked (public, right type, size) at import and when starting the campaign, without storing.
- Still one door: `enviarMensagemAtiva` with the DDD 00 guard; a new `enviarArquivo` in `lib/evolution.ts`.
- A failure in the middle: the lead becomes `falhou` with what was sent recorded in `texto`; never resent (same rule as today).
- Bot lock window (120 s) and the "Lead da campanha respondeu" notice count from the LAST part.
- A lead replying in the middle of the sequence (about 1 minute): the sequence always finishes and that turn waits for the end before calling the model (owner, 27/11/2026).
- No exit line appended (D1c). Stop detection (`FRASES_DE_PARADA`, `parou_em`, never contacted again) unchanged.

## 7. Screens (canvas approved 27/11/2026)

- `/agente` (OBS companies only, checked on the server by `ehAdmin` in the page and in every route): list of agent cards (name, Agente ativo / Desativado, "Padrão", campaigns that use it, last publication, "⋯" with Abrir, Duplicar, Renomear, Arquivar; the default never archives), "+ Novo agente" blank or duplicating, 10 per page. Clicking opens today's form for that agent (`/agente?agente=<id>`, URL state). Client tenants: `/agente` unchanged.
- Agent form: same three tabs and advanced mode; plus "Pode marcar na agenda", "who can use" on each document and media (All agents / only these), saved rules with "Copiar para...".
- Campaign wizard, four steps with the same step bar and footer (Voltar, Salvar rascunho, Continuar; Iniciar campanha on step 4):
  1. Campanha: plus "Quem atende as respostas" (active agents of the chosen company; inactive listed but not selectable).
  2. Contatos: today's two tabs; the import shows the fields the list brought and the leads with warnings (private link, empty field).
  3. Mensagem: sequence editor. Each part is a card (type, drag, Up/Down, remove); round "+" opens Texto, Áudio (voz), Imagem, Vídeo, Documento; file parts choose Link or Arquivo; Documento has "Nome no WhatsApp" with fields; the variant (A, B, + variante) is chosen on top and covers the whole sequence; WhatsApp preview of a real lead on the right.
  4. Confirmar: summary with "Editar" per line, ready and out-of-queue counts, "Iniciar campanha".
- `/pedidos` facts strip and both WhatsApp notices gain "Agente: <nome>" (D7).
- New routes: `POST/PATCH /api/clients/[id]/agentes` (create, duplicate, rename, switch, archive; owner, `ativa`, `revalidar`, Zod, admin company only). `agent-config`, `agent-rules`, `knowledge` and `playground` take an optional `agenteId`; without it, today's contract. Campaign routes keep `rotaDoAdmin` and one SQL function per write with its `admin_acoes` row.
- Data and state: `/agente` is not a migrated area, so its list follows today's pattern (`data.md`); Campanhas is migrated (`features/campanhas/`, TanStack Query, optimistic writes, nuqs). The performance budget (B1 to B4, B8, B10) is an acceptance criterion; Campanhas is 40 bytes under B8, so the new editor must pay for itself (lazy load the editor).

## 8. Tests

- Tony identical: a pure test (`sem-login`) that the default path through the resolver gives the same string as `compilarDoTenant(clients row)` in both modes; a logged test reading the real OBS row and comparing the md5 of the assembled prompt before and after the change (the hash goes in the ADR, the text never leaves the database).
- Resolver, pure: no lead, campaign without agent, agent off, archived, of another company, does not compile, reactivation, slow (500 ms), error, every turn, default off with campaign agent on.
- Real query: `e2e/campanhas-origem.auth.spec.ts` / `scripts/conferir-origem.mjs` with the new embed and the first message read.
- `dryRun` battery (`scripts/ensaio-do-prompt.mjs`, `test:e2e:ia`): campaign lead answered by the chalet agent; non lead by Tony; lead who talked before stays with Tony; agent off falls to Tony; agent without `pode_agendar` never books; agent without access never sees the document.
- Pure rules of the sequence (order, variant, fields in text and link, recorded text, empty field and bad link out of queue, Drive link conversion) and of the access filter.
- `test:e2e:n8n`: campaign scenario with its own agent (DDD 00, nothing leaves) and the `document` media branch skipped by "Telefone real?".
- `sem-login`: agent list, wizard field, sequence editor, Confirmar.
- Each delivery closes with `fechar-entrega`, the owner's approval on screen, `/simplify`, `/code-review`, then main. Migrations applied outside attendance hours.

## 9. Deliveries and size

1. **Base and turn**: `agentes` with the default row, columns on `agent_turns`, `handoffs`, `agent_publications`, `prospeccao_campanhas`; resolver; switch per agent; Tony proof. No screen. Medium.
2. **`/agente` with several agents**: list, form per agent, `pode_agendar`, access to documents and media, copyable rules, bench selector. Large.
3. **Generic campaign**: who answers, sequence editor and `prospeccao_partes`, list fields, file parts from link or upload, cron sending the sequence, exit line removed. The largest.
4. **Attendance closing**: agent in help requests and notices, `document` in `agent_midias` and its n8n branch (`validateOnly`, owner's confirmation, app before n8n, `exportar-n8n`). Small.

The chalet campaign can start after delivery 3. Each delivery waits for the owner's approval before the next.

## 10. Phase 2 (out)

Intent router (a classifier picks the agent per message, with stickiness), routing by the sender's number, manual agent transfer in a conversation, moving the default's prompt into `agentes`, several numbers, releasing to client tenants (plan and quantity), per-agent metrics in the Painel, editable `teto_diario`.
