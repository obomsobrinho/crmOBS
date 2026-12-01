// RECALCULAR OS TRÊS ESTADOS DAS CAMPANHAS JÁ ENVIADAS (dono, 01/12/2026): sem resposta,
// só robô e respondeu, pela regra de hoje (`respostasDosEnvios` com `marcarRoboPelaIa`),
// sobre TODOS os envios (o cron só olha os últimos 14 dias). Sem `--gravar` só mostra.
//   node scripts/recalcular-robos.mjs [--gravar]
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const raiz = fileURLToPath(new URL("..", import.meta.url));
process.loadEnvFile(`${raiz}.env.local`);
const jiti = createJiti(import.meta.url, { alias: { "server-only": `${raiz}scripts/ensaio/vazio.ts`, "@": raiz } });
const { createServiceClient } = await jiti.import(`${raiz}lib/supabase/service.ts`);
const { mensagensRecebidas, turnosDoAgente } = await jiti.import(`${raiz}features/campanhas/server/cron.ts`);
const { respostasDosEnvios, marcarRoboPelaIa } = await jiti.import(`${raiz}features/campanhas/regras.ts`);

const gravar = process.argv.includes("--gravar");
const svc = createServiceClient();
const { data, error } = await svc.rpc("prospeccao_em_observacao", { p_desde: "2020-01-01T00:00:00Z" });
if (error) throw error;
const porEmpresa = new Map();
for (const o of data ?? []) {
  if (!o.client_id || !o.telefone || !o.enviado_em) continue;
  const l = porEmpresa.get(o.client_id) ?? [];
  l.push({ campanhaId: o.campanha_id, leadId: o.lead_id, telefone: o.telefone, atual: o.status, enviadoEm: Date.parse(o.enviado_em) });
  porEmpresa.set(o.client_id, l);
}
const mudancas = [];
for (const [clientId, envios] of porEmpresa) {
  const fones = [...new Set(envios.map((e) => e.telefone))];
  const desde = Math.min(...envios.map((e) => e.enviadoEm));
  const [recebidas, turnos] = await Promise.all([mensagensRecebidas(svc, clientId, fones, desde), turnosDoAgente(svc, clientId, fones, desde)]);
  // Todos como "enviado": a regra decide do zero.
  const achadas = respostasDosEnvios(envios.map((e) => ({ ...e, situacao: "enviado" })), marcarRoboPelaIa(recebidas, turnos));
  for (const e of envios) {
    const a = achadas.find((x) => x.campanhaId === e.campanhaId && x.leadId === e.leadId);
    const novo = a?.respondeuEm !== undefined ? "respondeu" : a?.roboEm !== undefined ? "robo" : "enviado";
    if (novo === e.atual) continue;
    const em = a?.respondeuEm ?? a?.roboEm ?? null;
    mudancas.push({ ...e, novo, em });
  }
}
for (const m of mudancas) console.log(`${m.atual} -> ${m.novo}  campanha ${m.campanhaId.slice(0, 8)}  lead ${m.leadId.slice(0, 8)}`);
console.log(`${mudancas.length} mudança(s)${gravar ? ", gravando" : " (sem --gravar, nada gravado)"}`);
if (gravar) {
  for (const m of mudancas) {
    const { error: uErr } = await svc
      .from("prospeccao_campanha_leads")
      .update({ status: m.novo, respondeu_em: m.em === null ? null : new Date(m.em).toISOString() })
      .eq("campanha_id", m.campanhaId)
      .eq("lead_id", m.leadId)
      .eq("status", m.atual);
    if (uErr) throw uErr;
  }
  console.log("gravado");
}
