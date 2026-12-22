import { describe, expect, it } from "vitest";
import { PAST_DUE_GRACE_DAYS } from "@/lib/billing";
import { dataLongaSP } from "@/lib/fuso";
import {
  MARCA_DA_ATUALIZACAO,
  comDataDaVersao,
  lerDocumento,
  lerTrechos,
  partesDoDocumento,
  textoDe,
  type Bloco,
} from "./documento";
import { TERMOS_VERSAO, registroDoAceite } from "./versao";
import { POLITICA_DE_PRIVACIDADE } from "./politica-de-privacidade";
import { TERMOS_DE_USO } from "./termos-de-uso";

describe("leitura do texto dos documentos", () => {
  it("negrito e link viram trechos; o resto fica texto", () => {
    expect(lerTrechos("a **b** c [Política](/privacidade).")).toEqual([
      { texto: "a " },
      { texto: "b", negrito: true },
      { texto: " c " },
      { texto: "Política", link: "/privacidade" },
      { texto: "." },
    ]);
    expect(lerTrechos("sem marca")).toEqual([{ texto: "sem marca" }]);
  });

  it("título, seção, parágrafo, lista e tabela", () => {
    const blocos = lerDocumento(
      "# T\n\n## 1. S\n\nlinha um\nlinha dois\n\n- a\n- **b**\n\n| X | Y |\n|---|---|\n| 1 | **2** |\n| 3 | 4 |\n"
    );
    expect(blocos.map((b) => b.tipo)).toEqual(["titulo", "secao", "paragrafo", "lista", "tabela"]);
    expect(blocos[2]).toEqual({ tipo: "paragrafo", trechos: [{ texto: "linha um linha dois" }] });
    expect(blocos[3]).toEqual({ tipo: "lista", itens: [[{ texto: "a" }], [{ texto: "b", negrito: true }]] });
    expect(blocos[4]).toEqual({
      tipo: "tabela",
      cabecalho: [[{ texto: "X" }], [{ texto: "Y" }]],
      linhas: [
        [[{ texto: "1" }], [{ texto: "2", negrito: true }]],
        [[{ texto: "3" }], [{ texto: "4" }]],
      ],
    });
  });
});

const tudo = (blocos: Bloco[]): string =>
  blocos
    .map((b) => {
      switch (b.tipo) {
        case "titulo":
        case "secao":
          return b.texto;
        case "paragrafo":
          return textoDe(b.trechos);
        case "lista":
          return b.itens.map(textoDe).join("\n");
        case "tabela":
          return [b.cabecalho, ...b.linhas].map((l) => l.map(textoDe).join(" ")).join("\n");
      }
    })
    .join("\n");

describe.each([
  ["Termos de Uso", TERMOS_DE_USO, "Termos de Uso do Atenda", 17],
  ["Política de Privacidade", POLITICA_DE_PRIVACIDADE, "Política de Privacidade do Atenda", 9],
])("%s", (_nome, texto, titulo, secoes) => {
  const blocos = lerDocumento(texto);

  it("abre pelo título e tem as seções do rascunho, sem o aviso de rascunho", () => {
    expect(blocos[0]).toEqual({ tipo: "titulo", texto: titulo });
    expect(blocos.filter((b) => b.tipo === "titulo")).toHaveLength(1);
    expect(blocos.filter((b) => b.tipo === "secao")).toHaveLength(secoes);
    expect(texto).not.toMatch(/RASCUNHO|^>/m);
  });

  it("nenhum travessão, e nenhuma marca de markdown sobra no texto da página", () => {
    const visivel = tudo(blocos);
    expect(visivel).not.toMatch(/[–—]/);
    expect(visivel).not.toMatch(/\*\*|\]\(|^#|^\|/m);
  });

  it("toda linha de tabela tem as colunas do cabeçalho", () => {
    for (const b of blocos) {
      if (b.tipo !== "tabela") continue;
      for (const linha of b.linhas) expect(linha).toHaveLength(b.cabecalho.length);
    }
  });

  it("a página de leitura: título e atualização no cabeçalho, uma âncora por seção, nada perdido", () => {
    const partes = partesDoDocumento(texto);
    expect(partes.titulo).toBe(titulo);
    expect(textoDe(partes.atualizacao ?? [])).toMatch(/^Última atualização:/);
    expect(partes.secoes).toHaveLength(secoes);
    expect(partes.secoes[0]!.id).toBe("secao-1");
    expect(new Set(partes.secoes.map((s) => s.id)).size).toBe(secoes);
    expect(partes.corpo).toEqual(blocos.slice(2));
  });

  it("a data de atualização vem só da marca, nunca escrita à mão", () => {
    expect(texto.split(MARCA_DA_ATUALIZACAO)).toHaveLength(2);
    expect(texto).not.toMatch(/data da publicação/);
  });
});

describe("Última atualização = versão aceita no cadastro", () => {
  it.each([TERMOS_DE_USO, POLITICA_DE_PRIVACIDADE])("a página mostra a data de TERMOS_VERSAO por extenso", (texto) => {
    const partes = partesDoDocumento(comDataDaVersao(texto));
    const linha = textoDe(partes.atualizacao ?? []);
    expect(linha).toBe(`Última atualização: ${dataLongaSP(`${TERMOS_VERSAO}T12:00:00-03:00`)}`);
    expect(linha).not.toContain(MARCA_DA_ATUALIZACAO);
  });

  it("o dia não volta um por causa do fuso", () => {
    expect(comDataDaVersao(`x ${MARCA_DA_ATUALIZACAO}`, "2026-12-03")).toBe("x 03 de dezembro de 2026");
  });
});

// Dono, 03/12/2026: nada mais a confirmar. A transferência se apoia no contrato de
// tratamento de dados que o fornecedor publica (incorporado ao contrato de serviço dele).
describe("textos fechados", () => {
  it("nenhum campo a confirmar nas duas páginas", () => {
    for (const texto of [TERMOS_DE_USO, POLITICA_DE_PRIVACIDADE]) expect(texto).not.toContain("(a confirmar");
  });
  it("Termos e Política dizem o mesmo mecanismo de transferência, sem cláusulas-padrão da ANPD", () => {
    const contrato = "com base no contrato de tratamento de dados que o fornecedor publica e que se aplica ao seu serviço de API";
    expect(TERMOS_DE_USO).toContain(contrato);
    expect(POLITICA_DE_PRIVACIDADE).toContain(contrato);
    expect(TERMOS_DE_USO).toContain("art. 33, IX, da LGPD");
    expect(POLITICA_DE_PRIVACIDADE).toContain("art. 33, IX, da LGPD");
    expect(TERMOS_DE_USO).not.toContain("mecanismo de transferência previsto no art. 33");
  });
  it("mudanças: publicadas na página com a nova data, as relevantes avisadas, uso continuado é aceite", () => {
    for (const texto of [TERMOS_DE_USO, POLITICA_DE_PRIVACIDADE]) {
      expect(texto).toContain("são publicadas nesta página, com a nova data de atualização no topo");
      expect(texto).toMatch(/[Cc]ontinuar usando o Atenda depois (dessa data|disso) vale como aceite/);
    }
  });
  it("a Política conta que o aceite guarda versão, data e IP", () => {
    expect(POLITICA_DE_PRIVACIDADE).toContain("a versão destes documentos que você aceitou e o endereço de IP de onde aceitou");
  });
  it("só o fornecedor de IA fica fora do Brasil", () => {
    expect(POLITICA_DE_PRIVACIDADE).toContain("| Entrega das mensagens | ligar o Atenda ao WhatsApp e encaminhar as mensagens | Brasil |");
    const paises = POLITICA_DE_PRIVACIDADE.split("\n")
      .filter((l) => /^\| (Hospedagem|Banco de dados|Inteligência|Pagamentos|Entrega)/.test(l))
      .map((l) => l.split("|").at(-2)!.trim());
    expect(paises.filter((p) => !p.startsWith("Brasil"))).toEqual(["Estados Unidos"]);
    expect(POLITICA_DE_PRIVACIDADE).toContain("Um fornecedor fica fora do Brasil: o de inteligência artificial (Estados Unidos).");
    expect(POLITICA_DE_PRIVACIDADE).not.toContain("Alguns fornecedores ficam fora do Brasil");
  });
  it("os valores aprovados", () => {
    expect(TERMOS_DE_USO).toContain("avisará com pelo menos 60 dias de antecedência");
    expect(TERMOS_DE_USO).toContain("devolverá a parte proporcional de um período pago e não utilizado");
    expect(TERMOS_DE_USO).toContain("avisa você com 15 dias de antecedência");
    expect(TERMOS_DE_USO).toContain("em até 48 horas");
    expect(POLITICA_DE_PRIVACIDADE).toContain("guardados enquanto a conta existir, e apagados junto com ela");
    expect(POLITICA_DE_PRIVACIDADE).toContain("| Hospedagem | manter o aplicativo do Atenda no ar | Brasil (São Paulo) |");
    expect(POLITICA_DE_PRIVACIDADE).toContain("não usa esses dados para treinar os seus modelos e os guarda por até 30 dias");
    // Sem afirmar cláusulas-padrão da ANPD que não foram firmadas.
    expect(POLITICA_DE_PRIVACIDADE).not.toMatch(/art\. 33, II\b|cláusulas contratuais/);
  });
});

it("os Termos levam à Política pela rota pública", () => {
  const links = lerDocumento(TERMOS_DE_USO).flatMap((b) =>
    b.tipo === "paragrafo" ? b.trechos : b.tipo === "lista" ? b.itens.flat() : []
  );
  expect(links.filter((t) => t.link).map((t) => t.link)).toEqual(["/privacidade"]);
});

it("sem a linha de atualização, o corpo começa logo depois do título", () => {
  const partes = partesDoDocumento("# T\n\nIntro.\n\n## 1. A\n\ntexto\n\n## 2. B\n");
  expect(partes.titulo).toBe("T");
  expect(partes.atualizacao).toBeNull();
  expect(partes.corpo[0]).toEqual({ tipo: "paragrafo", trechos: [{ texto: "Intro." }] });
  expect(partes.secoes).toEqual([
    { id: "secao-1", texto: "1. A" },
    { id: "secao-2", texto: "2. B" },
  ]);
});

describe("revisão jurídica de 03/12/2026", () => {
  const ambos = [TERMOS_DE_USO, POLITICA_DE_PRIVACIDADE];

  it("nenhum fornecedor pelo nome (decisão D8): só categoria e país", () => {
    for (const texto of ambos) {
      // A única exceção é a seção 5 da Política (cookies), que dá exemplos de ferramentas (dono, 07/12/2026).
      // Só a seção 5 sai da checagem; as seções antes e depois dela continuam checadas.
      const semSecao5 = texto.replace(/## 5\. Cookies e armazenamento no navegador[\s\S]*?(?=\n## 6\.)/, "");
      expect(semSecao5).not.toMatch(/Asaas|OpenAI|Supabase|Vercel|Hostinger|Meta\b/);
    }
    for (const categoria of ["Hospedagem", "Banco de dados e login", "Inteligência artificial", "Pagamentos", "Entrega das mensagens"]) {
      expect(POLITICA_DE_PRIVACIDADE).toContain(`| ${categoria} |`);
    }
  });

  it("o responsável é a pessoa física, com OBS como nome comercial, com o endereço completo e o foro de Mutum/MG", () => {
    for (const texto of ambos) {
      expect(texto).toContain("Franck Antonny Felizardo Faria");
      expect(texto).toContain("O Bom Sobrinho (OBS)");
      expect(texto).toContain("Jardim da Ponte, Mutum/MG, CEP 36955-000");
      expect(texto).not.toMatch(/razão social|CNPJ \(a confirmar\)|cidade, UF e CEP/);
    }
    expect(TERMOS_DE_USO).toContain("foro da comarca de Mutum/MG");
  });

  it("nada que o sistema ainda não faz: aviso antes de apagar, mídia de 60 dias, registro de IP de 6 meses", () => {
    for (const texto of ambos) {
      expect(texto).not.toMatch(/avisamos por e-mail|60 dias de mídia|6 meses/);
    }
    expect(POLITICA_DE_PRIVACIDADE).not.toMatch(/Arquivos de mídia das conversas:/);
  });

  // Cancelar mantém o acesso até o fim do período já pago, depois modo leitura e nada
  // mais cobrado (dono, 03/12/2026; o cancelamento da branch de cobrança, `cancelado_no_periodo`).
  it("cancelamento: os dois textos dizem o mesmo, e nenhum diz modo leitura na hora", () => {
    expect(TERMOS_DE_USO).toContain(
      "ao cancelar, você continua com acesso completo até o fim do período já pago. Depois disso, a conta entra em modo leitura e nada mais é cobrado."
    );
    expect(POLITICA_DE_PRIVACIDADE).toContain(
      "o acesso continua completo até o fim do período já pago; depois, a conta fica em modo leitura"
    );
    for (const texto of ambos) expect(texto).not.toMatch(/modo leitura a partir desse momento/);
  });

  // A carência é um número só (dono, 04/12/2026: 7 dias): o texto acompanha `lib/billing.ts`.
  it("a carência dos Termos é a do código", () => {
    expect(TERMOS_DE_USO).toContain(`funcionando por ${PAST_DUE_GRACE_DAYS} dias de carência`);
    for (const texto of ambos) expect(texto).not.toMatch(/\b5 dias de carência/);
  });

  it("os Termos trazem o anexo de tratamento de dados e as cláusulas que faltavam", () => {
    for (const secao of ["## Anexo de Tratamento de Dados", "## 11. Propriedade intelectual", "## 12. Confidencialidade", "## 14. Cessão", "## 15. Disposições gerais"]) {
      expect(TERMOS_DE_USO).toContain(secao);
    }
    expect(TERMOS_DE_USO).not.toContain("siga os termos");
  });
});

describe("registro do aceite (app_metadata, dono 03/12/2026)", () => {
  it("versão, hora em ISO e IP; IP desconhecido fica null", () => {
    const agora = Date.UTC(2026, 11, 3, 15, 0, 0);
    expect(registroDoAceite(agora, "203.0.113.7")).toEqual({
      termos_versao: TERMOS_VERSAO,
      termos_aceitos_em: "2026-12-03T15:00:00.000Z",
      termos_ip: "203.0.113.7",
    });
    expect(registroDoAceite(agora, null).termos_ip).toBeNull();
  });
});
