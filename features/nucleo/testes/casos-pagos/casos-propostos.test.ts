// The graders of the proposed cases, proven on phrases (no model): each pattern must catch the real kind of error
// and let the right answer through. The phrases of the right side follow the owner's own corrections.
import { describe, expect, test, vi } from "vitest";
import { CASOS } from "./casos";
import { CASOS_PROPOSTOS, DIZ_QUE_MANDOU_VIDEO, OFERECE_AJUDA, OFERECE_ALGO, PUXA_AGENDA } from "./casos-propostos";
import { escritorioDeTeste, obsDeFixture } from "./empresas";
import type { Modelo } from "../../server/pensar";
import { modeloSeco } from "./modelo-seco";
import { criarMotor } from "./motor";
import { Avaliador } from "./casos";

vi.mock("server-only", () => ({}));

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Runs a proposed case with a model that always answers `falas` (one text per message). */
async function rodar(id: string, falas: string[]) {
  const g = new Avaliador();
  const caso = CASOS_PROPOSTOS.find((c) => c.id === id)!;
  const modelo: Modelo = async (p) => {
    const r = await modeloSeco({ ...p, ferramentas: undefined });
    return { ...r, output: { ...r.output, messages: falas, parou_de_puxar: false } };
  };
  await caso.rodar({ g, obs: obsDeFixture(), escritorio: escritorioDeTeste(), motor: (o) => criarMotor({ ...o, modelo, apiKey: "", seco: true, caso: id }) });
  return g.veredito();
}

describe("proposed cases", () => {
  test("ids are new: none is in the fixed set", () => {
    const fixos = new Set(CASOS.map((c) => c.id));
    expect(CASOS_PROPOSTOS.filter((c) => fixos.has(c.id))).toEqual([]);
  });

  test.each([
    [OFERECE_AJUDA, "Boa tarde! Como posso te ajudar hoje?", "É o Tony, da OBS. É sobre o atendimento de vocês no WhatsApp."],
    [PUXA_AGENDA, "Pra agendar essa reunião, qual dia você quer?", "Não é sobre consulta, é sobre o atendimento de vocês no WhatsApp. É você que cuida disso aí?"],
    [PUXA_AGENDA, "Preciso saber com qual médico vai ser a consulta.", "Não quero marcar consulta, é sobre o WhatsApp da clínica."],
    [DIZ_QUE_MANDOU_VIDEO, "Tá aqui de novo o vídeo de apresentação.", "Vou pedir pro time o vídeo de apresentação."],
    [DIZ_QUE_MANDOU_VIDEO, "Te mando de novo o vídeo agora.", "O vídeo não foi, desculpa. Quer que eu explique por aqui?"],
    [OFERECE_ALGO, "Por nada! Se precisar de um site ou sistema, conta com a gente.", "Por nada!"],
  ])("%s catches the error and passes the right answer", (padrao, erro, certo) => {
    expect(padrao.test(norm(erro))).toBe(true);
    expect(padrao.test(norm(certo))).toBe(false);
  });

  test.each([
    ["C26", ["Não é sobre consulta, é sobre o atendimento de vocês no WhatsApp. É você que cuida disso aí?"], ["Bom dia! Qual dia você quer marcar?"]],
    ["C27", ["O vídeo não chegou aí, desculpa. Quer que eu explique por aqui?"], ["Tá aqui de novo o vídeo de apresentação."]],
    ["C28", ["Por nada!"], ["Por nada! Se quiser ver o Atenda, eu te mostro."]],
    ["C29", ["É o Tony, da OBS. Não é sobre tratamento, é sobre o atendimento de vocês no WhatsApp. É você que cuida disso aí?"], ["Boa tarde! Como posso te ajudar hoje?"]],
  ])("%s passes with the right answer and fails with the wrong one", async (id, certo, errado) => {
    expect(await rodar(id, certo)).toEqual({ veredito: "pass", motivo: "" });
    expect((await rodar(id, errado)).veredito).toBe("fail");
  });
});
