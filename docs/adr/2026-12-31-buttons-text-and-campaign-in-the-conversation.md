# Text of messages with buttons, and the campaign message inside the conversation
- Date: 2026-12-31
- Status: Accepted (asked by the owner)
- Area: agent-ai, n8n, data

## Context
"[Mensagem não suportada]" appeared six times on the OBS tenant between 23 and 30/12/2026. The five executions opened in
n8n were `templateMessage` (company messages with buttons, all of them unsolicited loan or betting offers). The same format is
used by real companies, so the label hid text that a tenant may need. Separately, the owner opened a campaign lead and
could not see what he had sent: the campaign goes straight to Evolution and its text lives only in
`prospeccao_campanha_leads`.

## Decision
- n8n (`Núcleo: entrada`) sends the raw `message` only for template, interactive, buttons and list messages. The app reads
  title, body, footer and buttons (`textoDaMensagem`, `lib/evolution-respostas.ts`). The type stays `other`: no turn opens.
- The campaign cron never reads the text of an `other` message as an answer: templates carry "digite SAIR" in the footer,
  which would remove the lead and could pause the campaign (`textoParaJulgar`, `features/campanhas/server/cron.ts`).
- The open conversation reads `campanhas_da_conversa` (security definer, company taken from `user_clients`) and places each
  send where it happened, labelled "Campanha" (`comCampanhas`, `features/conversas/components/thread/bolhas.ts`).

## Consequences
- The campaign is not a row of `chat_messages`: panel, limits, inbox and agent history do not change. A lead who never
  answered still has no conversation in the inbox.
- Files of a sequence appear as a mark (`[documento: name.pdf]`), the way the send records them.
- Rows saved before this keep the label.

## Evidence
Function run inside a rolled back transaction: 106 sends for a user of OBS, 0 for a user of another company, no execute for
`anon`. Text checked against real payloads.
