# Entry screens share the login layout; full-screen flows use one width

Date: 2026-12-04. Status: accepted for review (owner's visual approval pending).

## Context

The owner signed up a test account on 04/12/2026 on a 2000px monitor and said: "você tá
usando como se fosse no mobile esse cadastro, não tem um padrão de width máximo?", and
that `/cadastro` "nem parece que é o mesmo design do login, que é algo bem mais bonito".
On the password page reached from the e-mail link he could not see what he typed.

There was no width standard. `/cadastro`, `/definir-senha` and `/recuperar-senha` were a
384px card centered on the canvas; the login (`docs/adr/2026-11-06-login-brand-panel.md`)
is a form column plus the brand panel to the screen edge. The montagem wizard used a
512px column (`max-w-lg`) and 672px on step 4; on a wide monitor it read as a phone.

## Decision

- **Entry screens use the login layout**, `components/TelaDeEntrada.tsx`: the grid, the
  form column (`max-w-sm`, the login's measure), the help line, the legal links and
  `PainelMarca`; `CabecalhoDaEntrada` is the big seal and the `text-entrada` title, kept
  inside each `form`. Login, `/cadastro` (form and "Confira seu e-mail") and
  `/definir-senha` use it. On a wide screen the brand panel takes the width, not the
  fields. On mobile it is what the login already does: the form, then the panel strip.
  The Terms acceptance checkbox and its links are unchanged.
- **Password field = `components/CampoSenha.tsx`** (the login's `CampoComAcao` with the eye,
  `sr-only` name, no autocorrect). Login and both fields of `/definir-senha` use it.
- `/definir-senha` lives in `components/DefinirSenha.tsx` with a `preview` prop, so
  `/design/definir-senha` shows the real screen without an e-mail link.
- **Full-screen flows without the menu use `max-w-fluxo`**, the `--container-fluxo`
  token (48rem, 768px) in `app/globals.css`: the measure of the agenda settings column,
  the existing centered settings form. Every montagem step uses it, so the progress rail
  never changes size (the rule the Campanhas assistant already follows), and the footer
  buttons sit on the same column instead of at the two screen edges. 768px still holds
  step 4's WhatsApp Web instructions and the QR side by side, the reason step 4 was wider.
  Mobile is unchanged: the column is the screen there.

## Consequences

- `/recuperar-senha` still has the old card. It was not in the owner's list; moving it is
  one wrapper (`TelaDeEntrada`) when he wants it.
- A new entry screen goes into `TelaDeEntrada`, never a copy of the grid; a new
  full-screen flow takes `max-w-fluxo` unless it has a side preview (Campanhas keeps
  `max-w-6xl` for its phone preview).
