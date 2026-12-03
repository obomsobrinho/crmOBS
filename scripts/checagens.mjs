// Offline, deterministic repo checks (audit F13, 02/10/2026). No network, no
// database, no paid call. `npm run checar`; also run by e2e/checagens.design.spec.ts.
//
// ERRORS (exit 1; the n8n check is strict, so `--estrito` is accepted but redundant):
//  1. supabase/migrations: file name `<14-digit UTC>_<snake>.sql`, unique and
//     strictly increasing timestamps, and every migration after 20261001160000
//     opens with a `--` comment header and has no em or en dash.
//  2. Every `docs/...md` path cited in .claude/rules/*.md and CLAUDE.md exists
//     (a "why:" that points nowhere is a rule nobody can audit).
//  3. n8n webhooks (audit R-01): every `n8n-nodes-base.webhook` node in n8n/*.json
//     has a `{{N8N_WEBHOOK_PATH_*}}` placeholder path (a real path is a secret) and
//     a placeholder `webhookId`; the app-called ones (not `Webhook EVO`, which
//     Evolution calls) have `authentication: headerAuth`.
//  4. n8n Evolution sends (03/10/2026): every `n8n-nodes-evolution-api.evolutionApi`
//     node is reached ONLY through the TRUE output of an IF named `Telefone real?...`
//     whose condition drops phones starting with 5500 (DDD 00, the test phone).
//  5. Evolution webhook (27/10/2026): lib/evolution.ts asks for `base64: true` and
//     never `base64: false` (n8n reads media from `data.message.base64`; with false,
//     no audio, image or document of a CRM-created instance ever reached the AI).
//  6. Every app/api route that reads a body, form or query crosses a schema
//     (lerCorpo, lerConsulta, lerFormulario, conferirNaSombra or a .safeParse);
//     a route that reads no input is in ISENTAS with the reason.
import fs from "node:fs";
import path from "node:path";

const raiz = path.resolve(import.meta.dirname, "..");
const erros = [];
const ler = (p) => fs.readFileSync(path.join(raiz, p), "utf8");
const lista = (dir, ext) =>
  fs.existsSync(path.join(raiz, dir))
    ? fs.readdirSync(path.join(raiz, dir)).filter((f) => f.endsWith(ext)).sort()
    : [];

// 1. Migrations
const CORTE = "20261001160000";
let anterior = "";
for (const f of lista("supabase/migrations", ".sql")) {
  const m = f.match(/^(\d{14})_([a-z0-9_]+)\.sql$/);
  if (!m) {
    erros.push(`migration ${f}: name must be <14-digit UTC>_<snake_case>.sql`);
    continue;
  }
  if (m[1] === anterior) erros.push(`migration ${f}: duplicated timestamp ${m[1]}`);
  if (m[1] < anterior) erros.push(`migration ${f}: timestamp goes backwards`);
  anterior = m[1];
  if (m[1] <= CORTE) continue;
  const texto = ler(`supabase/migrations/${f}`);
  if (!texto.trimStart().startsWith("--")) erros.push(`migration ${f}: must open with a -- comment header saying why`);
  if (new RegExp("[\\u2013\\u2014]").test(texto)) erros.push(`migration ${f}: no em dash or en dash`);
}

// 2. Doc references in the rules
const fontes = [...lista(".claude/rules", ".md").map((f) => `.claude/rules/${f}`), "CLAUDE.md"];
for (const arq of fontes) {
  const vistos = new Set();
  for (const m of ler(arq).matchAll(/docs\/[A-Za-z0-9_\-./]+?\.md/g)) {
    if (vistos.has(m[0])) continue;
    vistos.add(m[0]);
    if (m[0].includes("*") || m[0].includes("<")) continue;
    if (!fs.existsSync(path.join(raiz, m[0]))) erros.push(`${arq}: cites ${m[0]}, which does not exist`);
  }
}

// 3. n8n webhooks
const PATH_OK = /^{{N8N_WEBHOOK_PATH_[A-Z_]+}}$/;
const ID_OK = /^{{N8N_WEBHOOK_ID_[A-Z_]+}}$/;
const SEM_AUTH = new Set(["Webhook EVO"]);
for (const f of lista("n8n", ".json")) {
  let json;
  try {
    json = JSON.parse(ler(`n8n/${f}`));
  } catch {
    erros.push(`n8n/${f}: invalid JSON`);
    continue;
  }
  for (const n of json.nodes ?? []) {
    if (n.type !== "n8n-nodes-base.webhook") continue;
    if (!PATH_OK.test(String(n.parameters?.path ?? ""))) erros.push(`n8n/${f}: webhook "${n.name}" path must be a {{N8N_WEBHOOK_PATH_*}} placeholder`);
    if (n.webhookId !== undefined && !ID_OK.test(String(n.webhookId))) erros.push(`n8n/${f}: webhook "${n.name}" webhookId must be a {{N8N_WEBHOOK_ID_*}} placeholder`);
    if (!SEM_AUTH.has(n.name) && n.parameters?.authentication !== "headerAuth") erros.push(`n8n/${f}: webhook "${n.name}" must have authentication headerAuth`);
  }
}

// 4. n8n Evolution sends behind the test-phone IF
const EVOLUTION = "n8n-nodes-evolution-api.evolutionApi";
for (const f of lista("n8n", ".json")) {
  let json;
  try {
    json = JSON.parse(ler(`n8n/${f}`));
  } catch {
    continue;
  }
  const porNome = new Map((json.nodes ?? []).map((n) => [n.name, n]));
  const entradas = new Map();
  for (const [origem, saidas] of Object.entries(json.connections ?? {})) {
    (saidas.main ?? []).forEach((alvos, saida) => {
      for (const a of alvos ?? []) {
        if (!entradas.has(a.node)) entradas.set(a.node, []);
        entradas.get(a.node).push({ origem, saida });
      }
    });
  }
  const guarda = (nome) => {
    const n = porNome.get(nome);
    return (
      n?.type === "n8n-nodes-base.if" &&
      !n.disabled &&
      nome.startsWith("Telefone real?") &&
      JSON.stringify(n.parameters ?? {}).includes("startsWith('5500')")
    );
  };
  // Upstream walk: a node is safe when every path into it, back to the trigger,
  // crosses the TRUE output of a guard (a guard's FALSE output is never safe).
  const seguro = (nome, vistos = new Set()) => {
    if (vistos.has(nome)) return true;
    vistos.add(nome);
    const ent = entradas.get(nome) ?? [];
    if (!ent.length) return false;
    return ent.every(({ origem, saida }) => {
      if (guarda(origem)) return saida === 0;
      return seguro(origem, vistos);
    });
  };
  for (const n of json.nodes ?? []) {
    if (n.type !== EVOLUTION || n.disabled) continue;
    if (!seguro(n.name)) erros.push(`n8n/${f}: Evolution node "${n.name}" must be reached only through the TRUE output of a "Telefone real?" IF (test phone never reaches Evolution)`);
  }
}

// 5. Evolution webhook with base64 (comments stripped: they may quote the old value)
{
  const codigo = ler("lib/evolution.ts").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  if (/base64\s*:\s*false/.test(codigo)) erros.push("lib/evolution.ts: webhook must use base64: true (n8n reads media from data.message.base64)");
  if (!/base64\s*:\s*true/.test(codigo)) erros.push("lib/evolution.ts: webhook config must set base64: true");
}

// CARACTERE DE CONTROLE EM TEXTO (07/10/2026): um `\b` de regex escrito por
// script virou o caractere backspace (0x08) e a expressão passou a nunca casar,
// então o teste "aprovava" sem conferir nada (achado em e2e/atendimento.serial
// e nos casos novos da bateria). Nenhum arquivo de texto do repo tem motivo
// para ter controle além de tab, quebra de linha e retorno de carro.
const TEXTO = /\.(ts|tsx|mjs|js|md|sql|json|css)$/;
const PULAR = new Set(["node_modules", ".next", ".git", "test-results", "playwright-report"]);
const varrer = (dir) => {
  for (const ent of fs.readdirSync(path.join(raiz, dir), { withFileTypes: true })) {
    if (PULAR.has(ent.name)) continue;
    const rel = dir === "." ? ent.name : `${dir}/${ent.name}`;
    if (ent.isDirectory()) varrer(rel);
    else if (TEXTO.test(ent.name) && /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(ler(rel)))
      erros.push(`${rel}: control character in a text file (a regex \\b written by a script becomes backspace)`);
  }
};
for (const d of ["app", "components", "features", "lib", "e2e", "scripts", "docs", "supabase", ".claude/rules"]) {
  if (fs.existsSync(path.join(raiz, d))) varrer(d);
}

// 6. Toda rota que lê entrada cruza um esquema (passo 5 de docs/plano-dados-e-estado.md,
// 2.9): uma rota de `app/api` que lê corpo, formulário ou query precisa usar `lerCorpo`,
// `lerConsulta`, `lerFormulario`, `conferirNaSombra` (máquina, modo sombra) ou um
// `.safeParse(` de esquema. Rota que não lê entrada nenhuma (só a sessão e o `[id]` da
// rota) fica na lista de isentas, com o motivo; uma isenta que passar a ler entrada, ou
// uma rota nova sem esquema, reprova aqui.
const ISENTAS = new Map([
  ["app/api/falhas/resumo/route.ts", "GET do Vercel Cron, só o cabeçalho com o CRON_SECRET"],
  ["app/api/admin/campanhas/buscas/[id]/pontos/route.ts", "GET só com o id da rota, conferido no handler"],
  ["app/api/admin/campanhas/buscas/[id]/route.ts", "GET e DELETE só com o id da rota, conferido no handler"],
  ["app/api/admin/campanhas/conexoes/route.ts", "GET sem entrada"],
  ["app/api/admin/campanhas/totais/route.ts", "GET sem entrada"],
  ["app/api/admin/empresas/[id]/atendimento/route.ts", "GET só com o id da rota (rotaDoAdmin confere o uuid)"],
  ["app/api/admin/empresas/[id]/cobrancas/route.ts", "GET só com o id da rota (rotaDoAdmin confere o uuid)"],
  ["app/api/admin/empresas/[id]/exportar/route.ts", "GET só com o id da rota (rotaDoAdmin confere o uuid)"],
  ["app/api/admin/empresas/[id]/whatsapp/route.ts", "GET só com o id da rota (rotaDoAdmin confere o uuid)"],
  ["app/api/billing/fatura/route.ts", "GET sem entrada; a assinatura vem do banco (sessaoDaRota, só o dono)"],
  ["app/api/clients/[id]/disconnect-whatsapp/route.ts", "POST sem corpo; o id da rota é conferido por sessaoDaRota"],
  ["app/api/clients/[id]/notify-target/teste/route.ts", "POST sem corpo; o destino vem do banco"],
  ["app/api/clients/[id]/whatsapp-status/route.ts", "GET sem entrada; o id da rota é conferido por sessaoDaRota"],
  ["app/api/contacts/fotos/route.ts", "POST sem corpo"],
  ["app/api/fotos/[...path]/route.ts", "GET só com o caminho da rota, conferido pelo prefixo {client_id}/"],
  ["app/api/prospeccao/cron/route.ts", "sem corpo e sem query, só o Bearer do cron"],
]);
const LE_ENTRADA = /\b(req|request)\.(json|formData|text)\(|searchParams|nextUrl/;
const TEM_ESQUEMA = /\b(lerCorpo|lerConsulta|lerFormulario|conferirNaSombra)\(|\.safeParse\(/;
const rotas = [];
const acharRotas = (dir) => {
  for (const ent of fs.readdirSync(path.join(raiz, dir), { withFileTypes: true })) {
    const rel = `${dir}/${ent.name}`;
    if (ent.isDirectory()) acharRotas(rel);
    else if (ent.name === "route.ts") rotas.push(rel);
  }
};
acharRotas("app/api");
for (const r of rotas) {
  const texto = ler(r);
  if (TEM_ESQUEMA.test(texto)) continue;
  if (LE_ENTRADA.test(texto)) erros.push(`${r}: reads a body, form or query without a schema (lerCorpo, lerConsulta, lerFormulario, conferirNaSombra)`);
  else if (!ISENTAS.has(r)) erros.push(`${r}: route without a schema and not in the exempt list (add it to ISENTAS with the reason)`);
}
for (const r of ISENTAS.keys()) if (!rotas.includes(r)) erros.push(`${r}: in the exempt list but does not exist`);

for (const e of erros) console.error(`erro: ${e}`);
console.log(`checagens: ${erros.length} erro(s)`);
process.exit(erros.length ? 1 : 0);
