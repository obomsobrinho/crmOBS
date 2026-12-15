import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";

// Phase 3 guards by source (sem-login, no database): deleting a contact or a
// memory and flipping the health switch are owner only, enforced in the route
// through sessaoDaRota, never by hiding a button.
const ler = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");

test("D27 so o dono apaga o contato (route guard)", () => {
  const apagar = ler("app/api/contacts/[id]/apagar/route.ts");
  expect(apagar).toContain("sessaoDaRota");
  expect(apagar).toMatch(/dono:\s*"/);
  expect(apagar).toContain('eq("client_id", mine.id)');
  expect(apagar).toContain("404");
  expect(apagar).toContain("apagar_contato");
  expect(apagar).toContain("confirmacao");

  const memorias = ler("app/api/contacts/[id]/memorias/route.ts");
  expect(memorias).toContain("sessaoDaRota");
  expect(memorias).toMatch(/dono:\s*"/);
  expect(memorias).toContain('eq("client_id", mine.id)');
  expect(memorias).toContain("nucleo_apagar_memoria");

  const saude = ler("app/api/clients/[id]/saude/route.ts");
  expect(saude).toContain("sessaoDaRota");
  expect(saude).toMatch(/dono:\s*"/);
  expect(saude).toContain("nucleo_apagar_memorias_de_saude");
});
