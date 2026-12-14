// R6 (T2-35): the held slot (status 'segurado') against every reader of agendamentos.status,
// including the three partial-index queries of 20261028193508.
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { criarEmpresa, novoPool, URL_DE_TESTE } from "./banco";
import { um } from "./fila";

const FONE = "5511900000000@s.whatsapp.net";
const BASE = "2030-01-01T12:00:00Z";

type Plano = { "Index Name"?: string; Plans?: Plano[] };

function indices(plano: Plano, vistos: string[] = []): string[] {
  if (typeof plano["Index Name"] === "string") vistos.push(plano["Index Name"]);
  for (const filho of plano.Plans ?? []) indices(filho, vistos);
  return vistos;
}

describe.skipIf(!URL_DE_TESTE)("agenda do núcleo: a vaga segurada (T2-35)", () => {
  let pool: pg.Pool;
  let a: string;

  beforeAll(async () => {
    pool = novoPool();
    a = await criarEmpresa(pool, "segurado");
  });
  afterAll(() => pool.end());
  beforeEach(async () => {
    await pool.query("truncate public.agendamentos cascade");
  });

  const agendar = async (o: {
    inicio: Date;
    status?: "confirmado" | "segurado";
    enviado?: Date | null;
    falhou?: boolean;
    fone?: string;
  }) => {
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.agendamentos
         (client_id, phone, servico_nome, inicio, fim, status, origem, segurado_ate,
          lembrete_enviado_em, lembrete_falhou_em, created_at)
       values ($1,$2,'Corte',$3,$4,$5,'ia',$6,$7,$8, now() - interval '1 day')
       returning id`,
      [
        a,
        o.fone ?? FONE,
        o.inicio.toISOString(),
        new Date(o.inicio.getTime() + 1_800_000).toISOString(),
        o.status ?? "confirmado",
        o.status === "segurado" ? new Date(o.inicio.getTime() + 3_600_000).toISOString() : null,
        o.enviado ?? null,
        o.falhou ? new Date().toISOString() : null,
      ],
    );
    return Number(rows[0].id);
  };

  it("R6: a vaga segurada ocupa a agenda, então o horário livre não a oferece", async () => {
    const inicio = new Date(Date.now() + 24 * 3_600_000);
    const segurado = await agendar({ inicio, status: "segurado" });
    // The busy-slot predicate of lib/agenda-servidor.ts (ocupadosDoTenant).
    const ocupados = (
      await pool.query<{ id: string }>(
        `select id from public.agendamentos
          where client_id = $1 and status in ('confirmado', 'segurado') and inicio < $2 and fim > $3`,
        [a, new Date(inicio.getTime() + 1_800_000).toISOString(), inicio.toISOString()],
      )
    ).rows.map((x) => Number(x.id));
    expect(ocupados).toEqual([segurado]);
  });

  it("R6: o lembrete ignora a vaga segurada e o aviso de falha do dono também", async () => {
    const daqui = (h: number) => new Date(Date.now() + h * 3_600_000);
    const marcado = await agendar({ inicio: daqui(24) });
    const segurado = await agendar({ inicio: daqui(25), status: "segurado" });
    // The window predicate of app/api/agenda/lembretes/route.ts (pendentesDaEmpresa).
    const lembretes = (
      await pool.query<{ id: string }>(
        `select id from public.agendamentos
          where client_id = $1 and status = 'confirmado' and lembrete_enviado_em is null
            and inicio >= $2 and inicio < $3 and created_at < now()
          order by inicio limit 12`,
        [a, daqui(20).toISOString(), daqui(30).toISOString()],
      )
    ).rows.map((x) => Number(x.id));
    expect(lembretes).toEqual([marcado]);

    await pool.query("update public.agendamentos set lembrete_falhou_em = now() where id = $1", [segurado]);
    const semFalha = await um<{ n: string }>(
      pool,
      "select count(*) n from public.admin_lembretes_com_falha(array[$1]::uuid[])",
      [a],
    );
    expect(Number(semFalha.n)).toBe(0);
    await pool.query("update public.agendamentos set lembrete_falhou_em = now() where id = $1", [marcado]);
    const comFalha = await um<{ falhas: number }>(pool, "select * from public.admin_lembretes_com_falha(array[$1]::uuid[])", [a]);
    expect(comFalha.falhas).toBe(1);
  });

  it("R6: os três índices parciais de 20261028193508 continuam valendo", async () => {
    await pool.query(
      `insert into public.agendamentos
         (client_id, phone, servico_nome, inicio, fim, status, origem, lembrete_enviado_em, created_at)
       select $1,
              '55119000000' || lpad((g % 10)::text, 2, '0') || '@s.whatsapp.net',
              'Corte',
              $2::timestamptz + (g * interval '30 minutes'),
              $2::timestamptz + (g * interval '30 minutes') + interval '30 minutes',
              'confirmado', 'ia', now(), now() - interval '1 day'
         from generate_series(0, $3::int - 1) g`,
      [a, BASE, 2000],
    );
    // One pending reminder (the first row) and three failed ones, against 2000 booked rows.
    await pool.query(
      "update public.agendamentos set lembrete_enviado_em = null where id = (select min(id) from public.agendamentos where client_id = $1)",
      [a],
    );
    await pool.query(
      `update public.agendamentos set lembrete_falhou_em = now(), lembrete_enviado_em = null
        where id in (select id from public.agendamentos where client_id = $1 order by id offset 100 limit 3)`,
      [a],
    );
    await pool.query("analyze public.agendamentos");

    const plano = async (sql: string) => {
      const { rows } = await pool.query(`explain (format json) ${sql}`);
      const json = (rows[0] as { "QUERY PLAN": { Plan: Plano }[] })["QUERY PLAN"];
      return indices(json[0].Plan);
    };

    expect(
      await plano(
        `select id from public.agendamentos
          where client_id = '${a}'::uuid and phone = '${FONE}' and status = 'confirmado' and inicio > now()
          order by inicio limit 5`,
      ),
    ).toContain("agendamentos_do_contato");
    expect(
      await plano(
        `select id from public.agendamentos
          where client_id = '${a}'::uuid and status = 'confirmado' and lembrete_enviado_em is null
            and inicio >= '${BASE}'::timestamptz and inicio < '${BASE}'::timestamptz + interval '1 day'
            and created_at < now()
          order by inicio limit 12`,
      ),
    ).toContain("agendamentos_lembrete_pendente");
    expect(
      await plano(
        `select id from public.agendamentos
          where client_id = '${a}'::uuid and status = 'confirmado' and lembrete_enviado_em is null
            and lembrete_falhou_em is not null and inicio > now()
          order by inicio limit 12`,
      ),
    ).toContain("agendamentos_lembrete_com_falha");
  });
});
