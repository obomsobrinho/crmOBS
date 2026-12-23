// Alerts to the product owner (spec 15.2) on the real SQL, and the class of a real model failure.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentError } from "@/lib/agent";
import { alertasDoNucleo, type MedidaDosAlertas } from "../regras/alertas";
import { avisarODono } from "../server/alertas";
import { classeDaFalha } from "../server/worker";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { falsos, type Falsos } from "./falsos";

vi.mock("server-only", () => ({}));

const FONE = "5511900000001@s.whatsapp.net";
const CALMA: MedidaDosAlertas = { esperando: 0, espera_segundos: 0, execucoes: 0, falhas: 0, envios_sem_resposta: 0 };
const tipos = (m: Partial<MedidaDosAlertas>) => alertasDoNucleo({ ...CALMA, ...m }).map((a) => a.tipo);

describe("limits of the alerts", () => {
  it("each one only past its limit", () => {
    expect(tipos({})).toEqual([]);
    expect(tipos({ esperando: 1, espera_segundos: 300 })).toEqual([]);
    expect(tipos({ esperando: 1, espera_segundos: 301 })).toEqual(["fila"]);
    expect(tipos({ execucoes: 2, falhas: 2 })).toEqual([]);
    expect(tipos({ execucoes: 15, falhas: 3 })).toEqual([]);
    expect(tipos({ execucoes: 14, falhas: 3 })).toEqual(["falhas"]);
    expect(tipos({ envios_sem_resposta: 5 })).toEqual([]);
    expect(tipos({ envios_sem_resposta: 6 })).toEqual(["envios"]);
  });

  it("the model being down is an outside failure: the core insists for 30 minutes (F5)", () => {
    expect(classeDaFalha(new AgentError("o modelo respondeu com erro (503)", true))).toBe("fora");
    expect(classeDaFalha(new Error("x"))).toBe("nossa");
  });
});

describe.skipIf(!URL_DE_TESTE)("alerts on the database", () => {
  let pool: pg.Pool;
  let real: string;
  let f: Falsos;
  let n = 0;

  beforeAll(() => {
    pool = novoPool();
  });
  afterAll(() => pool.end());
  beforeEach(async () => {
    await pool.query(
      "truncate public.nucleo_alertas, public.nucleo_saida, public.nucleo_passos, public.nucleo_acoes, public.nucleo_execucoes, public.nucleo_eventos, public.nucleo_conversas cascade",
    );
    await pool.query("update public.clients set nucleo_modo = 'desligado'");
    real = await criarEmpresa(pool, "alertas");
    await pool.query("update public.clients set nucleo_modo = 'real' where id = $1", [real]);
    f = falsos(pool);
  });

  const espera = (client: string, phone: string, minutos: number, consumida = false) =>
    pool.query(
      `insert into public.nucleo_eventos (client_id, phone, tipo, modo, chave, criado_em, consumido_em)
       values ($1, $2, 'mensagem', 'real', $3, now() - make_interval(mins => $4), case when $5 then now() end)`,
      [client, phone, `A${++n}`, minutos, consumida],
    );
  const execucao = (resultado: string, minutos = 1) =>
    pool.query(
      `insert into public.nucleo_execucoes (client_id, phone, rodada_id, motor_versao, modo, inicio, fim, resultado)
       values ($1, $2, gen_random_uuid(), 't', 'real', now() - make_interval(mins => $3), now(), $4)`,
      [real, FONE, minutos, resultado],
    );
  const medir = () => f.portas.rpc("nucleo_medir_alertas", {});

  it("counts only companies in real, real phones and what is still waiting", async () => {
    const outra = await criarEmpresa(pool, "alertas-observa");
    await pool.query("update public.clients set nucleo_modo = 'observa' where id = $1", [outra]);
    await espera(outra, FONE, 30);
    await espera(real, "5500000000001@s.whatsapp.net", 30);
    await espera(real, FONE, 30, true);
    await execucao("falhou", 20);
    expect(await medir()).toEqual(CALMA);
    await espera(real, FONE, 7);
    await execucao("falhou");
    await execucao("enviou");
    expect(await medir()).toMatchObject({ esperando: 1, espera_segundos: 420, execucoes: 2, falhas: 1 });
  });

  it("the same alert goes out once per hour, and two calls at the same time send one", async () => {
    await espera(real, FONE, 7);
    await Promise.all([avisarODono(f.portas), avisarODono(f.portas)]);
    expect(f.alertas).toHaveLength(1);
    expect(f.alertas[0]).toContain("1 mensagem de cliente espera resposta da IA. A mais antiga está parada há 7 minutos.");
    await pool.query("update public.nucleo_alertas set enviado_em = now() - interval '61 minutes'");
    await avisarODono(f.portas);
    expect(f.alertas).toHaveLength(2);
  });

  it("an alert nobody received is tried again", async () => {
    await espera(real, FONE, 7);
    f.donoRecebe(false);
    expect(await avisarODono(f.portas)).toBe(0);
    f.donoRecebe(true);
    expect(await avisarODono(f.portas)).toBe(1);
  });
});
