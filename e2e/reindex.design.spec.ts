import { test, expect } from "@playwright/test";
import { decidirReindex, horaSP, LIMITE_DO_INCHACO } from "./reindex-regra";

// A regra pura do reindex automático (P17, 02/12/2026): a linha de 5 vezes e o horário
// de atendimento. O teardown de verdade (`e2e/reindex.teardown.ts`) roda depois das
// suítes com login.
const NOITE = Date.parse("2026-12-02T02:00:00-03:00");
const DIA = Date.parse("2026-12-02T10:00:00-03:00");
const tam = (chat: number, conv: number) => [
  { nome: "chat_messages", tabela: 100, indices: chat * 100 },
  { nome: "conversations", tabela: 100, indices: conv * 100 },
];

test.describe("reindex depois das suítes que gravam em produção", () => {
  test("acima de 5 vezes em qualquer tabela, fora do horário, reindexa", () => {
    expect(LIMITE_DO_INCHACO).toBe(5);
    const d = decidirReindex(tam(3.75, 9.08), NOITE);
    expect(d.acima).toEqual(["conversations"]);
    expect(d.razoes).toEqual({ chat_messages: 3.75, conversations: 9.08 });
    expect(d.reindexar).toBe(true);
  });
  test("5 vezes exatas não reindexa; abaixo também não", () => {
    expect(decidirReindex(tam(5, 5), NOITE).reindexar).toBe(false);
    expect(decidirReindex(tam(1.2, 1.58), NOITE).reindexar).toBe(false);
  });
  test("no horário de atendimento (8h às 18h, São Paulo) só mede", () => {
    const d = decidirReindex(tam(7.3, 10.3), DIA);
    expect(d.emAtendimento).toBe(true);
    expect(d.acima).toEqual(["chat_messages", "conversations"]);
    expect(d.reindexar).toBe(false);
    expect(decidirReindex(tam(7.3, 10.3), Date.parse("2026-12-02T18:00:00-03:00")).reindexar).toBe(true);
    expect(decidirReindex(tam(7.3, 10.3), Date.parse("2026-12-02T07:59:00-03:00")).reindexar).toBe(true);
  });
  test("a hora vem de São Paulo, não do relógio da máquina", () => {
    expect(horaSP(Date.parse("2026-12-02T13:00:00Z"))).toBe(10);
    expect(horaSP(Date.parse("2026-12-02T03:00:00Z"))).toBe(0);
  });
  test("tabela vazia não divide por zero", () => {
    expect(decidirReindex([{ nome: "conversations", tabela: 0, indices: 8192 }], NOITE).razoes.conversations).toBeNull();
  });
});
