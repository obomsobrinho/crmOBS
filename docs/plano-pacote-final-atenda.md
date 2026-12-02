# Final Atenda package (planned 2026-12-02)

The last round on Atenda before the focus moves to sales. Source: the owner's tests of 01/12/2026, the brief `segundo cerebro/assets/atenda/ajustes-campanha-2026-12-01/brief.md` (items 1 to 8) and what the planning session found. Nothing here is built yet: execution starts only on the owner's explicit go.

Ground rules for the whole package: `CLAUDE.md`, `.claude/rules/`, the `fechar-entrega` skill, tests only for the touched area (`docs/adr/2026-12-01-tests-per-delivery-touched-area.md`); no merge, deploy, migration or n8n change without the owner's OK; no em or en dash in any visible text. The base branch is `claude/midias-por-agente` (commit `564b8c6`, not on `main` yet).

**Built on 02/12/2026 at night** on `claude/midias-por-agente` (commits `88b672c` to `17b00b4`): every item except the morning steps (P11 publishing, merge and deploy, `test:e2e:n8n`, the owner's real test) and the field highlight of P16. What was built, tested and left is in `docs/handoff.md` (entry of 02/12/2026).

Status legend: **ready** (decided, can be built), **decision** (waits for the owner), **owner** (the owner does it, outside the code).

Active items: 15 (P1 to P17; P7 merged into P16, P12 dropped). Spec reviewed against the code and the database on 02/12 at night; every cause cited was confirmed, and the owner answered every open point (section "Owner decisions" below). **There is nothing left to ask the owner: build it.**

## Tonight's run (owner's go, 02/12/2026, the owner is asleep)

- **Go.** The owner approved building the whole package tonight, on the branch. Do not wait for him: every decision is in this file. If something truly cannot be decided from here, skip that one item, write why in the handoff, and move on to the next.
- **Where it lands.** Commits on the working branch (one per block), never on `main`. **No merge, no deploy, no push, no migration, no n8n change** tonight. The only production writes allowed tonight are P9 (one row) and the P17 reindex, both outside attendance hours (08h to 18h São Paulo).
- **Deadline.** Stop starting new items at 04h00 São Paulo. Whatever is done is committed; whatever is not stays listed in the handoff as "not started" or "half done" with what is left.
- **Usage limits (owner's rule).** Check the plan usage before starting each item. If the 5-hour limit reaches **90%**, or the weekly limit reaches **95%**, stop: commit what is done, write the handoff, and shut the machine down. Never start an item that will not fit.
- **End of the night (always the last step).** Whether finished, at the deadline or at a limit: (1) commit, (2) update `docs/handoff.md` with what was built, what was tested and the result, what is left, and the morning steps for the owner, (3) shut the machine down (`shutdown /s /t 60` on Windows).
- **Morning, with the owner (not tonight).** Merge and deploy; P11 publishing (it needs the new 17,000 limit in production first); the owner's real campaign test on WhatsApp; `npm run test:e2e:n8n` if it was not run at night.

## Order of execution

1. Bugs that break a screen or a count: P4 first, then P1, P2, P3.
2. Small fixes and data: P9, P14, P8, P5, P10.
3. Attendance: P6.
4. Test infrastructure: P17 (before the closing suites, so they already reindex).
5. Campaign defaults: P13 (reduced scope, no migration).
6. Editor screens: P15, then P16 (without the highlight layer).
7. Prompt and limit: P11 code part only (limit, rule, ADR, block text ready); publishing in the morning.
8. Close: `fechar-entrega`, one commit per block, handoff, shutdown.

---

## P1. Tables share one cache entry (bug) [ready]

**Symptom.** After opening Campanhas, the Leads tab "Buscas" showed blank rows (they were campaigns: "há 2 min" was the new draft, "há 19 dias" the "Lajinha segunda campanha complementar"). The reverse path crashes: opening Leads first and then Campanhas shows "Esta tela não abriu", because a campaign row calls `campanha.serie.map(...)` (`AbaCampanhas.tsx:59`) on a search row without `serie`. "Tentar de novo" keeps failing; only a refresh (empty cache) fixes it.

**Cause.** `usePaginaDaFonte` builds the key `${chave}|${pagina}|${versao}` and both `AbaCampanhas.tsx:173` and `AbaLeads.tsx:359` pass `${busca}|${situacao}`. Without a filter both land on `["campanhas","leitura","||1|0"]`.

**Change.** `usePaginaDaFonte` (`features/campanhas/components/tabela.tsx`) takes a required first argument `tabela: "campanhas" | "buscas" | "leads" | "leads-da-campanha"` that goes into the key. The four callers pass theirs (`AbaCampanhas`, `AbaLeads` x2, `DetalheDaCampanha`).

**Test.** `e2e/campanhas.design.spec.ts`: open Campanhas, then Leads (search rows have names and status), then back to Campanhas (no error boundary).

## P2. "Tentar de novo" retries with the same broken data [ready]

**Change.** `app/(app)/error.tsx`: the retry first invalidates the active queries of the data layer, then calls `unstable_retry`, so a crash caused by cached data reads fresh data. To confirm while building: the boundary sits under the `(app)` layout, inside the `QueryClientProvider`.

**Test.** None automatic (needs a forced crash); checked by hand in the preview.

## P3. "Buscas" count stale after importing a spreadsheet in the assistant [ready]

**Cause.** `ImportarPlanilha` inside `Assistente.tsx` creates a new search but only rereads the assistant list (`setListas`); the central totals (`totais|0`) are never invalidated. Seen on 01/12: tab showed 3, database had 4.

**Change.** `Assistente` gets an `aoImportarLista` prop; `CentralDeCampanhas` passes `mudou` (the same invalidation used after a new search).

**Test.** Design spec: import in the assistant, leave, the tab count went up by one.

## P4. "Incluir quem já participou" never reaches the preview (brief 4, bug, do first) [ready]

**Symptom.** List with one lead already in two campaigns, box checked: the warning says he will receive again, "Quem entra" stays "Ninguém ainda" and Continuar never unlocks. Any list made only of already contacted leads is stuck in the Contatos step.

**Cause (confirmed).** `previaDoFiltro` in `features/campanhas/api/fonte.ts` builds `/previa` without the flag, and `consultaDaPrevia` (`features/campanhas/schemas.ts`) does not accept it, so `filtroDe` always gets `incluirJaContatados: false`. The warning uses the two fixed counts (with and without), so it shows 1. It is NOT from the Zod sweep of 14/11 (`b451b78`): the route before it also omitted the flag; it exists since the flag was born (`da75cdd`/`e5f168d`, 02/11).

**Start of the campaign is fine.** The queue is built from the SAVED filter: `prospeccao_leads_do_filtro` reads `filtro->>'incluirJaContatados'` (migration `20261102184345`), and `rascunhoDe` keeps the flag through `filtroDe`.

**Change.** `fonte.ts` sends `contatados=1` when checked; `consultaDaPrevia` accepts `contatados` and maps it to `incluirJaContatados: q.contatados === "1"`.

**Test.** Unit test of `consultaDaPrevia` with and without `contatados`; design spec with the box checked shows the lead in "Quem entra" and unlocks Continuar.

## P5. "Número que envia" shows the instance name (brief 1) [ready]

**Cause.** `conexoesDoAdmin` (`features/campanhas/server/campanhas.ts:197`) fills `numero` with `clients.evolution_instance`. The phone is not stored in the database; it exists in the Evolution answer and `ownerNumber(instancia)` (`lib/evolution.ts:311`) already reads it (used by publish and notify-target).

**Change.** Call `ownerNumber` in parallel with `estadoDoNumero` for each company; `ConexaoDisponivel.numero` becomes `string | null`; the assistant summary and the select show `prettyPhone(...)` (`lib/format.ts`) and "Número indisponível" when null, never the instance name. Nothing new is stored. Cost: one extra Evolution call per owner company when the screen opens.

**Not confirmed.** Whether `ownerJid` still comes while the instance is disconnected (null is handled).

**Review note (02/12).** `ownerNumber` waits up to 10 s (`AbortSignal.timeout(10_000)`), so a slow Evolution would hold the assistant screen open. Give this call a short ceiling (about 3 s, the same idea as `comTeto`) and fall back to "Número indisponível"; the screen never waits on it.

**Test.** Preview fake data with a number and one without; design spec reads both.

## P6. A bot answering in the middle of the sequence (brief 2) [ready]

**Today.** A reply while the sequence is still going out makes the turn wait up to 40 s (`ESPERA_DA_SEQUENCIA_MS`, `lib/agent-turn.ts:274`, loop at `:432`) before the model; the route has 60 s (`app/api/agent/route.ts`), so a slow model cuts the turn. With bots it always happens.

**How the code knows it is a bot at that moment.** During the sequence `origemDaCampanha` returns `enviando = true` with the send time of the reservation and the fallback text. The sequence parts are not `chat_messages` rows, so rule 1 of `decisaoDoTurno` (`lib/resposta-automatica.ts`: within 120 s of the send, no message of ours before, no audio, at least one message with the look of automation) already applies to the batch. Today it only runs after the wait. The model verdict `resposta_automatica` would need a model call.

**Change.**
- When the origin says `enviando`, read the history first and run `decisaoDoTurno` before the wait loop. `silenciar` ends the turn at once: no wait, no model, `agent_turns.robo = 'silencio'`, `silenced = 'resposta_automatica'` (existing values, no migration). `robo` not null already makes the campaign cron count the lead as "Robô", never "respondeu" (`turnosDoAgente`).
- A batch that looks like a person keeps the wait, lowered from 40 s to 25 s (owner: "faça o que for melhor"), so wait plus model stays under 60 s.
- After the sequence (owner decision, 02/12): unchanged. The silent turn is not `pediu_pessoa`, so the bot's next message after the sequence gets the one "ask for a person" turn, as Tony does today.

**Owner, 02/12 (confirmed).** Silence ONLY while our sequence is still going out (`enviando`). A message that arrives after the whole sequence was sent is attended as today (with the existing "ask for a person once" rule for bots). A person who writes in the middle of our messages and is taken for a bot is accepted: the next message is attended.

**Review notes (02/12), to respect while building.**
- Today the history is read only after the wait and after the "agent off" and "AI cap" gates (`lib/agent-turn.ts:426` to `:560`, the batch read at `:633`). The early check needs the history read before the wait: either one extra read only when `enviando` is true, or move that read up; never add a read to turns that are not in a sequence.
- Resolve the agent of the turn (`escolherAgente` with the campaign origin) BEFORE the early silence: `logTurn` records the agent, and the silent turn must carry the campaign's agent, not the default.
- Keep the existing gates' meaning: a blocked subscription stays `silenced = 'assinatura'` (it runs before everything, keep it first).

**Known limits (accepted risk of rule 1).** A short bot without the look of automation ("Olá, como podemos ajudar?") still waits and goes to the model. A person writing a long text in the first 120 s gets no reply to that batch; the next message is attended.

**Rules and ADR.** Update the bot line in `.claude/rules/agent-ai.md` and add the decision to `docs/adr/2026-12-01-bot-in-campaign-ask-for-a-person-once.md` (or a new ADR that points to it).

**Test.** `scripts/conferir-falhas.mjs` / `e2e/falhas-do-turno.design.spec.ts` (fake DB, Evolution and model): `enviando` + bot batch = silent, model never called, `robo = silencio`; `enviando` + person = waits and attends. Before asking the owner to test: `npm run test:e2e:n8n` (attendance change, `testing.md`).

## P7. Check per-lead links before starting [merged into P16]

The "N de M leads com arquivo" count of P16 shows, before starting, who has an empty link column. The download itself stays checked by the cron at send time (a lead whose file does not download leaves the queue, already built). No extra HEAD request per lead at start.

## P8. Campanhas preview test fails at night [ready]

`campanhas.design.spec.ts` "ordem e previsão de quem está na fila" fails after the send window, because the preview only has leads in the queue while the window is open. Fix: a fixed clock in `/design/campanhas` (`&agora=`), the same way the central tests did on 01/12. Test only, no product change.

## P9. Sanglard bot still counted as "respondeu" [ready]

In "Lajinha segunda campanha complementar" the Sanglard lead is `respondeu`; its turns predate the AI verdict. One row update to `robo` (`prospeccao_campanha_leads.status`); approved by the owner on 02/12. Select the row first and confirm it is the only one changed.

**Which row (checked on 02/12).** There are TWO leads named Sanglard. The one to change is **"Sanglard Hermisdorff Advocacia"** (`prospeccao_leads.id = bb419706-7b6e-47f8-bde5-7b27b1154827`) in campaign `49511cfa-c88b-4d37-8aaa-c8b2abc9fff0`, today `respondeu` since 13/11. "Dra Tatiana Sanglard" (`df15dc57-...`, campaign `fd8470c8-...`, `enviado`) is NOT touched. The cron will not undo the change: it only re-reads sends from the last 14 days (`OBSERVACAO_DIAS`), and this one is older.

## P10. Section titles in the menu [ready]

Today only the owner section has a title (`BRAND.secaoDoDono`, "Gestão da OBS", `components/NavRail.tsx:405`). Groups and names approved by the owner on 02/12:
- **Atendimento**: Painel, Pedidos, Conversas, Agenda
- **Relacionamento** (not "Clientes", which is the owner's central): Contatos, Pipeline
- **Configuração**: Agente, Equipe
- **Gestão da OBS**: Campanhas, Clientes (as today)

Same style as the owner section (`text-rotulo uppercase text-ink-3`); collapsed menu shows only a divider line. The group names live in `lib/brand.ts` next to `secaoDoDono`, never typed in the component. The mobile bottom bar and its "Mais" menu stay as they are (not asked). No preview approval step (owner, 02/12: build it directly).

## P11. Lead without interest: close politely (brief 3) [ready]

**Where.** In the prompt of BOTH OBS agents, Tony and Natasha Chales (advanced mode, on screen), never in the code base (it would reach every tenant).

**What is registered.** Tony (default) has `Instagram: @obomsobrinho` and the two products (Atenda; Sob medida: site, loja online, sistema, app, automação). Natasha Chales (the chalet campaigns' agent) has neither; the knowledge documents do not have the @. The block therefore carries the Instagram link in each prompt: the guardrail blocks a link that is not in the sources (persona, RAG, guidance).

**Instagram as a real link, in its own message (owner, 02/12).** The block writes the full URL `https://www.instagram.com/obomsobrinho/` (written by the owner) and tells the agent to send it as a separate message, so WhatsApp shows it as a clickable link.

**Two messages, not four (review 02/12, owner decision).** A turn sends at most 2 messages (`lib/agent.ts:456`, `.slice(0, 2)`; the prompt also says 1 to 2). The four-message example below would be cut and the link (the third) would never go. The owner's rule: his own text, unchanged, in 2 messages, with line breaks and paragraphs inside each one; **the link on a line of its own, never with text glued after it on the same line**. The block below must be written this way (it replaces the four-message example):

> 1st message: "Imagina, obrigado pelo retorno! A OBS também desenvolve sites, sistemas e soluções de automação, incluindo atendimento inteligente pelo WhatsApp, que ajuda empresas a responder clientes e agilizar o atendimento."
>
> 2nd message (three lines, a blank line before the last):
> "Vou deixar nosso Instagram para conhecerem um pouco mais do nosso trabalho:
> https://www.instagram.com/obomsobrinho/
>
> E quando precisarem, podem contar com a gente!"

SAIR is not part of this rule (owner, 02/12): the goodbye is this message.

**Existing rules in the prompts.** Tony v12 already has SAIR and rudeness rules: put the new block so it does not contradict them, and show the final prompt diff in the handoff.

**Tonight vs morning.** Tonight: the limit (17,000, warning 14,450 in `lib/agent-prompt.ts:74` and `:88`), the `agent-ai.md:58` line, the short ADR, and the final block text for both agents saved in the handoff. Publishing Tony and Natasha through `/agente` writes to production at once and needs the 17,000 limit deployed first, so it happens in the morning with the owner, together with the new md5 in `scripts/conferir-tony.mjs`.

**Original example from the owner (kept for the record; the block above is the one to use):**

> ### SEM INTERESSE
> - Se a pessoa disser que não tem interesse ou que vai pensar mais pra frente, não insista nem pergunte o motivo. Agradeça com cordialidade, diga que a OBS também desenvolve sites, sistemas e soluções de automação, incluindo atendimento inteligente pelo WhatsApp, deixe o Instagram da OBS e diga que podem contar com a gente quando precisarem.
> - O link do Instagram vai sozinho, numa mensagem só dele: https://www.instagram.com/obomsobrinho/
> - Exemplo (adapte ao que a pessoa disse, não copie palavra por palavra), em quatro mensagens:
>   1. "Imagina, obrigado pelo retorno! A OBS também desenvolve sites, sistemas e soluções de automação, incluindo atendimento inteligente pelo WhatsApp, que ajuda empresas a responder clientes e agilizar o atendimento."
>   2. "Vou deixar nosso Instagram para conhecerem um pouco mais do nosso trabalho:"
>   3. "https://www.instagram.com/obomsobrinho/"
>   4. "E quando precisarem, podem contar com a gente!"

The owner's original text (02/12) had the four paragraphs in this order; only the split into messages is ours, so the link is alone and clickable. The link is the one the owner wrote. Block size about 750 characters, which still fits Tony with the new 17,000 limit (15,827 + 750).

**Room in Tony's prompt (owner, 02/12: raise the limit).** Tony is at 15,827 of 16,000 characters and `LIMITS.persona` (`lib/agent-prompt.ts:74`) counts the whole prompt, so the block (about 750) does not fit. Change: raise `LIMITS.persona` from 16,000 to 17,000 and the warning in the same proportion (85%, 14,450). This is a base change: it reaches every tenant (a longer prompt is allowed, nothing else changes), so the `agent-ai.md` line that cites 16,000 is updated with a short ADR, and the prompt cache thresholds (`CACHE_MIN_TOKENS`/`CACHE_SAFE_TOKENS`) are checked, not changed.

**Saving.** Each prompt is saved through `/agente` (Save is publish: it writes `agent_publications`), never by a direct database write. Tony's md5 changes on purpose: `scripts/conferir-tony.mjs` gets the new md5 in the same delivery.

Note: "não tenho interesse" is also in `FRASES_DE_PARADA` (`features/campanhas/regras.ts:615`), so the lead is marked as stopped for future campaigns; the conversation reply is unaffected.

**Test.** Bench (`dryRun`) with Tony and with Natasha: "não tenho interesse" and "vou pensar, mais pra frente" get the reply and the link in a separate message, and the guardrail does not block the link; a normal question does not get the block.

## P12. A disconnected WhatsApp nobody hears about [dropped]

**Dropped by the owner on 02/12 ("desnecessário").** Kept here as the record of the gap.

**Gap.** When a company's QR session drops, the AI stops answering and the only signal is the in-app banner. Evolution already sends `CONNECTION_UPDATE` (`lib/evolution.ts:21`) but the n8n flow ignores it, and a notice cannot go through the company's own number (it is the one that dropped).

**Proposal.** A daily line to the product owner, sent from the OBS number, listing the companies (published agent, not deactivated) whose instance is not `open`, read live through `estadoDaInstancia`. Only on days with at least one. No n8n change. Open: inside the existing daily failure summary (`/api/falhas/resumo`, Vercel Cron) or as its own message.

**Test.** Pure function for the text and the filter (unit); the route with a fake Evolution.

## P13. New campaign always starts with Tony's message (brief 5) [ready, REDUCED SCOPE]

**Owner, 02/12 (final, replaces the "Change" list below where they differ).** No campaign message per agent, no migration, nothing in `/agente`, no "Duplicar campanha". Build only:
1. **A new campaign starts with ONE variant in the chalet format**, instead of the three Tony texts: the 5 parts of "Teste chalé Raízes (Franck)" (`prospeccao_partes` of campaign `244c9f1b-c4c1-4872-868b-426aaacc5bdb`): text `{saudacao}, tudo bem?`; the presentation text with `{destaque}`; `Está no PDF aqui embaixo 👇🏼`; the document "Um por lead" from column `pdf`, WhatsApp name `Prévia do site - {empresa}.pdf`; the closing text. Copy the texts exactly from that campaign (read them from the database), keep them as a constant in `features/campanhas/regras.ts` next to (or replacing) `VARIANTES_SUGERIDAS` in the new-campaign path (`CampanhasAoVivo.tsx:40`, `novoRascunho` in `CentralDeCampanhas.tsx`).
2. **"Segunda chance"** copies the whole sequence (every variant and part) and the agent, not only `variantes` (`CentralDeCampanhas.tsx:341`).
3. **Confirmar dates** from `proximoEnvioEm` and the window days: after 18h, "Início" and "termina por volta de" show the next send day at 8h.
4. Confirmar lists each variant's first text, so a forgotten variant is visible.

Tests: design spec for 1 to 4 (fixed clock for 3).

---

The original plan below is kept for the record; where it differs from the owner's final scope above, the scope above wins.

**Owner, 02/12:** both points are needed, and the default message lives in each agent's configuration: "na configuração de cada agente ter essas variantes para configurar lá". The chalet agent comes already filled.

**Causes found.**
- `novoRascunho` (`CentralDeCampanhas.tsx:128`) always fills `variantes: [...VARIANTES_SUGERIDAS]`, the three Tony texts selling Atenda (`features/campanhas/regras.ts:445`). So a new campaign is born with A, B and C; editing only A leaves B and C with Tony's text, and Confirmar only says "3 variantes, 7 partes, revezando". The recent drafts with 1 variant were most likely edited down by hand (not confirmed; many test drafts were created on 01/12 night).
- Same family, found now: "Nova campanha com quem não respondeu" (`reenviarParaQuemNaoRespondeu`, `CentralDeCampanhas.tsx:342`) copies only `variantes` (the first texts) and not `partes` nor `agenteId`: the second chance of a sequence campaign loses the sequence, the document and the agent.
- Confirmar after the send window: "Início: Hoje, assim que iniciar" and "termina por volta de" use `agora` (`Assistente.tsx:238`, `:603`, `:635`) and ignore the window and the send days; after 18h the first send is only at 8h of the next send day.

**Change.**
- **Campaign message per agent.** Each agent gets its own default campaign sequence (variants and parts, the same shape as `prospeccao_partes`: type, text, origin, link, file), edited in `/agente` with the same `EditorDeSequencia`, in a section "Mensagem de campanha", shown only in the product owner's companies (Campanhas is owner-only, `sessaoDoDonoDoProduto`). Storage: a new jsonb column on `agentes` (the default agent Tony also has an `agentes` row), validated by the same parser as the campaign parts; migration with its header, `revoke` from `anon`, written only by a service_role route of the owner. Migration and types regenerated in the same delivery; applied outside attendance hours with the owner's OK.
- **New campaign.** The draft starts with the chosen agent's sequence. Choosing another agent while the message is still untouched swaps it for that agent's sequence; once the owner edited the message, changing the agent asks before replacing it. An agent without a sequence gives ONE empty text variant (the three hardcoded Tony texts, `VARIANTES_SUGERIDAS`, leave the new-campaign path).
- **Seed.** Natasha Chales gets the 5 parts of "Teste chalé Raízes (Franck)" (the concluded chalet campaign: texts with `{destaque}`, the `{pdf}` document and the closing). Tony gets today's three suggestions (`VARIANTES_SUGERIDAS`), so Tony campaigns start as today until the owner edits them. Seeding is a data step shown to the owner before running.
- **Duplicar campanha** (in the campaign row and detail menu): copies name with " (cópia)", number, agent and the whole sequence (every variant and part, uploaded files by reference to the same bucket path), filter empty (no leads), opens at step 2. To confirm while building: deleting the original campaign does not delete the files the copy points to.
- "Segunda chance" uses the same copy (sequence, agent, number) with its own filter.
- Confirmar lists each variant's first text, so a forgotten variant is visible.
- Start and end dates come from `proximoEnvioEm` and the window days (`features/campanhas/regras.ts`), the same rule as the cron.

**Test.** Design spec: a new campaign with Natasha starts with the chalet sequence, with an agent without a sequence starts with one empty variant, switching agent on an untouched message swaps it and on an edited one asks; duplicate keeps parts and agent; second chance keeps the sequence; Confirmar after 18h says the next send day at 8h (fixed clock). Logged spec for the new `/agente` route against the database (cleans what it creates).

## P14. Editor sentence misleads (brief 6) [ready]

`problemasDaSequencia` (`features/campanhas/sequencia.ts:116`) says "Falta {empresa} em algum texto" but accepts any list field. New sentence: "Use {empresa} ou um campo da lista em algum texto". Text only, rule unchanged; tests that read the old sentence are updated.

## P15. One "+ Adicionar mensagem" instead of the row of buttons (brief 7) [ready]

Today five loose buttons sit under the parts (`data-slot="editor-adicionar"`, `EditorDeSequencia.tsx:271`) and read as "attach to the text". Change: one button "+ Adicionar mensagem" after the last part opens a menu (`components/ui` dropdown) with Texto, Áudio (voz), Imagem, Vídeo, Documento and creates the new part. Hidden at `MAXIMO_DE_PARTES`. Built directly, no approval step (owner, 02/12); the preview in `/design/campanhas` gets the new button; the editor tests that click the old buttons move to the menu.

## P16. Fields and files are chosen, never typed (brief 8, same delivery as P15) [ready]

- **Text:** under each text box, "Inserir:" with one button per available field (`{empresa}`, `{saudacao}` and the columns of the chosen list); a click inserts at the cursor. Fields highlighted inside the text: a textarea cannot style a part of its text, so this needs a mirror layer behind it (the main cost of the item).
- **File (document, image, video, audio):** one select with two origins: (1) "Um por lead": pick the list column with the link (for example `pdf`), with "N de M leads com arquivo" below (count per column from the preview, extending `camposDaPrevia`); (2) "O mesmo para todos": upload the file (today's signed upload). The free link field leaves the screen.
- **Saved campaigns.** Every file part in the database today (4, all documents) is `origem = 'link'` with a `{coluna}` link: it opens as "Um por lead" with that column. A fixed link without a field (none exists today) would open as "O mesmo para todos" showing the old link, read only, until replaced.
- **WhatsApp file name** uses the same field buttons.
- **Tonight (review 02/12):** build the field buttons and the file select; the highlight of fields inside the text (the mirror layer) is left for a later delivery and listed in the handoff.
- Storage stays the same (`link = '{coluna}'`, `arquivo_path`): no migration.
- Built directly, no approval step (owner, 02/12); the preview in `/design/campanhas` is updated with it.

## P17. Automatic reindex after the suites that write to production [ready, path to confirm]

**Owner, 02/12.** At the end of every run of the suites that write to the production database (the logged ones and the serial ones), measure the index size of `chat_messages` and `conversations` against the table size; above 5 times, run `REINDEX TABLE CONCURRENTLY` on both and record before and after in the test result. Today this is a manual rule (`.claude/rules/data.md`, `docs/adr/2026-11-16-production-database-is-not-a-test-bench.md`) that was left undone at least once (16/11: 7.3 and 10.3 times, "o reindex é do dono, não foi feito").

**Measured on 02/12 at 01h13 (São Paulo), before any change:** `chat_messages` indexes 2,432 kB for a 648 kB table (3.75 times, below the line); `conversations` 872 kB for 96 kB (9.08 times, above). Absolute sizes are small; the rule stays because the 14/11 bloat (about 100 MB) is what drained the disk IO budget.

**Path.** `REINDEX ... CONCURRENTLY` cannot run inside a transaction block, so it cannot run through the Supabase REST API (PostgREST wraps every RPC in a transaction) nor inside a database function (a function always runs inside the caller's transaction). To confirm with a real call before choosing. The two candidates:
1. **Direct connection (recommended).** A Playwright global teardown, only for the projects that write to production (`logado`, `atendente`, `logado-serial`, `setup`; to confirm the project list and whether `globalTeardown` already exists in `playwright.config.ts`), opens a `pg` connection with a database URL kept in `.env.e2e.local` (outside git, never `NEXT_PUBLIC`, never in the app). It must be a session connection (direct or the pooler in session mode, port 5432), never the transaction pooler (6543), which wraps statements in transactions. One SELECT for the sizes, `REINDEX TABLE CONCURRENTLY` on both tables when either is above 5 times (as the owner wrote), one SELECT after; the four numbers go to the console and to a JSON next to the Playwright report.
2. **pg_cron one-off job.** pg_cron runs each command outside an explicit transaction block (it runs `VACUUM`), so a security definer function could schedule a job that reindexes and unschedules itself. More moving parts in production; only if option 1 is not possible.

**How to hook it (review 02/12).** `playwright.config.ts` has no `globalTeardown`, and a global teardown runs once per whole run, not per project. Use Playwright's project `teardown` instead: a `reindex` teardown project tied to the `setup` project (projects that write to production: `logado`, `atendente`, `logado-serial`, all depend on `setup`), so it runs only after those. The database URL in `.env.e2e.local` is a new secret: never print it, never in git; the `pg` package is a new dev dependency.

**Attendance hours.** The suites already run outside attendance hours (`dados-estado-desempenho.md`); the teardown skips the reindex between 08h and 18h São Paulo (`FUSO`) and only reports the measurement.

**First run.** Measure again when building and reindex both tables if either is still above 5 times, outside attendance hours, recording before and after in the handoff.

**Rule and ADR.** The `data.md` line becomes "the logged suites' teardown measures and reindexes"; amend the 16/11 ADR. A missing database URL makes the teardown say so and skip, never fail the suite.

**Test.** Unit test of the pure decision (sizes in, reindex or not out, the 5 times line and the hours guard); one real run of the teardown on the next logged suite.

---

## Owner decisions (02/12)

Taken: P10 names approved; P12 dropped; P15 and P16 built directly without an approval step; P9 approved; P11 in both agents with the Instagram link in its own message and `LIMITS.persona` raised; P13 with a campaign message per agent, Natasha seeded with the chalet sequence.

Nothing open: P11 uses the owner's own example (02/12).

Taken in the review of 02/12 (night): P11 in 2 messages with his text unchanged and the link on its own line, SAIR out of this rule; P6 silence only while the sequence is going out; P13 reduced (one chalet variant by default, second chance and Confirmar dates; no per-agent message, no migration); P16 without the highlight layer tonight.

This package now has **NO migration**.

## Outside the code (before release)

- Supabase Pro and Vercel Pro if not done yet: Free has no automatic backup and pauses after a week idle; Hobby forbids commercial use (`docs/proximos-passos.md`, infra decisions). With Pro, turn on leaked password protection in Supabase Auth (the only real security advisor warning on 02/12).
- Postponed by the owner: WhatsApp media expiring in 60 days, backup on the VPS, routes still in shadow mode.
