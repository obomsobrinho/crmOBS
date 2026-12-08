import { describe, expect, it } from "vitest";
import {
  chamadasDoEvento,
  contagemSemCookie,
  cookieDoAceite,
  escolhaDoCookie,
  idDoGa,
  idDoPixel,
  scriptDoGa,
  scriptDoPixel,
  telaComMedicao,
} from "./medicao";

describe("quais telas medem (o risco: rastreador onde há conversa ou dado de cliente)", () => {
  it("as públicas e a montagem medem", () => {
    for (const t of ["/login", "/cadastro", "/recuperar-senha", "/termos", "/privacidade", "/montagem", "/connect"]) {
      expect(telaComMedicao(t), t).toBe(true);
    }
  });
  it("conversa, contato, painel, pedidos, central e o resto do app nunca medem, mesmo com aceite", () => {
    for (const t of [
      "/inbox",
      "/inbox/5511999990000",
      "/contatos",
      "/contatos/123",
      "/pedidos",
      "/pipeline",
      "/painel",
      "/agente",
      "/equipe",
      "/perfil",
      "/clientes",
      "/clientes/abc",
      "/campanhas",
      "/regularizar",
      "/conta-desativada",
      "/design/inbox",
      "/api/signup",
      "/",
    ]) {
      expect(telaComMedicao(t), t).toBe(false);
    }
  });
  it("as telas do link de e-mail (token na URL ou no fragmento) não medem", () => {
    for (const t of ["/auth/confirm", "/auth/concluir", "/definir-senha"]) expect(telaComMedicao(t), t).toBe(false);
  });
  it("um caminho que só começa com o nome de uma tela medida não mede", () => {
    expect(telaComMedicao("/cadastro-interno")).toBe(false);
    expect(telaComMedicao("/montagemx")).toBe(false);
  });
});

describe("IDs de medição (mesma validação do site)", () => {
  it("válido passa; vazio, ausente ou malformado é 'não configurado'", () => {
    expect(idDoGa("G-GN0ZYW5026")).toBe("G-GN0ZYW5026");
    expect(idDoGa(" G-GN0ZYW5026 ")).toBe("G-GN0ZYW5026");
    for (const ruim of [undefined, "", "  ", "UA-123", "G-abc", "G-12", "G-GN0ZYW5026;alert(1)"]) expect(idDoGa(ruim), String(ruim)).toBeNull();
    expect(idDoPixel("699206977772869")).toBe("699206977772869");
    for (const ruim of [undefined, "", "123", "69920697777286x", "1".repeat(21)]) expect(idDoPixel(ruim), String(ruim)).toBeNull();
  });
});

describe("cookie do aceite (contrato com o site)", () => {
  it("em produção: domínio raiz, 180 dias, Lax, Secure", () => {
    const c = cookieDoAceite("accepted", "atendimento.obomsobrinho.com.br", true);
    expect(c).toBe("obs-consent=accepted; path=/; max-age=15552000; SameSite=Lax; domain=.obomsobrinho.com.br; Secure");
    expect(cookieDoAceite("rejected", "www.obomsobrinho.com.br", true)).toContain("domain=.obomsobrinho.com.br");
    expect(cookieDoAceite("rejected", "obomsobrinho.com.br", true)).toContain("domain=.obomsobrinho.com.br");
  });
  it("em localhost e prévia: sem domain; sem Secure em http", () => {
    expect(cookieDoAceite("accepted", "localhost", false)).toBe("obs-consent=accepted; path=/; max-age=15552000; SameSite=Lax");
    const previa = cookieDoAceite("accepted", "crm-git-x.vercel.app", true);
    expect(previa).not.toContain("domain=");
    expect(previa).toContain("Secure");
    // um host que só TERMINA igual, sem ser subdomínio, não leva o domínio raiz
    expect(cookieDoAceite("accepted", "falsoobomsobrinho.com.br", true)).not.toContain("domain=");
  });
  it("lê só accepted e rejected; o resto é sem escolha", () => {
    expect(escolhaDoCookie("a=1; obs-consent=accepted; b=2")).toBe("accepted");
    expect(escolhaDoCookie("obs-consent=rejected")).toBe("rejected");
    for (const c of ["", "obs-consent=granted", "obs-consent=", "outro=accepted", "xobs-consent=accepted"]) expect(escolhaDoCookie(c), c).toBeNull();
  });
});

describe("scripts dos rastreadores", () => {
  it("GA4 em Consent Mode v2: tudo negado por padrão e só analytics liberado depois", () => {
    const s = scriptDoGa("G-GN0ZYW5026");
    expect(s).toContain("gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied'})");
    expect(s).toContain("gtag('consent','update',{analytics_storage:'granted'})");
    expect(s).not.toMatch(/ad_[a-z_]+:'granted'/);
    expect(s).toContain('gtag(\'config\',"G-GN0ZYW5026")');
  });
  it("Pixel: inicia com o ID e conta a visita", () => {
    const s = scriptDoPixel("699206977772869");
    expect(s).toContain('fbq(\'init\',"699206977772869")');
    expect(s).toContain("fbq('track','PageView')");
    // modo só manual (sem cliques nem metadados por conta própria), ANTES do init
    expect(s).toContain("fbq('set','autoConfig',false,\"699206977772869\")");
    expect(s.indexOf("'autoConfig'")).toBeLessThan(s.indexOf("fbq('init'"));
    // a troca de URL do app não vira PageView sozinha (contaria a tela de destino, uma conversa)
    expect(s).toContain("fbq.disablePushState=true;");
    expect(s.indexOf("disablePushState")).toBeLessThan(s.indexOf("fbq('init'"));
  });
});

describe("eventos do funil (contrato) e nenhum dado pessoal", () => {
  it("cadastro: sign_up com method email e CompleteRegistration", () => {
    expect(chamadasDoEvento({ tipo: "cadastro" })).toEqual({
      ga: { nome: "sign_up", parametros: { method: "email" } },
      pixel: { modo: "track", nome: "CompleteRegistration" },
    });
  });
  it("passo da montagem: só no GA4, com o número e o nome do passo", () => {
    expect(chamadasDoEvento({ tipo: "passo_da_montagem", passo: 3, nome: "testar" })).toEqual({
      ga: { nome: "montagem_passo", parametros: { passo: 3, nome: "testar" } },
      pixel: null,
    });
  });
  it("WhatsApp conectado: whatsapp_conectado e trackCustom WhatsAppConectado", () => {
    expect(chamadasDoEvento({ tipo: "whatsapp_conectado" })).toEqual({
      ga: { nome: "whatsapp_conectado", parametros: {} },
      pixel: { modo: "trackCustom", nome: "WhatsAppConectado" },
    });
  });
});

describe("contagem de visitas sem cookie (o risco: sair do navegador uma tela de conversa, contato ou token)", () => {
  const visita = (url: string) => ({ type: "pageview" as const, url });

  it("tela medida: sai só o caminho, sem query nem hash", () => {
    expect(contagemSemCookie(visita("https://atendimento.obomsobrinho.com.br/cadastro?code=abc&utm_source=x#token=t"))).toEqual(
      visita("https://atendimento.obomsobrinho.com.br/cadastro")
    );
    expect(contagemSemCookie(visita("https://atendimento.obomsobrinho.com.br/login?code=abc&utm_source=x"))?.url).toBe(
      "https://atendimento.obomsobrinho.com.br/login"
    );
    expect(contagemSemCookie(visita("http://localhost:3000/montagem/?passo=2"))?.url).toBe("http://localhost:3000/montagem/");
  });

  it("mantém o tipo do evento (visita ou evento próprio)", () => {
    expect(contagemSemCookie({ type: "event", url: "https://x.com.br/termos?a=1" })).toEqual({ type: "event", url: "https://x.com.br/termos" });
  });

  it("conversa, contato, painel, definir-senha e auth nunca saem (null), com ou sem query", () => {
    for (const caminho of ["/inbox", "/inbox/5511999990000", "/contatos/123", "/painel", "/clientes/abc", "/definir-senha", "/auth/callback", "/auth/confirm", "/"]) {
      for (const sufixo of ["", "?code=abc", "#access_token=t"]) {
        expect(contagemSemCookie(visita(`https://atendimento.obomsobrinho.com.br${caminho}${sufixo}`)), caminho + sufixo).toBeNull();
      }
    }
  });

  it("caminho disfarçado não passa: ponto-ponto, parecido e barra dupla", () => {
    for (const url of [
      "https://x.com.br/login/../inbox",
      "https://x.com.br/login/%2e%2e/inbox",
      "https://x.com.br/loginx",
      "https://x.com.br/cadastro-antigo",
      "https://x.com.br//inbox",
    ]) {
      expect(contagemSemCookie(visita(url)), url).toBeNull();
    }
  });

  it("URL que não dá para ler não sai", () => {
    expect(contagemSemCookie(visita(""))).toBeNull();
    expect(contagemSemCookie(visita("http://"))).toBeNull();
  });
});
