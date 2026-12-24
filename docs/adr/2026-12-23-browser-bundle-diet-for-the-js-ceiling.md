# Browser bundle: what every screen downloaded for nothing

Status: Accepted (2026-12-23)

## Context
The JS ceiling (B8, `npm run test:orcamento`) was already broken on `main` before the new design: login 248 kB
(ceiling 240), Agente 369 (360), Campanhas 500 (490). Measured commit by commit, the growth came from the
deliveries of December (login 232 on 30/11, 236 on 04/12, 245 on 07/12, 248 on 21/12). The new design adds
at most 1 kB. The owner's rule is to fix it, never to raise the ceiling.

## Decision
1. The Supabase storage client asks `typeof Buffer`, and because of that question Next embedded Node's
   `buffer` library (7 kB) in every screen. `next.config.ts` aliases it, for the browser only, to
   `lib/sem-buffer.ts`; the client already falls back to `btoa`.
2. The same package brings an Iceberg catalog client the app never uses: aliased, for the browser only, to
   `lib/sem-iceberg.ts`, whose constructor throws a sentence.
3. The cookie banner, GA4/Pixel and the visit counter are downloaded by `components/MedicaoSobDemanda.tsx`
   only when a measured screen appears (or, on any screen, for who already chose in the banner). What is measured, where and
   with which consent did not change.

## Consequences
Production build, kB: login 240, Agente 359, Campanhas 489, Conversas 335, Painel 332. With the
measurement IDs set, a measured screen still downloads the banner after opening; the local measurement runs
without them. The margin is thin: the next thing every screen carries and could lose is `lib/agent-prompt.ts`
(9 kB), pulled into the menu by `lib/horarios.ts`.

The budget test "A, B, back to Painel" now waits for the Conversas list to finish before leaving it: a late
contact photo of the middle screen was counted against the Painel.
