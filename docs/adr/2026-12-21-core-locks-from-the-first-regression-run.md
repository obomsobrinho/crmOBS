# Core locks from the first regression run

- Date: 2026-12-21
- Status: Accepted (technical; the behaviors were already decided by the owner)
- Area: agent-ai

## Context
The first full paid run of the agent core (2026-12-17, gpt-5.4-mini, 5 runs per case) passed 9 of the 21 regression
cases. Four are not measurable by the runner (C19, C21, C22, C23) and eight failed in at least one run: C03, C04, C07,
C10, C11, C16, C17, C25. The rules were already in the prompt; the model broke them in some of the runs. One more prompt
line does not make a rule hold every time, code does.

## Decision
The pure rules live in `features/nucleo/regras/travas.ts` and run only in the core path. Today's engine is unchanged.

- **C03, price only the customer named.** A number that no source of the company, tool, order or line of ours brought is
  cut from the reply when the sentence still reads well; otherwise the model gets its one retry.
- **C04, automatic sender.** Every message of the round signed by a robot: no help request, no promise of return.
- **C07, C10, booking.** A free time the person wrote is always among the offers. "Pode" books only when our last line
  offered exactly one choosable time; an hour alone books only when every choosable option read there is on one day.
  An expired option uses the live offer of the same slot, and the refusal says which `ver_horarios` call to make.
- **C11, refusal plus goodbye.** The fixed closing line goes out whatever the model wrote.
- **C16, an open request is told once.** Sentences that narrate it leave the reply. When the round brings a new question,
  "vou ver com a equipe" may be the whole answer and stays (C02). The return sentence is said once per waiting request.
- **C17, team says yes to a held slot.** Booking that slot confirms the same row, with the fixed sentence.
  Calling the team again about the slot they just answered is refused, and a reply about that hour with nothing recorded
  gets the retry.
- **C25, what was already answered.** Asking what was agreed opens no second request; a link announced and not written
  gets the retry. A request opened by the closing has origin `cliente` when the person asked for someone.

Added the same day, after the run on the direct OpenAI route:

- **C03, the team's order is the answer.** An orientation round never calls the team again (same rule as the current
  engine's `retomada`), and a value the order released ("pode fazer 170") that the reply left out gets the retry.
- **C09, cancel.** The one appointment the person names is marked by code, which only asks. A bare yes to our single
  question about that appointment, right after the cancel request, cancels it by code. Any doubt stays with the model:
  a mark already there, two appointments named, a reminder in between.
- **C10, quoted offer.** Picking from a quoted offer that expired ("o segundo") tells the model which slot to read again.
- **C13, hours after closing.** Asked about today's hours with the company closed, a reply that does not say when it opens
  gets the fixed return sentence.
- **C25, how to test.** "Como faço pra testar?" is answered with the trial link the company wrote, with no request opened.

A help request opened by the code (model failure, reply held by the check) is never refused by these locks.
No case and no grader was edited.

## Consequences
- Rules in Portuguese text can miss a wording. A miss leaves the reply as the model wrote it; a new wording enters with
  its case in `travas.test.ts`.
- Still one retry per turn: two different slips in the same reply may leave the second one.

## Evidence
- Offline replay of the 2026-12-17 answers through the new code, original graders, no model call: no case got worse, and
  C03, C04, C10, C11, C16, C17 and C25 pass more runs than before. A replay cannot show what the model does after a retry.
- Paid run through OpenRouter (`openai/gpt-5.4-mini`, 5 runs per case, US$ 0.75 with the reruns): C03, C04, C07, C10, C11
  and C16 went to 5 of 5. C17 got 3 of 5 and C25 1 of 5. C09 got 1 of 5 and C12 3 of 5; both had 5 of 5 before.
- **OpenRouter is not a faithful route for the production model.** The first request of C05, C12 and C16 is byte for byte
  the one of the 2026-12-17 code, yet every turn counts 81 input tokens fewer there and the model almost stops calling
  tools: C05 from 6 of 10 turns to 0, C16 from 12 of 20 to 1. Azure, no required parameters and explicit effort none gave
  the same zero. So C09, C12, C17 and C25 are not settled by this run: the gate needs the direct OpenAI route.
- The bench column drops `parallel_tool_calls` when the model does not declare it; with `require_parameters` it was a 404.
- Paid runs on the direct OpenAI route (US$ 1.48 of the US$ 2 cap, 5 runs per case). First run, before the added locks:
  C12 and C17 at 5 of 5; C09 4, C10 4, C13 3 and C25 0. After them, 15 of the 17 measurable cases had 5 of 5 in their last
  run. C03 passed the 4 runs that finished (a 503 of the provider stopped the fifth); it had 2 of 5 before its lock.
  C25 passed 3, failed 1, and a 503 stopped 1.
- The C25 failure left is reply 3 saying "o valor sai depois do diagnóstico com o time". The grader refuses any mention of
  the team there; the OBS prompt teaches that very sentence for bespoke work. Not treated: it is the owner's reading.

## Gate 1 locks (2026-12-22, owner's labels on the replay)

All in `regras/travas.ts`, only in a campaign turn (the turn carries the robot block), with no company or person name in
code. Instruction before the first call, one retry after; the team tool is refused where the table says so.

- **Taken for a customer** (the contact asks which doctor or service we want, or offers to book us): clarify who writes
  and why, not a booking, ask if they look after the subject. No team tool. Off when the sent campaign itself offers the
  recipient an appointment, when the contact speaks in the first person, or when the batch looks automated.
- **Did not get the message** (the whole round is that): explain who and why from the origin block. No team tool.
- **Referral**: ask name and best time; once given, ask them to tell that person we will get in touch. No help request.
- **Asking them for a person** says what it is about, and never carries our team's return sentence.
- A robot the system already identified opens no help request.
- The reply to a bare greeting claims nothing about earlier replies or away notices (retry).

Limits: text rules miss wordings; a missed one leaves the reply as written. A robot that only the model recognizes can
still open a request through the tool. Proven with fake models only, not yet with the real one.

## Locks after the paid replay (2026-12-22)

- **Plain yes to the campaign** (`soConfirmou`): goes on without calling the team.
- **Round made only of automatic texts** (`loteDeRobo`): opens no help request, even when the system had not identified it.
- **Clarifications** carry no sales claim, and the reply to a greeting says who writes and what the company does.
- **C05** (`lembreteDeOutraEmpresa`): another business's reminder never books, unless the contact has an appointment here.
- **C25** (`soDisseQueJaEstaComOTime`): a question is not answered with "it is with the team".
- **C07** (`ofereceuOlharSemOlhar`): with the day already said, offering to look at the agenda gets the retry.
- **C09** (`disseQueVaiMarcar`): "vou marcar" with nothing booked gets the retry.

Evidence: "Gate 1, overnight run, 2026-12-22" in `docs/nucleo-progresso.md`.
