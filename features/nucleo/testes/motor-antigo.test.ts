import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, vi } from "vitest";

// Golden trace of the current engine (docs/nucleo-plano-fase-1.md, C): without the `nucleo`
// parameter, `processTurn` must do exactly what it did in `nucleo/fase-0`, before the refactor.
// Every query, after() callback, WhatsApp send, model request and return value, per scenario of
// the failures recorder (scripts/falhas/). The fixture was recorded by running THIS file on the
// fase-0 code with `GRAVAR_TRACO=1`. Change it only when the engine is meant to behave differently.

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/service", () => import("../../../scripts/falhas/svc-falso"));
vi.mock("@/lib/evolution", () => import("../../../scripts/falhas/evolution-falsa"));
vi.mock("next/server", () => import("../../../scripts/falhas/next-server-falso"));

const REFERENCIA = new URL("./motor-antigo.traco.json", import.meta.url);

test("the current engine does exactly what it did before the core", { timeout: 60_000 }, async () => {
  // The prompt carries today's date and the scenarios compute ages from now: the clock is fixed.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-11T15:00:00Z") });
  vi.stubEnv("TRACO", "1");
  const { conferir } = await import("../../../scripts/falhas/main");
  const resultados = await conferir();
  vi.useRealTimers();
  vi.unstubAllEnvs();

  const semDuracoes = JSON.parse(JSON.stringify(resultados, (k, v) => (/(Ms|_ms)$/.test(k) ? undefined : v)));
  if (process.env.GRAVAR_TRACO) writeFileSync(REFERENCIA, JSON.stringify(semDuracoes, null, 1) + "\n");
  expect(semDuracoes).toStrictEqual(JSON.parse(readFileSync(REFERENCIA, "utf8")));
});
