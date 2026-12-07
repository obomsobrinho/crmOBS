import { describe, expect, it } from "vitest";
import { descricaoDaRecusa, descricaoDoErroDeRede, enviarComTentativas, type ResultadoDoEnvio } from "./aviso-tentativas";

const semEspera = async () => {};

describe("enviarComTentativas: o aviso tenta 3 vezes e diz por que falhou", () => {
  it("sai na primeira: não repete nem espera", async () => {
    const esperas: number[] = [];
    let chamadas = 0;
    const r = await enviarComTentativas(async () => (chamadas++, { ok: true }), { dormir: async (ms) => void esperas.push(ms) });
    expect(r).toEqual({ ok: true, tentativas: 1 });
    expect(chamadas).toBe(1);
    expect(esperas).toEqual([]);
  });

  it("recusado na 1ª e aceito na 2ª: para ali, esperando o intervalo configurado", async () => {
    const respostas: ResultadoDoEnvio[] = [{ ok: false, erro: "HTTP 500" }, { ok: true }];
    const esperas: number[] = [];
    const r = await enviarComTentativas(async () => respostas.shift()!, { dormir: async (ms) => void esperas.push(ms) });
    expect(r).toEqual({ ok: true, tentativas: 2 });
    expect(esperas).toEqual([3000]);
  });

  it("recusado nas 3: devolve o erro da última com a contagem, esperando 3 s e 6 s", async () => {
    const esperas: number[] = [];
    let n = 0;
    const r = await enviarComTentativas(async () => ({ ok: false, erro: `HTTP 400: tentativa ${++n}` }), {
      dormir: async (ms) => void esperas.push(ms),
    });
    expect(r.ok).toBe(false);
    expect(r.tentativas).toBe(3);
    expect(r.erro).toBe("HTTP 400: tentativa 3 (3 tentativas)");
    expect(esperas).toEqual([3000, 6000]);
  });

  it("um envio que lança conta como falha da tentativa e não derruba o aviso", async () => {
    let n = 0;
    const r = await enviarComTentativas(
      async () => {
        if (++n === 1) throw new Error("fetch failed");
        return { ok: true };
      },
      { dormir: semEspera }
    );
    expect(r).toEqual({ ok: true, tentativas: 2 });
  });

  it("sem erro informado usa a frase de sempre", async () => {
    const r = await enviarComTentativas(async () => ({ ok: false }), { esperaMs: [], dormir: semEspera });
    expect(r).toEqual({ ok: false, erro: "recusado pela Evolution", tentativas: 1 });
  });
});

describe("descricaoDaRecusa: status e mensagem da Evolution", () => {
  it("lê response.message em lista", () => {
    const corpo = JSON.stringify({ status: 400, error: "Bad Request", response: { message: ["Error: not connected"] } });
    expect(descricaoDaRecusa(400, corpo)).toBe("HTTP 400: Bad Request; Error: not connected");
  });
  it("lê message simples e objeto", () => {
    expect(descricaoDaRecusa(500, JSON.stringify({ message: "Connection Closed" }))).toBe("HTTP 500: Connection Closed");
    expect(descricaoDaRecusa(400, JSON.stringify({ response: { message: [{ exists: false }] } }))).toContain('"exists":false');
  });
  it("corpo que não é JSON entra cortado; vazio fica só o status", () => {
    expect(descricaoDaRecusa(502, "<html>bad gateway</html>")).toBe("HTTP 502: <html>bad gateway</html>");
    expect(descricaoDaRecusa(502, "x".repeat(500)).length).toBeLessThan(220);
    expect(descricaoDaRecusa(503, "")).toBe("HTTP 503");
  });
});

describe("descricaoDoErroDeRede", () => {
  it("timeout e aborto viram uma frase", () => {
    const t = new Error("The operation timed out");
    t.name = "TimeoutError";
    expect(descricaoDoErroDeRede(t)).toBe("tempo esgotado (timeout)");
    expect(descricaoDoErroDeRede(new Error("fetch failed"))).toBe("fetch failed");
    expect(descricaoDoErroDeRede(undefined)).toBe("falha de rede");
  });
});
