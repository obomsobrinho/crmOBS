You continue the agent core at gate 1 (T3B-25). Run this chat on Opus. Chat with the owner in Portuguese (BR); code and docs in English; never an em dash or en dash.

Read first
- docs/nucleo-progresso.md: the sections "Gate 1 investigation", "Gate 1 replay", "Gate 1 result" and "Gate 1 follow-up" (last ones, 2026-12-21).
- docs/adr/2026-12-21-core-locks-from-the-first-regression-run.md and docs/adr/2026-12-20-sair-is-silence-and-media-resent-on-request.md.
- features/nucleo/testes/bancada/replay-rodadas.ts (the replay runner, launcher scripts/replay-rodadas-do-nucleo.mjs) and features/nucleo/regras/travas.ts.

Where it stands (2026-12-21, after commit 1a34b82; local commits, the last push was 5b1e462, the OBS persona already carries "a menos que peçam")
- The owner labeled the real rounds. On the 15 rounds the bench can measure: core now 7 certo (47%), today's engine 9 certo (60%). Gate 1 does not pass. `real` is NOT approved: nothing here is the owner's yes, and `clients.nucleo_modo` is never touched without his explicit yes.
- Files outside git: features/nucleo/testes/bancada/dados-reais/ (labels `rotulos-2026-12-17.jsonl`, rounds `rotulos-2026-12-17.rodadas.json`, the owner's sheets `gate1-rotular-*.md`, replays `replay-2026-12-21*.json`).
- OpenAI cap of the owner: US$ 0.15 spent (US$ 0.1495). The owner agreed to raise it by about US$ 0.50 only when he says so in chat (ask once before any paid run). The judge is advice only and is not needed here.

What is left, in order
1. Video not attached (needs a larger model: owner's call). On the two video rounds (6e24c670, d7b1f155) the core announces "segue o vídeo" and attaches nothing, even with the media catalog in the replay and the new check (`anunciouOuNegouMidia`, `semMarcaDeMidia`, in `trava`/`arrumar` of `modelo-do-nucleo.ts`). Find why the model does not call `enviar_midia` (tool list in `modelo-do-nucleo.ts`, the media block `blocoDeMidias` talks about the field `midia`, the core uses the tool: check that they agree), fix it, and prove it with the replay of the two rounds (`--so 6e24c670,d7b1f155`).
2. Locks for the other core errors. The owner's labels already hold the right behavior (answers in `rotulos-2026-12-17.jsonl`, `respostaCerta`, and his reasons in `gate1-rotular-motor-atual.md`); do not ask him again to decide what he already labeled. Per his global rule, a slip of the model that breaks a decided rule is held by code in `regras/travas.ts`, with tests in `travas.test.ts` and `testes/travas-no-turno.test.ts` and a line in the ADR above. Errors: a0535544, 5b311e1f, 282c3f92 (medical consultation: the contact is OBS selling WhatsApp attendance, never a consultation), 5a6ff817 and f5cb17b1 (the manager "Sara" rounds: ask the name and best time, then ask them to tell her that Tony from OBS will call), 4a778cfb (ask for a person AND say it is about the WhatsApp attendance), e27a6bd5 (no extra "a equipe volta segunda" after asking for a person). Only what the labels do not settle goes to the owner: write each doubt as one concrete question.
3. The greeting lock `soCumprimentou` is in (campaign turns only) but 56dcac78 now invents a fact ("vocês tinham me respondido que estão off-line"). Fix the note `SO_CUMPRIMENTO` so the reply states only what the origin block says, then prove it.
4. Replay all 17 rounds again (about US$ 0.07 with the cap raised), build the sheet of the changed replies, ask an Opus subagent to pre-read them as advice (obvious right, obvious wrong, doubt), and give the owner only the doubts to label. Then compute: core certo / rounds measured against today's engine 9 of the same rounds. The core needs to be at least equal (spec section 18, item 3) and then the owner's yes. Show the number; never decide the gate alone.
5. Waiting on the owner in parallel: reading cases C26 to C29; marking the 34 Aurora questions; whether C01, C03, C11, C24 and C25 also run on Aurora.

Rules
- A failing case is a finding for the owner, never a reason to edit a case or a grader.
- Never measure the core through OpenRouter. No paid call without the owner's cap. Real data only in dados-reais/ (gitignored). OBS only, never Giovanna Karolynna. Production read only. No migration, n8n change or `nucleo_modo` change without the owner.
- Subagents: Opus only for the pre-read of step 4; otherwise a smaller model.
- At each step's end: update docs/nucleo-progresso.md, one local commit (no AI footer), and at most 10 lines in Portuguese to the owner: what is done, what waits on him, what comes next.
