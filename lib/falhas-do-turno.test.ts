import { describe, expect, it } from "vitest";
import { TAMANHO_DO_ERRO, falhaDoTurno, semDadosDoContato } from "./falhas-do-turno";

describe("semDadosDoContato: nenhum telefone nem JID vai para agent_turns.falhas", () => {
  it("tira JID de número, de grupo e lid", () => {
    expect(semDadosDoContato("jid: 553398020408@s.whatsapp.net")).toBe("jid: [jid]");
    expect(semDadosDoContato("grupo 120363000000000000@g.us fora")).toBe("grupo [jid] fora");
    expect(semDadosDoContato("abc123@lid")).toBe("[jid]");
  });
  it("tira telefone solto, com mais e formatado", () => {
    expect(semDadosDoContato("number 5533980204081 recusado")).toBe("number [telefone] recusado");
    expect(semDadosDoContato("+55 33 98020-4081 falhou")).toBe("[telefone] falhou");
    expect(semDadosDoContato("(33) 98020-4081")).toBe("[telefone]");
  });
  it("não mexe em status, datas nem contagens", () => {
    const t = "HTTP 400: Bad Request (3 tentativas) em 2026-12-05 14:13:09, id 6230";
    expect(semDadosDoContato(t)).toBe(t);
  });
});

describe("falhaDoTurno", () => {
  it("guarda o motivo da Evolution sem o número e corta em 300", () => {
    const f = falhaDoTurno("aviso_pedido", "HTTP 400: exists: false, jid: 553398020408@s.whatsapp.net (3 tentativas)");
    expect(f).toEqual({ etapa: "aviso_pedido", erro: "HTTP 400: exists: false, jid: [jid] (3 tentativas)" });
    expect(falhaDoTurno("aviso_pedido", "x".repeat(900)).erro).toHaveLength(TAMANHO_DO_ERRO);
  });
});
