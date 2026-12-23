// The fixed guided company (T3B-26, owner 2026-12-17: the MAIN reference of the bench). It shows what a real
// customer gets: a SHORT prompt built in guided mode (`compilePersona`, the salon preset of `lib/agent-presets.ts`,
// behavior and identity only) with every fact (services, prices, hours, policies, FAQ) in an INVENTED knowledge
// document searched through RAG. Nothing here is copied from a real tenant.
//
// The in-memory search mirrors production on purpose: the chunking every document had until
// 2026-12-23 (`chunkText`, `lib/rag.ts`; kept so old and new runs compare), same embedding
// (`embedTexts`, text-embedding-3-small), cosine similarity, the 5 best chunks, NO similarity threshold
// (`match_knowledge_chunks` has none and `lib/agent-turn.ts` applies none, checked 2026-12-17), so a score here means
// what it means in production. The embedding is paid (cents) and counted by the caller; the dry run answers nothing.
import { AGENT_PRESETS } from "@/lib/agent-presets";
import { compilePersona, EMPTY_CONFIG, type AgentConfig } from "@/lib/agent-prompt";
import { chunkText, embedTexts } from "@/lib/rag";
import type { Empresa } from "./motor";

/** Invented document of the invented salon: the facts the prompt does NOT carry. */
export const CONHECIMENTO_DA_GUIADA = `# Studio Aurora: perguntas e respostas

Documento de consulta da Aurora sobre o Studio Aurora, salão de beleza. Cada bloco é uma pergunta que a cliente costuma fazer e a resposta certa.

## Quais serviços vocês fazem e quanto custa?
Corte feminino R$ 90. Corte masculino R$ 60. Escova R$ 70. Coloração de raiz R$ 150. Mechas a partir de R$ 380, o valor final depende do comprimento e é confirmado na avaliação. Manicure R$ 45. Pedicure R$ 55. Hidratação R$ 80.

## Quanto tempo leva cada serviço?
Corte 45 minutos. Escova 40 minutos. Coloração de raiz 90 minutos. Mechas de 3 a 4 horas. Manicure 40 minutos. Pedicure 50 minutos. Hidratação 30 minutos.

## Qual o horário de funcionamento? Abrem aos sábados?
De terça a sábado, das 9h às 19h. Domingo e segunda o salão fica fechado. Em feriado só abrimos se for avisado antes.

## Onde fica o Studio Aurora?
Rua das Acácias, 120, Centro. Tem estacionamento rotativo na rua e um estacionamento pago a uma quadra.

## Quais as formas de pagamento?
Pix, cartão de débito e crédito em até 3 vezes sem juros e dinheiro. Não aceitamos cheque.

## Preciso pagar sinal para marcar?
Só para serviços acima de R$ 300, como mechas: sinal de 30% do valor, que abate no dia. Para os demais serviços não tem sinal.

## E se eu precisar desmarcar ou remarcar?
Avise com pelo menos 4 horas de antecedência e remarcamos sem custo. Faltar sem avisar duas vezes exige sinal nas próximas marcações.

## Vocês atendem crianças?
Atendemos corte infantil até 10 anos, R$ 50, com a mãe ou o responsável no salão.

## Tem horário para noivas ou eventos?
Sim, com agendamento antecipado de pelo menos 15 dias e avaliação prévia. O valor é combinado depois da avaliação.

## Quais produtos vocês usam?
Trabalhamos com linhas profissionais sem formol. Quem tem alergia ou sensibilidade deve avisar antes do serviço para a profissional escolher o produto.

## Tem cartão de fidelidade ou desconto?
Não temos desconto fixo. Quem faz 10 escovas ganha a décima como cortesia, com o cartão do próprio salão.

## Vocês fazem barba e sobrancelha?
Barba R$ 40 e design de sobrancelha R$ 35. A barba é feita com toalha quente e leva 30 minutos. A sobrancelha leva 20 minutos.

## Fazem alisamento, progressiva ou botox capilar?
Fazemos progressiva e botox capilar. Progressiva a partir de R$ 220 e botox capilar a partir de R$ 180, e o valor final depende do comprimento e da quantidade de cabelo, confirmado na avaliação. Levam de 2 a 3 horas. Não fazemos alisamento com formol.

## Preciso fazer teste de mecha ou de alergia antes de pintar?
Para coloração em quem nunca pintou no salão, fazemos um teste de mecha gratuito, de 20 minutos, no mesmo dia ou em outra visita. Quem tem histórico de alergia a tintura deve avisar antes e fazemos o teste de contato 48 horas antes.

## Qual a duração das mechas e da progressiva? Como cuidar depois?
A progressiva dura de 3 a 4 meses e as mechas pedem retoque a cada 3 meses. Depois da progressiva ou da coloração, recomendamos esperar 48 horas para lavar o cabelo e usar shampoo sem sal.

## Vocês vendem vale-presente?
Vendemos vale-presente de qualquer valor a partir de R$ 50, com validade de 6 meses, no Pix ou no cartão. O vale é entregue em formato digital pelo WhatsApp.

## Posso escolher a profissional?
Pode. Trabalham no Studio Aurora a Camila (cortes e coloração), a Bruna (mechas e progressiva) e a Dani (manicure, pedicure e sobrancelha). Quem pede uma profissional específica pode esperar uma data mais distante.

## E se eu me atrasar?
Tolerância de 15 minutos. Passou disso, avisamos se dá para atender com o tempo que sobrou ou se é preciso remarcar.

## Vocês dão gorjeta ou aceitam gorjeta pelo cartão?
A gorjeta é opcional e pode ser deixada no Pix do salão ou em dinheiro. Não é cobrada no cartão.

## Como funciona a hidratação e quais tratamentos vocês têm?
Temos hidratação R$ 80 (30 minutos), reconstrução R$ 110 (45 minutos) e cauterização R$ 130 (1 hora). A profissional avalia o cabelo e indica qual serve melhor. Quem fez progressiva ou coloração recente deve esperar 7 dias para a cauterização.

## Vocês fazem penteado e maquiagem?
Penteado simples R$ 120 e penteado para festa R$ 180, ambos com 1 hora. Maquiagem não fazemos. Para madrinhas e formandas, marcamos com 7 dias de antecedência e o sinal é de 30%.

## Fazem unha em gel, fibra ou alongamento?
Fazemos esmaltação em gel por R$ 70, com 1 hora e meia, e retirada do gel por R$ 25. Alongamento em fibra ou acrílico não fazemos por enquanto.

## Posso levar acompanhante ou ir com criança pequena?
Pode levar um acompanhante. Crianças de colo são bem-vindas, mas pedimos que um adulto fique responsável por elas durante todo o serviço. Não temos espaço kids.

## Tem algum dia com preço promocional?
Às quartas-feiras corte feminino e escova em combo saem por R$ 140 em vez de R$ 160. O combo é válido só às quartas e precisa ser marcado com antecedência.

## O que acontece se eu não gostar do resultado?
Se o resultado não ficou como combinado, avise em até 7 dias e a profissional faz um ajuste sem custo, conforme a avaliação dela. Não fazemos reembolso do serviço já realizado.

## O salão tem Wi-Fi e café?
Tem Wi-Fi e oferecemos café e água para quem está esperando.
`;

/** Short guided answers: behavior and identity only (the facts are in the document above). */
export function configDaGuiada(): AgentConfig {
  const preset = AGENT_PRESETS.find((p) => p.id === "salao");
  if (!preset) throw new Error("preset salao não existe em lib/agent-presets.ts");
  return {
    ...EMPTY_CONFIG,
    ...preset.config,
    companyName: "Studio Aurora",
    companyWhat: "é um salão de beleza no Centro, com corte, escova, coloração, mechas, manicure e pedicure.",
    agentName: "Aurora",
    agentRole: "recepcionista",
    hours: {
      seg: { open: false, from: "09:00", to: "19:00" },
      ter: { open: true, from: "09:00", to: "19:00" },
      qua: { open: true, from: "09:00", to: "19:00" },
      qui: { open: true, from: "09:00", to: "19:00" },
      sex: { open: true, from: "09:00", to: "19:00" },
      sab: { open: true, from: "09:00", to: "19:00" },
      dom: { open: false, from: "09:00", to: "19:00" },
    },
    hoursConfirmed: true,
    tone: "amigavel",
    goals: ["duvidas", "agendar"],
    dontDo: ["nunca inventar preço, prazo ou regra que não esteja na base de conhecimento", "nunca prometer um resultado específico"],
    escalateWhen: ["quando a cliente reclamar de um serviço", "quando perguntarem algo que a base de conhecimento não responde"],
    details: "",
  };
}

// ---- in-memory knowledge search (pure pieces, tested offline) -------------------------------------------

export type TrechoEmMemoria = { content: string; embedding: number[] };

export function cosseno(a: number[], b: number[]): number {
  let p = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    p += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na === 0 || nb === 0 ? 0 : p / Math.sqrt(na * nb);
}

/** The `match_knowledge_chunks` of production in memory: the `k` closest chunks, best first, no threshold. */
export function melhoresTrechos(trechos: TrechoEmMemoria[], consulta: number[], k = 5): string[] {
  return trechos
    .map((t) => ({ content: t.content, similarity: cosseno(t.embedding, consulta) }))
    .sort((x, y) => y.similarity - x.similarity)
    .slice(0, k)
    .map((t) => t.content)
    .filter((c) => c.trim() !== "");
}

type Embutir = (textos: string[]) => Promise<number[][]>;

/** The company. `embutir` null (dry run) = the search answers nothing, as the other fixtures do. */
export function empresaGuiada(embutir: Embutir | null, documento = CONHECIMENTO_DA_GUIADA): Empresa {
  const config = configDaGuiada();
  let trechos: Promise<TrechoEmMemoria[]> | null = null;
  const indexar = (): Promise<TrechoEmMemoria[]> => {
    trechos ??= (async () => {
      const pedacos = chunkText(documento);
      const vetores = await embutir!(pedacos);
      return pedacos.map((content, i) => ({ content, embedding: vetores[i] }));
    })();
    return trechos;
  };
  return {
    nome: "Studio Aurora (guiada, conhecimento inventado)",
    clientId: "fixture-guiada",
    persona: (agendaAtiva) => {
      const r = compilePersona({ mode: "guiado", config, agendaAtiva });
      if (!r.ok) throw new Error(`persona da guiada não compila (${r.motivo})`);
      return r.persona;
    },
    horario: config.hours,
    buscar: async (pergunta) => {
      if (!embutir || !pergunta.trim()) return [];
      const [todos, [vetor]] = await Promise.all([indexar(), embutir([pergunta.slice(0, 2000)])]);
      return melhoresTrechos(todos, vetor);
    },
    origem: "fixture",
  };
}

/** The paid embedding port: the same `embedTexts` as production. */
export function embutirDaOpenAI(apiKey: string): Embutir {
  return (textos) => embedTexts(apiKey, textos, undefined, 15_000);
}

/**
 * Cases that do not depend on a fact of OBS (owner 2026-12-17: listed here, never silently edited). They bring their
 * own agenda and hours and grade behavior: C06 (tomorrow 14h written before midnight), C09 (cancel and rebook), C10
 * (expired offer, sticker, contact), C14 and C15 (no model: fixed texts), C17 (slot under the minimum notice), C18
 * (next week Tuesday). NOT agnostic, so left out until the owner decides (add the fact or leave the case out):
 * C01 and C11 (outbound opener to a clinic; C11 also needs a trial link in the prompt), C03 (OBS prices), C24 and C25
 * (OBS trial link, 7 days free, bespoke integration). The escritorio cases already run on an invented company.
 */
export const CASOS_DA_GUIADA = ["C06", "C09", "C10", "C14", "C15", "C17", "C18"] as const;
