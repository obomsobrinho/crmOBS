import { describe, expect, it } from "vitest";
import { AGENDA_PADRAO } from "@/lib/agenda";
import { comPrecos, paraEditar, paraSalvar } from "./editaveis";
import { fonteDaMemoriaAgenda } from "./fonte";

const SERVICOS = [
  { id: 1, nome: "Exame", duracaoMin: 30 },
  { id: 2, nome: "Ajuste", duracaoMin: 15 },
];
const PRECOS = { 1: 25000, 2: null };

describe("o valor do serviço no corpo do salvar da agenda", () => {
  it("a montagem (sem o campo) não envia preco", () => {
    for (const s of paraSalvar(SERVICOS.map(paraEditar))) expect(s).not.toHaveProperty("preco");
  });

  it("leitura de valores que falhou: a lista não tem preco e nada é enviado", () => {
    const lista = comPrecos(SERVICOS, null);
    for (const s of lista) expect(s.preco).toBeUndefined();
    for (const s of paraSalvar(lista)) expect(s).not.toHaveProperty("preco");
  });

  it("só vai o que mudou nesta tela: trocar, apagar e um serviço novo", () => {
    const [exame, ajuste] = comPrecos(SERVICOS, PRECOS);
    for (const s of paraSalvar([exame, ajuste])) expect(s).not.toHaveProperty("preco");
    expect(paraSalvar([{ ...exame, preco: 30000 }])[0].preco).toBe(30000);
    expect(paraSalvar([{ ...exame, preco: null }])[0].preco).toBeNull();
    const novo = { id: null, chave: "n", nome: "Novo", duracao: "30" };
    expect(paraSalvar([novo])[0]).not.toHaveProperty("preco");
    expect(paraSalvar([{ ...novo, preco: 500 }])[0].preco).toBe(500);
    // Digitado e apagado: um serviço de mesmo nome fora da agenda não perde o preço.
    expect(paraSalvar([{ ...novo, preco: null }])[0]).not.toHaveProperty("preco");
  });

  it("salvar sem preco mantém o gravado", async () => {
    const fonte = fonteDaMemoriaAgenda({
      linhas: [],
      bloqueios: [],
      servicos: SERVICOS,
      precos: PRECOS,
      hours: {} as never,
      config: AGENDA_PADRAO,
      agora: 0,
    });
    const r = await fonte.salvarConfig(AGENDA_PADRAO, paraSalvar(SERVICOS.map(paraEditar)));
    expect(r.ok && r.servicos.map((s) => s.preco)).toEqual([25000, null]);
  });
});
