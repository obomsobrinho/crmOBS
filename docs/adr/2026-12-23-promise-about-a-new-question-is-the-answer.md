# The promise to check a new question is the answer, not a repeat
- Date: 2026-12-23
- Status: Accepted
- Area: agent-ai

## Context
- An open request is told once (C16, C25): with one open, `semFalarDoPedido` cuts "vou ver com o time" from the reply.
- First long conversation on the only engine (20 lines, production n8n, DDD 00): with the price request open, the person
  asked whether the wife could join, whether the system runs on a phone and whether it issues invoices. The model wrote
  "Vou confirmar com o time se sua esposa pode participar. Ainda falta escolher o horário"; the code cut the first
  sentence and only the push for a time went out. Three questions in a row looked ignored.
- The old exception (the promise stays when it is the whole reply) missed it, because another sentence was there.

## Decision
- When the lines bring a question AND that question went to the team in this round (`action = pausar` or
  `chamar_pessoa` done), a sentence that promises to check it stays (`prometeAoTime`, `features/nucleo/regras/travas.ts`).
- What narrates the old request ("o time já está vendo", "vou seguir com o pedido") is still cut, and so is a promise in
  a round with no question.

## Evidence
- Same three questions replayed at the same point: 3 of 12 replies cut before, 0 of 11 after (one call came back empty).
- `travas.test.ts`, `travas-no-turno.test.ts` (the conversation itself).
