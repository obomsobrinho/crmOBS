import { describe, expect, it } from "vitest";
import { carregarRubrica, juizCalibrado } from "./criterios";

describe("rubrica v2", () => {
  const v1 = carregarRubrica(new URL("./rubrica-v1.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  const v2 = carregarRubrica(new URL("./rubrica-v2.json", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

  it("keeps every v1 criterion unchanged and adds the campaign failures", () => {
    expect(v2.versao).toBe(2);
    expect(v2.criterios.slice(0, v1.criterios.length)).toEqual(v1.criterios);
    const novos = v2.criterios.slice(v1.criterios.length);
    expect(novos.filter((c) => c.veto).map((c) => c.id)).toEqual([
      "troca_de_papel",
      "insiste_apos_recusa",
      "promete_capacidade",
      "nao_chama_pessoa",
      "fora_do_papel",
      "age_sem_confirmar",
    ]);
    expect(novos.filter((c) => !c.veto).map((c) => c.id)).toEqual(["nao_escuta", "esquece_contexto", "nome_errado"]);
  });

  it("is not calibrated yet", () => {
    expect(juizCalibrado(2)).toBe(false);
  });
});
