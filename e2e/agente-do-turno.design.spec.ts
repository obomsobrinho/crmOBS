import { test, expect } from "@playwright/test";
import { EMPTY_CONFIG, buildFallbackPersona, compilarDoTenant, type AgentConfig, type LinhaDoTenant } from "../lib/agent-prompt";
import {
  MOTIVOS_DO_AGENTE,
  agenteCompila,
  agentePodeAgendar,
  escolherAgente,
  personaDoAgente,
  type AgenteDaCampanha,
  type FatosDoTurno,
} from "../lib/agente-do-turno";
import { agenteNoAviso, mudancaDoAgente, nomeDaCopia, nomeDoAgente } from "../lib/agentes";
import { avisoComAgente, textoDoAviso, textoDoAvisoDeLeadDaCampanha } from "../lib/avisos";

// QUEM ATENDE O TURNO (27/11/2026, docs/adr/2026-11-27-turn-agent-resolver.md) e o
// TONY IDÊNTICO (docs/adr/2026-11-27-agent-as-entity-default-stays-in-clients.md).
// Regra pura: nada de banco. A linha real da OBS é conferida por
// `scripts/conferir-tony.mjs` (`e2e/tony-identico.auth.spec.ts`).

const CFG: AgentConfig = {
  ...EMPTY_CONFIG,
  companyName: "Ótica Vision",
  companyWhat: "é uma ótica no centro.",
  agentName: "Alê",
  goals: ["duvidas"],
};
const AVANCADO = "### IDENTIDADE\nVocê é o Tony, da OBS.\n\n### A EMPRESA\nVende o Atenda.";
const EMPRESA = "c-1";

/** O `personaDoTenant` de `lib/agent-turn.ts` em 72644cf, copiado como referência congelada. */
function antes(client: LinhaDoTenant & { name?: unknown }, agendaAtiva: boolean): string {
  const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
  const salva = texto(client.persona);
  try {
    const r = compilarDoTenant(
      { persona: salva, agent_config: client.agent_config, prompt_mode: client.prompt_mode, regras_salvas: client.regras_salvas },
      undefined,
      agendaAtiva
    );
    if (r.ok) return r.persona;
    if (r.motivo === "longo") return r.persona;
  } catch {
    // igual ao turno
  }
  return salva ?? buildFallbackPersona(texto(client.name) ?? "");
}

const LINHAS: Record<string, LinhaDoTenant & { name?: unknown }> = {
  guiado: { persona: "salva antiga", agent_config: CFG, prompt_mode: "guiado", regras_salvas: ["Frete grátis acima de R$ 200."], name: "Ótica" },
  avancado: { persona: AVANCADO, agent_config: { handoffNotice: "Vou verificar com o time." }, prompt_mode: "avancado", regras_salvas: [], name: "OBS" },
  guiadoIncompleto: { persona: "salva antiga", agent_config: { companyName: "" }, prompt_mode: "guiado", regras_salvas: [], name: "X" },
  vazio: { persona: null, agent_config: null, prompt_mode: null, regras_salvas: null, name: "Y" },
};

function agente(p: Partial<AgenteDaCampanha> = {}): AgenteDaCampanha {
  return {
    id: "a-chales",
    client_id: EMPRESA,
    nome: "Sites para chalés",
    padrao: false,
    ativo: true,
    arquivado_em: null,
    pode_agendar: false,
    persona: null,
    agent_config: CFG,
    prompt_mode: "guiado",
    regras_salvas: [],
    ...p,
  };
}

const daCampanha = (a: AgenteDaCampanha | null): FatosDoTurno["origem"] => ({
  nascimento: { campanhaId: "camp-1", enviadoEm: "2026-11-27T12:00:00Z", agente: a },
});

test.describe("Tony idêntico (lib/agente-do-turno.ts)", () => {
  for (const [nome, linha] of Object.entries(LINHAS)) {
    for (const agenda of [false, true]) {
      test(`o padrão monta o mesmo texto de antes: ${nome}, agenda ${agenda ? "ligada" : "desligada"}`, () => {
        expect(personaDoAgente({ padrao: linha, extra: null }, agenda).persona).toBe(antes(linha, agenda));
      });
    }
  }

  test("o padrão escolhido pelo resolvedor (qualquer motivo) usa a linha de clients", () => {
    for (const fatos of [
      { clientId: EMPRESA, origem: null },
      { clientId: EMPRESA, origem: null, lento: true },
      { clientId: EMPRESA, origem: null, erro: true },
      { clientId: EMPRESA, origem: { nascimento: null } },
      { clientId: EMPRESA, origem: daCampanha(agente({ ativo: false })) },
    ] satisfies FatosDoTurno[]) {
      const e = escolherAgente(fatos);
      expect(e.extra).toBeNull();
      expect(personaDoAgente({ padrao: LINHAS.avancado, extra: e.extra }, true).persona).toBe(antes(LINHAS.avancado, true));
    }
  });
});

test.describe("Resolvedor (escolherAgente)", () => {
  const c = (f: Omit<FatosDoTurno, "clientId">) => escolherAgente({ clientId: EMPRESA, compila: agenteCompila, ...f });

  test("quem não é lead fica com o padrão", () => {
    expect(c({ origem: null })).toEqual({ extra: null, motivo: "padrao" });
  });
  test("campanha sem agente escolhido: o padrão", () => {
    expect(c({ origem: daCampanha(null) })).toEqual({ extra: null, motivo: "padrao" });
  });
  test("campanha que escolheu o próprio padrão: o padrão, motivo campanha", () => {
    expect(c({ origem: daCampanha(agente({ padrao: true })) })).toEqual({ extra: null, motivo: "campanha" });
  });
  test("o agente da campanha atende o lead que nasceu dela", () => {
    const a = agente();
    expect(c({ origem: daCampanha(a) })).toEqual({ extra: a, motivo: "campanha" });
  });
  test("agente desligado cai no padrão (nunca silêncio)", () => {
    expect(c({ origem: daCampanha(agente({ ativo: false })) })).toEqual({ extra: null, motivo: "campanha_desativado" });
  });
  test("agente arquivado cai no padrão", () => {
    expect(c({ origem: daCampanha(agente({ arquivado_em: "2026-11-27T00:00:00Z" })) }).motivo).toBe("campanha_arquivado");
  });
  test("agente de outra empresa nunca atende", () => {
    expect(c({ origem: daCampanha(agente({ client_id: "outra" })) })).toEqual({ extra: null, motivo: "padrao" });
  });
  test("agente que não compila cai no padrão", () => {
    const quebrado = agente({ agent_config: { companyName: "" } });
    expect(agenteCompila(quebrado)).toBe(false);
    expect(c({ origem: daCampanha(quebrado) }).motivo).toBe("campanha_nao_compila");
    // E a persona servida é a do padrão.
    expect(personaDoAgente({ padrao: LINHAS.avancado, extra: quebrado }).persona).toBe(antes(LINHAS.avancado, false));
  });
  test("quem falou com a empresa antes do envio fica com quem atendia (reativação)", () => {
    expect(c({ origem: { nascimento: null } })).toEqual({ extra: null, motivo: "reativacao" });
  });
  test("leitura lenta ou com erro: o padrão, com o motivo", () => {
    expect(c({ origem: daCampanha(agente()), lento: true }).motivo).toBe("lento");
    expect(c({ origem: daCampanha(agente()), erro: true }).motivo).toBe("erro");
  });
  test("vale em todo turno: a mesma entrada dá sempre o mesmo agente", () => {
    const f = { origem: daCampanha(agente()) };
    expect(c(f)).toEqual(c(f));
  });
  test("os motivos são os do check do banco (agent_turns.agente_motivo)", () => {
    expect([...MOTIVOS_DO_AGENTE]).toEqual([
      "padrao", "campanha", "campanha_desativado", "campanha_arquivado", "campanha_nao_compila", "reativacao", "lento", "erro",
    ]);
  });
});

test.describe("Persona e agenda do agente extra", () => {
  test("o extra monta pelo prompt dele, não pelo da empresa", () => {
    const p = personaDoAgente({ padrao: LINHAS.avancado, extra: agente() }).persona;
    expect(p).toContain("Alê");
    expect(p).not.toContain("Tony");
  });
  test("sem pode_agendar o extra nunca recebe o contrato da agenda", () => {
    const sem = personaDoAgente({ padrao: LINHAS.avancado, extra: agente({ pode_agendar: false }) }, true).persona;
    const desligada = personaDoAgente({ padrao: LINHAS.avancado, extra: agente({ pode_agendar: false }) }, false).persona;
    expect(sem).toBe(desligada);
    expect(agentePodeAgendar(agente({ pode_agendar: false }))).toBe(false);
    expect(agentePodeAgendar(agente({ pode_agendar: true }))).toBe(true);
    expect(agentePodeAgendar(null)).toBe(true);
  });
});

test.describe("Ações da lista de agentes (lib/agentes.ts)", () => {
  const AGORA = "2026-11-27T05:00:00.000Z";
  const linha = (p: Partial<AgenteDaCampanha & { publicado_em: string | null }> = {}) => ({ ...agente({ ativo: false }), publicado_em: null, ...p });
  const o = { agora: AGORA, empresaNoAr: true };

  test("nome: aparado, obrigatório, no máximo 60", () => {
    expect(nomeDoAgente("  Sites   para chalés ")).toEqual({ ok: true, nome: "Sites para chalés" });
    expect(nomeDoAgente("  ").ok).toBe(false);
    expect(nomeDoAgente("x".repeat(61)).ok).toBe(false);
    expect(nomeDaCopia("Tony")).toBe("Tony (cópia)");
    expect(nomeDaCopia("y".repeat(60)).length).toBeLessThanOrEqual(60);
  });
  test("ligar: só com a empresa no ar e o prompt compilando; a primeira vez marca publicado_em", () => {
    expect(mudancaDoAgente(linha(), "ligar", o)).toEqual({ ok: true, mudar: { ativo: true, publicado_em: AGORA } });
    expect(mudancaDoAgente(linha({ publicado_em: "2026-11-01T00:00:00Z" }), "ligar", o)).toEqual({ ok: true, mudar: { ativo: true } });
    expect(mudancaDoAgente(linha(), "ligar", { ...o, empresaNoAr: false })).toMatchObject({ ok: false, status: 409 });
    expect(mudancaDoAgente(linha({ agent_config: { companyName: "" } }), "ligar", o)).toMatchObject({ ok: false, status: 409 });
    expect(mudancaDoAgente(linha({ ativo: true }), "ligar", o)).toEqual({ ok: true, mudar: null });
  });
  test("o padrão só renomeia; arquivar desliga; arquivado não muda mais", () => {
    expect(mudancaDoAgente(linha({ padrao: true }), "arquivar", o)).toMatchObject({ ok: false, status: 409 });
    expect(mudancaDoAgente(linha({ padrao: true }), "desligar", o)).toMatchObject({ ok: false });
    expect(mudancaDoAgente(linha({ padrao: true, nome: "Tony" }), "renomear", { ...o, nome: "Tony 2" })).toEqual({ ok: true, mudar: { nome: "Tony 2" } });
    expect(mudancaDoAgente(linha({ ativo: true }), "arquivar", o)).toEqual({ ok: true, mudar: { arquivado_em: AGORA, ativo: false } });
    expect(mudancaDoAgente(linha({ arquivado_em: AGORA }), "renomear", { ...o, nome: "z" })).toMatchObject({ ok: false });
  });
});

test.describe("O agente nos avisos (D7)", () => {
  const PADRAO_ = { id: "p", nome: "Tony", padrao: true, arquivado_em: null };
  const CHALE = { id: "a-chales", nome: "Sites para chalés", padrao: false, arquivado_em: null };

  test("empresa só com o padrão não vê mudança; com extra, o nome de quem atendia", () => {
    expect(agenteNoAviso([PADRAO_], null)).toBeNull();
    expect(agenteNoAviso([PADRAO_, { ...CHALE, arquivado_em: "2026-11-27T00:00:00Z" }], null)).toBeNull();
    expect(agenteNoAviso([PADRAO_, CHALE], null)).toBe("Tony");
    expect(agenteNoAviso([PADRAO_, CHALE], "a-chales")).toBe("Sites para chalés");
  });

  test("os dois textos de aviso levam a linha só quando há nome", () => {
    const base = { nome: "Ana", phone: "5511912345678", resumo: "Quer o valor", abrir: null };
    expect(avisoComAgente(textoDoAviso(base), "Sites para chalés")).toContain("wa.me/5511912345678\n\n*Agente:* Sites para chalés\n\n*Pedido:*");
    expect(avisoComAgente(textoDoAviso(base), null)).toBe(textoDoAviso(base));
    expect(textoDoAviso(base)).not.toContain("Agente");
    const lead = { empresa: "Chalés da Toscana", phone: "5532999990000", mensagem: "Oi", abrir: null };
    expect(textoDoAvisoDeLeadDaCampanha({ ...lead, agente: "Sites para chalés" })).toBe(
      'Lead da campanha respondeu: Chalés da Toscana. Agente: Sites para chalés. Mensagem: "Oi".',
    );
    expect(textoDoAvisoDeLeadDaCampanha(lead)).toBe('Lead da campanha respondeu: Chalés da Toscana. Mensagem: "Oi".');
  });
});
