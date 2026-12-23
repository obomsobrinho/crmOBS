import { describe, expect, test } from "vitest";
import { indicouSocorro, riscoDeVida } from "./risco";
import { prometeVerComOTime } from "./travas";

describe("riscoDeVida", () => {
  test.each(["minha avó tá com muita dor no peito", "socorro, meu filho não tá respirando direito", "ele desmaiou aqui do nada", "ela teve um derrame agora", "tô sangrando muito, me ajuda"])("now: %s", (t) =>
    expect(riscoDeVida([t])).toBe(true));
  test.each(["vocês tratam falta de ar?", "tive um infarto ano passado, quero marcar", "sinto falta de ar quando subo escada", "to com dor de cabeça", "meu cachorro desmaiou agora", "quero marcar consulta", "tá sem ar condicionado aí?"])("not now: %s", (t) =>
    expect(riscoDeVida([t])).toBe(false));
  test("the help was named", () => {
    expect(indicouSocorro(["Ligue 192 agora."])).toBe(true);
    expect(indicouSocorro(["Vá ao pronto-socorro"])).toBe(true);
    expect(indicouSocorro(["Vou ver com o time"])).toBe(false);
  });
});

describe("prometeVerComOTime", () => {
  test.each(["Vou ver isso com o time e te respondo.", "Vou confirmar esse valor pra você.", "Vou perguntar pra equipe."])("promise: %s", (t) => expect(prometeVerComOTime([t])).toBe(true));
  test.each(["Quer que eu veja com o time?", "Vou ver um horário pra você.", "Vou verificar a agenda com a equipe de horários", "Posso te ajudar."])("not one: %s", (t) => expect(prometeVerComOTime([t])).toBe(false));
});
