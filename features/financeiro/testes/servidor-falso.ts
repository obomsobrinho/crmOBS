// Runs the REAL Financeiro source, the REAL browser call (`chamarApi`) and the REAL route handlers
// over the REAL SQL. Only the session, the Supabase clients and Storage are fake: the test file
// mocks `@/lib/auth`, `@/lib/supabase/server`, `@/lib/supabase/service` and `@/lib/team-servidor`
// with what `estado` holds. Never imported by app code.
import { NextRequest } from "next/server";
import type pg from "pg";
import type { Supa } from "@/lib/supabase/tipos";
import { fonteDoBancoFinanceiro, type FonteFinanceiro } from "../api/fonte";
import { POST as criar } from "@/app/api/financeiro/cobrancas/route";
import { POST as cancelar } from "@/app/api/financeiro/cobrancas/[id]/cancelar/route";
import { POST as corrigir } from "@/app/api/financeiro/cobrancas/[id]/corrigir/route";
import { POST as descontar } from "@/app/api/financeiro/cobrancas/[id]/descontar/route";
import { POST as estornar } from "@/app/api/financeiro/cobrancas/[id]/estornar/route";
import { POST as exito } from "@/app/api/financeiro/cobrancas/[id]/exito/route";
import { POST as receber } from "@/app/api/financeiro/cobrancas/[id]/receber/route";
import { POST as renegociar } from "@/app/api/financeiro/cobrancas/[id]/renegociar/route";
import { POST as criarDespesa } from "@/app/api/financeiro/despesas/route";
import { PATCH as mudarDespesa } from "@/app/api/financeiro/despesas/[id]/route";
import { POST as resolverHorario } from "@/app/api/financeiro/horarios/[id]/route";
import { GET as abrir, POST as anexar } from "@/app/api/financeiro/pagamentos/[id]/comprovante/route";
import { POST as envio } from "@/app/api/financeiro/pagamentos/[id]/comprovante/envio/route";
import { DELETE as removerServico, PATCH as salvarServico } from "@/app/api/financeiro/servicos/[id]/route";
import { POST as criarServico } from "@/app/api/financeiro/servicos/route";
import { POST as criarForma, PUT as salvarFormas } from "@/app/api/financeiro/formas/route";
import { PATCH as salvarForma } from "@/app/api/financeiro/formas/[id]/route";
import { armazenamento, supabaseFalso } from "./supabase-falso";

export interface Pessoa {
  clientId: string;
  userId: string;
  papel: "dono" | "atendente";
  bloqueada?: boolean;
  avisos?: string | null;
}

export const estado: {
  pessoa: Pessoa | null;
  servico: unknown;
  /** Every route call, to check statuses. */
  chamadas: { metodo: string; rota: string; status: number }[];
} = { pessoa: null, servico: null, chamadas: [] };

/** The session `getMyClient` answers. */
export function sessao() {
  const p = estado.pessoa;
  return p
    ? {
        id: p.clientId,
        userId: p.userId,
        role: p.papel,
        avisos: p.avisos ?? null,
        contaDesativada: false,
        access: { blocked: !!p.bloqueada, message: "Sua conta está em modo leitura." },
      }
    : null;
}

type Contexto = { params: Promise<{ id: string }> };
type Rota = (req: NextRequest, ctx: Contexto) => Promise<Response>;
const rota = (f: unknown) => f as Rota;

const ROTAS: [string, RegExp, Rota][] = [
  ["POST", /^cobrancas$/, rota(criar)],
  ["POST", /^cobrancas\/(\d+)\/cancelar$/, rota(cancelar)],
  ["POST", /^cobrancas\/(\d+)\/corrigir$/, rota(corrigir)],
  ["POST", /^cobrancas\/(\d+)\/descontar$/, rota(descontar)],
  ["POST", /^cobrancas\/(\d+)\/estornar$/, rota(estornar)],
  ["POST", /^cobrancas\/(\d+)\/exito$/, rota(exito)],
  ["POST", /^cobrancas\/(\d+)\/receber$/, rota(receber)],
  ["POST", /^cobrancas\/(\d+)\/renegociar$/, rota(renegociar)],
  ["POST", /^despesas$/, rota(criarDespesa)],
  ["PATCH", /^despesas\/(\d+)$/, rota(mudarDespesa)],
  ["POST", /^horarios\/(\d+)$/, rota(resolverHorario)],
  ["GET", /^pagamentos\/(\d+)\/comprovante$/, rota(abrir)],
  ["POST", /^pagamentos\/(\d+)\/comprovante$/, rota(anexar)],
  ["POST", /^pagamentos\/(\d+)\/comprovante\/envio$/, rota(envio)],
  ["POST", /^servicos$/, rota(criarServico)],
  ["PUT", /^formas$/, rota(salvarFormas)],
  ["POST", /^formas$/, rota(criarForma)],
  ["PATCH", /^formas\/(\d+)$/, rota(salvarForma)],
  ["PATCH", /^servicos\/(\d+)$/, rota(salvarServico)],
  ["DELETE", /^servicos\/(\d+)$/, rota(removerServico)],
];

/** The global `fetch` of the test: the app's routes, invoked with a `NextRequest`. */
export async function buscarNaRota(url: string, init: RequestInit = {}): Promise<Response> {
  const metodo = init.method ?? "GET";
  const caminho = url.replace("/api/financeiro/", "");
  for (const [m, padrao, tratar] of ROTAS) {
    const achou = m === metodo ? padrao.exec(caminho) : null;
    if (!achou) continue;
    const req = new NextRequest(`http://app.test${url}`, {
      method: metodo,
      headers: init.headers,
      body: init.body as string | undefined,
    });
    const res = await tratar(req, { params: Promise.resolve({ id: achou[1] ?? "" }) });
    estado.chamadas.push({ metodo, rota: caminho, status: res.status });
    return res;
  }
  throw new Error(`no route for ${metodo} ${url}`);
}

export function servidorFalso(pool: pg.Pool) {
  const storage = armazenamento();
  estado.servico = supabaseFalso(pool, { role: "service_role" }, storage);
  estado.chamadas = [];

  /** The browser source of one person: each call runs with that session. */
  function fonteDe(pessoa: Pessoa, fora: string[] = []): FonteFinanceiro {
    const navegador = supabaseFalso(pool, { role: "authenticated", userId: pessoa.userId }, storage);
    // eslint-disable-next-line no-restricted-syntax -- the fake implements only the calls the source makes
    const fonte = fonteDoBancoFinanceiro(navegador as unknown as Supa, pessoa.clientId, fora);
    return new Proxy(fonte, {
      get(alvo, nome) {
        const metodo = alvo[nome as keyof FonteFinanceiro] as (...a: unknown[]) => unknown;
        return (...args: unknown[]) => {
          estado.pessoa = pessoa;
          return metodo(...args);
        };
      },
    });
  }

  return { storage, fonteDe };
}
