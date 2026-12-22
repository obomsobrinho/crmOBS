// Gate 1 replay (T3B-25): the labeled real OBS rounds run again on the CURRENT core, same history and same customer
// messages, so the owner labels the new replies against the old ones. Paid, read only on the database (the launcher
// swaps the service client), writes only the file named in --saida (keep it in dados-reais/, gitignored).
//   node scripts/replay-rodadas-do-nucleo.mjs --rodadas <rodadas.json> --rotulos <rotulos.jsonl> --teto 0.15 --saida <file.json>
import { readFileSync, writeFileSync } from "node:fs";
import { envDoServidor } from "@/lib/env";
// eslint-disable-next-line no-restricted-imports -- test runner outside the app: the launcher swaps this client for the read-only one
import { createServiceClient } from "@/lib/supabase/service";
import { criarMotor } from "../casos-pagos/motor";
import { carregarObs, escritorioDeTeste } from "../casos-pagos/empresas";
import { runAgent } from "@/lib/agent";

type Linha = { de: "ia" | "cliente" | "time"; texto: string };
type Rodada = { id: string; inicio: string; antes: Linha[]; cliente: string[]; nucleo: string[]; atual: string[] };

function arg(args: string[], nome: string): string | null {
  const i = args.indexOf(`--${nome}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : null;
}

const spTexto = (iso: string) => {
  const d = new Date(Date.parse(iso) - 3 * 3600_000);
  return d.toISOString().slice(0, 19).replace("T", " ");
};

export async function principal(args: string[]): Promise<void> {
  const rodadasArq = arg(args, "rodadas");
  const rotulosArq = arg(args, "rotulos");
  const saida = arg(args, "saida");
  const teto = Number(arg(args, "teto"));
  if (!rodadasArq || !rotulosArq || !saida) throw new Error("--rodadas, --rotulos e --saida são obrigatórios.");
  if (!Number.isFinite(teto) || teto <= 0) throw new Error("--teto <usd> é obrigatório (rodada paga).");
  const apiKey = envDoServidor("OPENAI_API_KEY") ?? "";
  if (!apiKey) throw new Error("Defina OPENAI_API_KEY no .env.local.");

  const rodadas = JSON.parse(readFileSync(rodadasArq, "utf8")) as Rodada[];
  const rotulados = new Set(
    readFileSync(rotulosArq, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { id: string; aba: string; motor: string })
      .filter((r) => r.aba === "atendimento" && r.motor === "nucleo")
      .map((r) => r.id.split(":")[0]),
  );
  const alvo = rodadas.filter((r) => rotulados.has(r.id));
  const obs = await carregarObs(createServiceClient(), apiKey, true);
  const escritorio = escritorioDeTeste();
  void escritorio;

  let total = 0;
  const out: unknown[] = [];
  for (const r of alvo) {
    if (total >= teto) {
      console.log(`${r.id.slice(0, 8)}: not started, cap US$ ${teto} reached`);
      out.push({ id: r.id, erro: "cap reached" });
      continue;
    }
    const m = criarMotor({ empresa: obs, modelo: runAgent, apiKey, seco: false, caso: `REAL-${r.id.slice(0, 8)}` });
    try {
      for (const l of r.antes) {
        if (l.de === "cliente") m.cliente(l.texto);
        else if (l.de === "time") m.pessoa(l.texto);
        else m.ia(l.texto);
      }
      for (const c of r.cliente) m.cliente(c);
      const t = await m.turno("t1", spTexto(r.inicio));
      total += m.custo();
      console.log(`${r.id.slice(0, 8)}: ${t.mensagens.length} msg, US$ ${m.custo().toFixed(4)} (total ${total.toFixed(4)})`);
      out.push({ id: r.id, cliente: r.cliente, nucleoAntigo: r.nucleo, atual: r.atual, nucleoNovo: t.mensagens, chamadas: t.chamadas.map((c) => c.nome), custoUsd: m.custo() });
    } catch (e) {
      total += m.custo();
      out.push({ id: r.id, erro: e instanceof Error ? e.message : String(e) });
      console.log(`${r.id.slice(0, 8)}: error ${e instanceof Error ? e.message : e}`);
    }
  }
  writeFileSync(saida, JSON.stringify({ em: new Date().toISOString(), totalUsd: total, rodadas: out }, null, 2));
  console.log(`Total US$ ${total.toFixed(4)}; saída: ${saida}`);
}
