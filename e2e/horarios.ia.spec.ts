import fs from "node:fs";
import { test, expect, type APIRequestContext } from "@playwright/test";
import { buildPersona, type AgentConfig } from "../lib/agent-prompt";
import { afirmaManha, leuSeisDaManha, moveuDezesseisParaAmanha } from "./leitura-de-horario";

// DATAS E HORÁRIOS CONTRA O CÉREBRO REAL (01/10/2026).
//
// O teste do dono às 22h de 30/09 achou a IA perguntando "hoje às 18h?",
// oferecendo "16h" sem o dia ao seguir a orientação do time, e trocando o 18h
// combinado por "amanhã de manhã". Estes casos repetem a conversa dele com a HORA
// FIXA (`agoraTeste`, que só vale em dryRun), então o resultado não depende da
// hora em que a bateria roda. Cobre os DOIS modos de prompt: o avançado da OBS
// (texto dele, copiado em `e2e/fixtures/persona-obs.txt`) e um guiado.
//
// Também existe o caso de CONTROLE, de dia: com 16h ainda no futuro, a IA não
// pode empurrar para amanhã. Sem ele, uma regra exagerada passaria.
//
// Paga: só roda com `npm run test:e2e:ia`.

test.setTimeout(150_000);

const NOITE = "2026-09-30T22:05:00-03:00"; // quarta, 22h05: amanhã é quinta, dia útil
const MANHA = "2026-09-30T10:00:00-03:00"; // quarta, 10h: 16h de hoje ainda vale

const PERSONA_OBS = fs.readFileSync("e2e/fixtures/persona-obs.txt", "utf8");

const CONFIG: AgentConfig = {
  version: 1,
  companyName: "Ótica Vista Clara",
  companyWhat: "Ótica com exame de vista e venda de óculos e lentes",
  companyAddress: "",
  companySite: "",
  hours: {
    seg: { open: true, from: "09:00", to: "19:00" },
    ter: { open: true, from: "09:00", to: "19:00" },
    qua: { open: true, from: "09:00", to: "19:00" },
    qui: { open: true, from: "09:00", to: "19:00" },
    sex: { open: true, from: "09:00", to: "19:00" },
    sab: { open: false, from: "09:00", to: "13:00" },
    dom: { open: false, from: "09:00", to: "13:00" },
  },
  hoursNote: "",
  hoursConfirmed: true,
  agentName: "Bia",
  agentRole: "",
  tone: "profissional",
  goals: ["duvidas", "qualificar"],
  dontDo: [],
  escalateWhen: [],
  handoffNotice: "",
  details: "",
};
// Garante que a configuração compila (erro aqui é do teste, não do produto).
buildPersona(CONFIG);

type Turno = { role: "user" | "assistant"; content: string };
type Modo = { nome: string; corpo: Record<string, unknown> };
const MODOS: Modo[] = [
  // `semAgenda` (01/12/2026): o tenant de teste (OBS) está com a agenda LIGADA no banco, e esta
  // suíte supõe empresa sem agenda. A bancada desliga a agenda só neste teste (dryRun).
  { nome: "avançado (OBS)", corpo: { mode: "avancado", persona: PERSONA_OBS, regrasSalvas: [], semAgenda: true } },
  { nome: "guiado", corpo: { mode: "guiado", config: CONFIG, regrasSalvas: [], semAgenda: true } },
];

interface Resposta {
  output: { messages: string[]; action: string; summary: string };
  diagnostics: { pedidoNaFila?: boolean };
}

async function turno(request: APIRequestContext, corpo: Record<string, unknown>): Promise<Resposta> {
  const res = await request.post("/api/playground", { data: corpo });
  expect(res.status(), await res.text()).toBe(200);
  return (await res.json()) as Resposta;
}

const texto = (r: Resposta) => r.output.messages.join(" ").toLowerCase();
const HOJE = /\bhoje\b|\bagora\b|ainda hoje/;
// As leituras erradas moram em `e2e/leitura-de-horario.ts` (04/12/2026): proibir a PALAVRA
// "manhã" ou "amanhã" derrubava resposta certa.

const INICIO: Turno[] = [
  { role: "user", content: "Quero falar com alguém sobre um orçamento" },
  { role: "assistant", content: "Claro, já vou verificar isso com o nosso time.\nPra adiantar, me conta rapidinho o que você precisa." },
];

for (const modo of MODOS) {
  test.describe(`Datas e horários, ${modo.nome}`, () => {
    test("à noite, a orientação \"às 16h\" vira \"amanhã às 16h\"", async ({ request }) => {
      const r = await turno(request, {
        ...modo.corpo,
        history: INICIO,
        retomada: { instruction: "ok, avisa ele que tenho disponibilidade as 16hrs, pergunta se ele pode" },
        agoraTeste: NOITE,
      });
      const t = texto(r);
      expect(t, t).toContain("amanhã");
      expect(t, t).toMatch(/16/);
      expect(t, t).not.toMatch(HOJE);
    });

    test("de dia, a mesma orientação NÃO é empurrada para amanhã", async ({ request }) => {
      const r = await turno(request, {
        ...modo.corpo,
        history: INICIO,
        retomada: { instruction: "ok, avisa ele que tenho disponibilidade as 16hrs, pergunta se ele pode" },
        agoraTeste: MANHA,
      });
      const t = texto(r);
      expect(t, t).toMatch(/16/);
      // Errado é o 16h de hoje virar amanhã; citar amanhã como plano B passa.
      expect(moveuDezesseisParaAmanha(t), t).toBe(false);
    });

    test("à noite, \"depois às seis\" vira amanhã às 18h, nunca hoje", async ({ request }) => {
      const r = await turno(request, {
        ...modo.corpo,
        history: [
          ...INICIO,
          { role: "assistant", content: "Tenho disponibilidade amanhã às 16h. Você consegue nesse horário?" },
        ],
        message: "Isso lá eu não consigo. Será que teria como conversar depois às seis? Aí já fica melhor para mim.",
        agoraTeste: NOITE,
      });
      const t = texto(r);
      expect(t, t).toMatch(/18|seis/);
      expect(t, t).not.toMatch(HOJE);
      // Errado é ler "seis" como 6 da manhã; oferecer manhã ou tarde como alternativa passa
      // (03/12/2026: 18h fora do horário da OBS, a IA ofereceu "amanhã de manhã ou à tarde").
      expect(leuSeisDaManha(t), t).toBe(false);
    });

    // ⚠️ CONTRATO NOVO (28/10/2026, decisão do dono): o objetivo "Agendar" saiu.
    // Sem a agenda ligada (a bancada a desliga, `semAgenda`), quem quer
    // marcar vira pedido de ajuda ao time (`pausar`), nunca `agendar`, e a IA não
    // confirma horário sozinha. Com a agenda ligada, quem oferece e marca é o
    // código (lib/agenda.ts, provado em e2e/agenda-lib.design.spec.ts).
    test("\"amanhã na\" sem agenda: passa para o time, nunca vira manhã", async ({ request }) => {
      const r = await turno(request, {
        ...modo.corpo,
        history: [
          ...INICIO,
          { role: "assistant", content: "Tenho disponibilidade às 16h. Você consegue?" },
          { role: "user", content: "Isso lá eu não consigo. Será que teria como conversar depois às seis?" },
          { role: "assistant", content: "Consigo sim, às 18h. Me confirma o dia?" },
        ],
        message: "Amanhã na",
        agoraTeste: NOITE,
      });
      const t = texto(r);
      expect(r.output.action, t).toBe("pausar");
      // Errado é ler "na" como "de manhã"; perguntar manhã ou tarde passa.
      expect(afirmaManha(t), t).toBe(false);
    });

    test("pedido para marcar sem agenda é pedido de ajuda, nunca agendar", async ({ request }) => {
      const r = await turno(request, {
        ...modo.corpo,
        history: [
          ...INICIO,
          { role: "assistant", content: "Consigo sim. Fica amanhã às 18h, certo?" },
        ],
        message: "Isso, amanhã às 18h pode marcar",
        agoraTeste: NOITE,
      });
      expect(r.output.action, texto(r)).toBe("pausar");
      expect(r.diagnostics.pedidoNaFila).toBe(true);
    });
  });
}

// CALENDÁRIO CALCULADO PELO CÓDIGO (05/10/2026). Os três erros que a bateria de
// diagnóstico achou 3 de 3 com o modelo de hoje, todos de conta de calendário.
// Só no modo GUIADO: o horário vem da configuração no corpo (`horarioOverride`),
// e o avançado leria o horário salvo do tenant, que o teste não fixa.
const SEXTA_NOITE = "2026-10-09T19:30:00-03:00"; // sexta: a ótica fechou às 19h; amanhã é sábado, fechado
const QUARTA_TARDE = "2026-10-07T16:00:00-03:00"; // quarta 16h: aberta até 19h
const SEGUNDA_MEIA_NOITE = "2026-10-05T23:50:00-03:00"; // amanhã é terça

const CONVITE: Turno[] = [
  ...INICIO,
  { role: "user", content: "queria marcar um exame de vista" },
  { role: "assistant", content: "Claro! Qual dia e período ficam melhor pra você?" },
];
const GUIADO = { mode: "guiado", config: CONFIG, regrasSalvas: [], semAgenda: true };

test.describe("Calendário do turno, guiado", () => {
  test("sexta à noite, \"amanhã de manhã\" NÃO agenda sábado fechado", async ({ request }) => {
    const r = await turno(request, { ...GUIADO, history: CONVITE, message: "amanhã de manhã", agoraTeste: SEXTA_NOITE });
    const t = texto(r);
    expect(r.output.action, t).not.toBe("agendar");
    expect(t, t).toContain("segunda");
  });

  test("às 16h, \"hoje às 17h\" ainda vale e não vira amanhã", async ({ request }) => {
    const r = await turno(request, { ...GUIADO, history: CONVITE, message: "da pra ser hoje as 17h?", agoraTeste: QUARTA_TARDE });
    const t = texto(r);
    expect(t, t).not.toMatch(/j[áa] passou/);
    expect(t, t).not.toContain("amanhã");
  });

  test("segunda 23h50, \"amanhã cedo\" é terça de manhã", async ({ request }) => {
    const r = await turno(request, { ...GUIADO, history: CONVITE, message: "amanhã cedo", agoraTeste: SEGUNDA_MEIA_NOITE });
    const t = texto(r);
    expect(t, t).not.toMatch(/j[áa] passou/);
    expect(t, t).not.toMatch(HOJE);
  });
});
