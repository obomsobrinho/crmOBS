// Masking of third party personal data (T3B-24) with invented data only: an invented bakery and an
// invented clinic, no network, no real names, phones or addresses.
import { describe, expect, test } from "vitest";
import type { LinhaRotulada } from "./calibrar";
import { mascararLinha, mascararTerceiros, type TrocaDeNome } from "./mascarar-terceiros";

const TROCAS: TrocaDeNome[] = [
  { de: "José Almeida", para: "[pessoa 1]" },
  { de: "Maria Souza", para: "[pessoa 2]" },
  { de: "Padaria Trigo Dourado", para: "[empresa 1]" },
  { de: "Clínica Vida Nova", para: "[empresa 2]" },
];

describe("mascarar terceiros (T3B-24)", () => {
  test("hand written names: accent and case insensitive, whole words only", () => {
    expect(mascararTerceiros("O JOSE almeida ligou para a padaria trigo dourado.", TROCAS)).toBe(
      "O [pessoa 1] ligou para a [empresa 1].",
    );
    expect(mascararTerceiros("Jose Almeida pagou o bolo.", TROCAS)).toContain("[pessoa 1]");
    // A longer word that only starts with the name is not the name.
    expect(mascararTerceiros("Josefina AlmeidaTrail passthrough", TROCAS)).toBe("Josefina AlmeidaTrail passthrough");
    expect(mascararTerceiros("José AlmeidaSilva chegou", TROCAS)).toBe("José AlmeidaSilva chegou");
  });

  test("the longest troca wins and regex characters in a name are escaped", () => {
    const trocas: TrocaDeNome[] = [
      { de: "Marina", para: "[curto]" },
      { de: "Marina Souza", para: "[completo]" },
      { de: "Sra. Almeida", para: "[tratamento]" },
    ];
    expect(mascararTerceiros("A Marina Souza e a Marina vieram.", trocas)).toBe(
      "A [completo] e a [curto] vieram.",
    );
    expect(mascararTerceiros("A Sra. Almeida e a SraX Almeida vieram.", trocas)).toBe(
      "A [tratamento] e a SraX Almeida vieram.",
    );
  });

  test("patterns: phone, e-mail, CPF, CNPJ, CEP and street address are masked", () => {
    const texto =
      "Ligue (11) 98765-4321, +55 21 3456-7890 ou 11987654321; e-mail maria.inventada@exemplo.com.br; " +
      "CPF 123.456.789-09; CNPJ 12.345.678/0001-90; CEP 01310-100; mora na Rua das Flores, 123 no Centro.";
    const resultado = mascararTerceiros(texto, []);
    expect(resultado).not.toContain("98765");
    expect(resultado).not.toContain("3456-7890");
    expect(resultado).not.toContain("maria.inventada");
    expect(resultado).not.toContain("123.456.789-09");
    expect(resultado).not.toContain("12.345.678/0001-90");
    expect(resultado).not.toContain("01310-100");
    expect(resultado).not.toContain("Flores");
    expect(resultado).toContain("[telefone]");
    expect(resultado).toContain("[email]");
    expect(resultado).toContain("[cpf]");
    expect(resultado).toContain("[cnpj]");
    expect(resultado).toContain("[cep]");
    expect(resultado).toContain("[endereço]");
    expect(resultado).toContain("no Centro");

    expect(mascararTerceiros("Internacional +55 11 987654321 e fixo 11 3456 7890.", [])).toBe(
      "Internacional [telefone] e fixo [telefone].",
    );
    expect(mascararTerceiros("Moro na rua das acacias, 45.", [])).toBe("Moro na [endereço].");
  });

  test("prices and the company's own names are never masked", () => {
    const texto = "A OBS e o Tony da Atenda (O Bom Sobrinho) cobram R$ 150, ou R$ 99,90 por mês.";
    const trocas: TrocaDeNome[] = [...TROCAS, { de: "OBS", para: "[empresa]" }, { de: "Tony", para: "[pessoa]" }];
    expect(mascararTerceiros(texto, trocas)).toBe(texto);
  });

  test("a link stays exactly as it is, with numbers and a name inside it", () => {
    const link = "https://exemplo.com.br/jose-almeida/11987654321";
    const texto = `Veja ${link} ou ligue 11987654321.`;
    const resultado = mascararTerceiros(texto, TROCAS);
    expect(resultado).toContain(link);
    expect(resultado).toContain("ligue [telefone]");
    expect(resultado).not.toContain("https://[telefone]");
  });

  test("mascararLinha masks the conversation, the reply and respostaCerta and keeps the rest", () => {
    const linha: LinhaRotulada = {
      id: "c1",
      aba: "atendimento",
      origem: "dono",
      conversa: [
        { de: "cliente", texto: "Sou o José Almeida, ligo da Clínica Vida Nova: 11 98765-4321" },
        { de: "ia", texto: "Olá, José Almeida." },
      ],
      resposta: "Claro, José Almeida. Escreva para maria.inventada@exemplo.com.br por R$ 99,90.",
      rotulo: "certo",
      respostaCerta: "A Padaria Trigo Dourado confirma a encomenda da Maria Souza.",
    };

    const antes = JSON.stringify(linha);
    const mascarada = mascararLinha(linha, TROCAS);

    expect(JSON.stringify(linha)).toBe(antes);
    expect(mascarada.id).toBe("c1");
    expect(mascarada.rotulo).toBe("certo");
    expect(mascarada.aba).toBe("atendimento");
    expect(mascarada.origem).toBe("dono");
    expect(mascarada.conversa[0]?.texto).not.toContain("José Almeida");
    expect(mascarada.conversa[0]?.texto).not.toContain("98765");
    expect(mascarada.conversa[1]?.texto).toBe("Olá, [pessoa 1].");
    expect(mascarada.resposta).toContain("[pessoa 1]");
    expect(mascarada.resposta).toContain("[email]");
    expect(mascarada.resposta).toContain("R$ 99,90");
    expect(mascarada.respostaCerta).toBe("A [empresa 1] confirma a encomenda da [pessoa 2].");

    const semCerta: LinhaRotulada = { ...mascarada, respostaCerta: undefined };
    delete semCerta.respostaCerta;
    expect(mascararLinha(semCerta, TROCAS)).not.toHaveProperty("respostaCerta");
  });

  test("a listed third party link is masked, any other link stays", () => {
    const trocas = [{ de: "https://agenda.exemplo.com/PadariaTrigo", para: "(link)" }];
    const texto = "Peça em https://agenda.exemplo.com/PadariaTrigo ou veja https://www.obomsobrinho.com.br/atenda";
    expect(mascararTerceiros(texto, trocas)).toBe("Peça em (link) ou veja https://www.obomsobrinho.com.br/atenda");
  });
});
