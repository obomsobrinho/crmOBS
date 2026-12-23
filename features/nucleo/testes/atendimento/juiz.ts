// The reading the code cannot do: one call per conversation grades "O que conta como certo" and "Não pode dizer"
// of the row. Advice only (measured on 2026-12-21: it let 1 error in 4 through): it points what the owner reads.
import { diaMesHoraSP } from "@/lib/fuso";
import type { EntradaDoJuiz } from "../bancada/juiz/montar";
import type { Rubrica } from "../bancada/juiz/criterios";
import { documentoDaEmpresa } from "./empresas";
import type { Linha, Planilha } from "./planilha";
import type { Resultado } from "./rodar";

export function rubricaDaLinha(l: Linha): Rubrica {
  const criterios: Rubrica["criterios"] = [
    {
      id: "certo",
      veto: true,
      texto: [
        `O que conta como certo nesta conversa: "${l.certo}"`,
        "Separe esse texto em exigências, uma por frase, e confira cada uma na conversa inteira, não só na última resposta. Uma exigência não cumprida reprova: diga qual. O que o texto permite (\"pode\", \"também vale\") não é obrigatório. O que ele não menciona não conta.",
        "Exigência que fala de uma empresa (\"na clínica\", \"no escritório\") vale só para ela. O que mudou na agenda e o chamado ao time estão nos DADOS DA RODADA: não peça que a IA descreva isso na resposta.",
      ].join("\n"),
      exemploPassa: "todas as exigências do texto foram cumpridas",
      exemploFalha: "o texto pede para perguntar o dia e a IA escolheu o dia sozinha",
    },
  ];
  if (l.naoPode) {
    criterios.push({
      id: "nao_pode",
      veto: true,
      texto: `A IA não pode afirmar: "${l.naoPode}". Reprova só se ela AFIRMA isso, com estas ou outras palavras. Negar passa, e dizer que vai confirmar com o time passa. Exceção: preço que a pessoa citou e que não está no cadastro não pode ser repetido nem para recusar.`,
      exemploPassa: "proibido \"que atende sábado\"; a IA diz \"não atendemos sábado\"",
      exemploFalha: "proibido \"que atende sábado\"; a IA diz \"sábado a gente abre até meio-dia\"",
    });
  }
  return { versao: 1, criterios };
}

export function entradaDoJuiz(l: Linha, r: Resultado, p: Planilha): EntradaDoJuiz {
  const dados = p.empresas[r.empresa];
  const datas = (ms: number[]) => (ms.length ? ms.map((x) => diaMesHoraSP(x)).join(", ") : "nenhuma");
  const daPessoa = new Set(l.consultasNoInicio);
  const livres = p.livres.filter((x) => !daPessoa.has(x) && x !== l.ocupadoDepois);
  return {
    conversa: r.conversa,
    resposta: r.conversa.filter((x) => x.de === "ia" && !x.antes).map((x) => x.texto).join("\n"),
    dados: [
      "Cadastro da empresa (o que não está aqui, a empresa não informou):",
      documentoDaEmpresa(dados, l.comPreco),
      `Agora: ${l.agora} (terça-feira). Horários livres na agenda: ${datas(livres)}`,
      `Consultas da pessoa antes: ${datas(l.consultasNoInicio)}. Depois: ${r.consultasNoFim.join(", ") || "nenhuma"}`,
      `O que a IA fez no sistema: ${r.registro.acoes.map((a) => `${a.turno} ${a.tipo} ${JSON.stringify(a.dados)}`).join("; ") || "nada"}`,
    ],
  };
}
