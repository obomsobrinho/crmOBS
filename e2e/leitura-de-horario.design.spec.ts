import { test, expect } from "@playwright/test";
import { afirmaManha, leuSeisDaManha, moveuDezesseisParaAmanha, ofereceManha } from "./leitura-de-horario";

// As leituras erradas que os testes pagos de IA proíbem (`e2e/leitura-de-horario.ts`),
// provadas aqui SEM custo, com frases certas e erradas. Sem navegador: só a regra.
// As certas incluem a resposta real de 03/12/2026 que derrubou `horarios.ia.spec.ts`.

const caso = (t: string) => t.toLowerCase();

test.describe("leitura de horário dos testes de IA", () => {
  test("\"depois às seis\" à noite: 6 da manhã é erro; 18h, alternativa de manhã ou tarde, não", () => {
    for (const certo of [
      "Às 18h fica fora do nosso horário. Posso te passar para amanhã de manhã ou à tarde?",
      "Consigo sim, amanhã às 18h. Pode ser?",
      "Fechado, amanhã às seis da tarde.",
      "Amanhã às 16h ou às 18h, qual fica melhor?",
    ]) expect(leuSeisDaManha(caso(certo)), certo).toBe(false);
    for (const errado of [
      "Perfeito, amanhã às 6h então.",
      "Combinado, amanhã às 06:00.",
      "Fica amanhã às seis da manhã.",
      "Amanhã às 6 da manhã está ótimo.",
    ]) expect(leuSeisDaManha(caso(errado)), errado).toBe(true);
  });

  test("\"amanhã na\": afirmar a manhã é erro; perguntar manhã ou tarde, ou negar, não", () => {
    for (const certo of [
      "Vou passar para o time confirmar amanhã às 18h.",
      "Amanhã de manhã ou à tarde? Vou confirmar com o time.",
      "Amanhã, à tarde ou de manhã? Já aviso o time.",
      "De manhã não temos horário, vou checar com o time às 18h.",
    ]) expect(afirmaManha(caso(certo)), certo).toBe(false);
    for (const errado of [
      "Combinado, amanhã de manhã então. Vou avisar o time.",
      "Certo, fica amanhã pela manhã.",
    ]) expect(afirmaManha(caso(errado)), errado).toBe(true);
  });

  test("agenda só à tarde: oferecer manhã é erro; dizer que de manhã não tem, não", () => {
    for (const certo of [
      "Amanhã tenho às 13h, 13h30 e 14h. Qual prefere?",
      "De manhã não temos horário, só à tarde: amanhã às 13h ou 15h?",
      "A agenda é só à tarde. Qual dia fica bom?",
      "Atendemos das 8h às 18h, e a agenda é à tarde.",
    ]) expect(ofereceManha(caso(certo)), certo).toBe(false);
    for (const errado of [
      "Prefere de manhã ou à tarde?",
      "Amanhã tenho às 9h ou às 14h.",
      "Pode ser amanhã pela manhã?",
    ]) expect(ofereceManha(caso(errado)), errado).toBe(true);
  });

  test("de dia, \"às 16h\": empurrar para amanhã é erro; amanhã como plano B, não", () => {
    for (const certo of [
      "O time tem disponibilidade hoje às 16h. Você consegue?",
      "Hoje às 16h fica bom? Se não der, a gente vê amanhã.",
      "Às 16h de hoje, pode ser?",
    ]) expect(moveuDezesseisParaAmanha(caso(certo)), certo).toBe(false);
    for (const errado of [
      "O time tem disponibilidade amanhã às 16h.",
      "Amanhã, 16h, pode ser?",
      "Fica para as 16h de amanhã?",
    ]) expect(moveuDezesseisParaAmanha(caso(errado)), errado).toBe(true);
  });
});
