import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Project rules that a machine can check. Each one mirrors a line in
// .claude/rules/engineering.md; the "why" is in docs/adr/.
// They start as WARNINGS so `npm run lint` keeps passing with the legacy
// violations. The PostToolUse hook (.claude/hooks/lint.mjs) runs eslint with
// --max-warnings 0 on every file Claude edits, so a touched file must be clean.
const projectRules = [
  {
    // `<input type="file">` is exempt: it is the hidden target of a Button.
    selector:
      "JSXOpeningElement[name.name=/^(button|input|textarea|select)$/]:not(:has(JSXAttribute[name.name='type'][value.value='file']))",
    message:
      "Use the base layer (components/ui: Button, Input, Textarea, Select). See docs/design-system/camada-base.md.",
  },
  {
    selector:
      "JSXAttribute[name.name='className'] Literal[value=/overflow-(y-)?auto/]",
    message:
      "Scrollable areas use <AreaRolavel> or ScrollArea with fade (components/ui/dissolver-rolagem.tsx).",
  },
  {
    selector:
      "JSXAttribute[name.name='className'] TemplateElement[value.raw=/overflow-(y-)?auto/]",
    message:
      "Scrollable areas use <AreaRolavel> or ScrollArea with fade (components/ui/dissolver-rolagem.tsx).",
  },
  {
    // Cursor rule (02/10/2026): everything clickable is a real interactive
    // element (Button, a, label for), so the base gives it the pointer cursor.
    selector:
      "JSXOpeningElement[name.name=/^(div|span|li|ul|tr|td|th|p|section|article|header|footer|main|nav|aside|img|svg|h[1-6])$/]:not(:has(JSXAttribute[name.name='role'])) > JSXAttribute[name.name='onClick']",
    message:
      "onClick on a non-interactive element: use Button (components/ui), a link or a label for, so the cursor and the keyboard are right (.claude/rules/ui.md).",
  },
  {
    selector: "CallExpression[callee.property.name='select'] > Literal[value='*']",
    message: "List explicit columns in select(). See .claude/rules/engineering.md.",
  },
  {
    selector: "CallExpression[callee.property.name='limit'] > Literal[value>=100]",
    message:
      "Lists paginate 10 at a time (lib/use-paginada.ts) and counts are aggregate queries. A limit this high means fetching to filter in memory.",
  },
  {
    selector:
      "CallExpression[callee.property.name='subscribe'][arguments.length=0]",
    message:
      "Never subscribe without a status callback; refetch on SUBSCRIBED after the first (docs/adr/2026-08-31-realtime-subscribe-callback-and-focus-refetch.md).",
  },
  {
    selector: "CallExpression[callee.property.name='channel']",
    message:
      "Never open a realtime channel by hand: use useCanalTenant / useCanalConversa (lib/use-canal-ao-vivo.ts). It owns the session, the status callback, the focus refetch and the hidden tab.",
  },
  {
    selector:
      "TSAsExpression[expression.type='TSAsExpression'][expression.typeAnnotation.type='TSUnknownKeyword']",
    message:
      "No `as unknown as`: derive the type from lib/database.types.ts (Tables, Pick, lib/supabase/schema.ts). A real library typing gap gets a disable with the reason (docs/adr/2026-10-02-generated-supabase-types.md).",
  },
  {
    selector: "Literal[value=/[\\u2013\\u2014]/]",
    message: "No em dash or en dash in user-visible text or prompts. Use comma, colon or parentheses.",
  },
  {
    selector: "TemplateElement[value.raw=/[\\u2013\\u2014]/]",
    message: "No em dash or en dash in user-visible text or prompts. Use comma, colon or parentheses.",
  },
  {
    selector: "JSXText[value=/[\\u2013\\u2014]/]",
    message: "No em dash or en dash in user-visible text. Use comma, colon or parentheses.",
  },
];

// Checks from the audit (F13, 02/10/2026). Each group mirrors a prose rule in
// engineering.md / ui.md. Warnings because of legacy code; the hook still
// demands zero warnings on the file being edited.
const regrasDeFuso = [
  {
    selector: "CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]",
    message:
      "Dates and numbers on screen come from lib/format.ts or lib/fuso.ts (FUSO). No loose toLocale*String (docs/adr/2026-09-27-dates-on-screen-use-sao-paulo-timezone.md).",
  },
  {
    selector: "Literal[value='America/Sao_Paulo']",
    message: "The time zone string lives only in lib/fuso.ts (FUSO). Import it.",
  },
];
const regraDeMensagem = [
  {
    selector: "BinaryExpression[operator=/^[=!]==?$/]:has(Literal[value='manual'])",
    message:
      "Who replied (AI, human, imported) is decided only in lib/mensagem.ts. Call it instead of comparing message_type with 'manual'.",
  },
];
const regraDeRefresh = [
  {
    selector: "CallExpression[callee.property.name='refresh'][callee.object.name='router']",
    message:
      "router.refresh() only for authentication or tenant changes (login, logout). A mutation updates local state or the affected row (.claude/rules/engineering.md).",
  },
];
const regrasGerais = [
  {
    selector:
      "JSXOpeningElement[name.name='Button'] > JSXAttribute[name.name='disabled'] Identifier[name=/^(loading|saving|sending|busy|uploading|pending)$/]",
    message:
      "An async Button uses the carregando prop, not disabled (docs/adr/2026-09-26-button-carregando-prop.md).",
  },
  {
    selector:
      "JSXAttribute[name.name='className'] Literal[value=/(^|[\\s:])(text-white|bg-white|bg-black)\\b/]",
    message:
      "No text-white, bg-white or bg-black outside components/ui: use the tokens in app/globals.css (docs/design-system/fundamentos-cor.md).",
  },
  {
    selector: "JSXAttribute[name.name='className'] Literal[value=/(^|[\\s:])font-display\\b/]",
    message:
      "The title font comes with the type role (text-pagina, text-numero): no font-display outside components/ui (docs/adr/2026-12-23-new-design-system-base-and-menu.md).",
  },
  {
    selector: "Literal[value=/closed_how/], Property[key.name='closed_how'], MemberExpression[property.name='closed_how']",
    message:
      "handoffs.closed_how is legacy (dropped after the deploy): read and write handoffs.solucao through lib/solucoes.ts (docs/adr/2026-10-08-help-request-resolution-is-stored.md).",
  },
];
// The agent turn never fails in silence (01/12/2026, agente sólido A): every catch
// names its error and hands it to the turn's falhas (lib/falhas-do-turno.ts), never
// only to the console. A real exception gets a disable comment with the reason.
const regrasDoTurno = [
  {
    selector: "CatchClause > BlockStatement[body.length=0]",
    message:
      "No empty catch in the agent turn: record the failure with anotar (lib/falhas-do-turno.ts) and say what the turn does instead (docs/adr/2026-12-01-no-silent-failure-in-the-agent-turn.md).",
  },
  {
    selector: "CatchClause[param=null], CallExpression[callee.property.name='catch'] > ArrowFunctionExpression[params.length=0]",
    message:
      "A catch in the agent turn names its error and records it with anotar (lib/falhas-do-turno.ts) (docs/adr/2026-12-01-no-silent-failure-in-the-agent-turn.md).",
  },
  {
    selector: "CallExpression[callee.object.name='console']",
    message:
      "The agent turn never fails only in the console: record it with anotar or the late recorder (lib/falhas-do-turno.ts), which lands in agent_turns.falhas (docs/adr/2026-12-01-no-silent-failure-in-the-agent-turn.md).",
  },
];
const ARQUIVOS_DO_TURNO = [
  "lib/agent-turn.ts",
  "lib/agente-do-turno.ts",
  "lib/guardrail.ts",
  "lib/falhas-do-turno.ts",
  "lib/teto-de-respostas.ts",
  "lib/resposta-automatica.ts",
  "lib/agenda-leitura.ts",
];
const conjunto = ({ fuso = true, mensagem = true, refresh = true } = {}) => [
  ...projectRules,
  ...regrasGerais,
  ...(fuso ? regrasDeFuso : []),
  ...(mensagem ? regraDeMensagem : []),
  ...(refresh ? regraDeRefresh : []),
];
// Data layer rules (docs/plano-dados-e-estado.md, section 5, guardrail 6). ERROR in
// features/** (the path says the area migrated), never applied to legacy code.
const regrasDeDados = [
  {
    selector: "Property[key.name=/^(queryKey|mutationKey)$/] > ArrayExpression",
    message:
      "No query or mutation key written inline: build it with the area's key factory (docs/plano-dados-e-estado.md, 2.5).",
  },
  {
    selector: "CallExpression[callee.name='useEffect'] CallExpression[callee.name='fetch']",
    message:
      "No useEffect that fetches: browser reads go through an area hook on TanStack Query (docs/plano-dados-e-estado.md, 2.2).",
  },
];
// router.refresh() is legitimate on login, logout and account switch.
const REFRESH_PERMITIDO = [
  "app/login/page.tsx",
  "components/DefinirSenha.tsx",
  "components/LogoutButton.tsx",
  "components/NavRail.tsx",
];

// Loose looks (2026-12-23): sizes, corners and colors come from the tokens of app/globals.css.
// A rule of its own, and not one more line of no-restricted-syntax, because that one is still a
// warning in app, components and lib, and this one is born an ERROR.
const APARENCIA_SOLTA = [
  // `first-letter:uppercase` is a sentence that starts with a capital, not a shouted label.
  [/(^|\s)(?!first-letter:)(\S+:)?uppercase(?=\s|$)/, "No uppercase labels: use text-rotulo as it is"],
  [/(^|[\s:])text-\[[\d.]+px\]/, "No loose font size: use a type role (text-legenda, text-apoio, text-corpo...)"],
  [/(^|[\s:])rounded(-[a-z]{1,2})?-\[\d/, "No loose corner: use a radius token (rounded-sm, rounded-md, rounded-lg...)"],
  [/#[0-9a-fA-F]{6}\b/, "No loose hex color: use a token of app/globals.css"],
];
const aparencia = {
  meta: { type: "problem", schema: [] },
  create(context) {
    const conferir = (node, texto) => {
      for (const [padrao, frase] of APARENCIA_SOLTA)
        if (padrao.test(texto))
          context.report({
            node,
            message: `${frase} (.claude/rules/ui.md, docs/adr/2026-12-23-visual-standard-closed-by-lint.md).`,
          });
    };
    return {
      Literal: (node) => typeof node.value === "string" && conferir(node, node.value),
      TemplateElement: (node) => conferir(node, node.value.raw),
      // What the browser draws by itself: the date popup and the audio bar.
      JSXOpeningElement: (node) => {
        const tem = (nome, valor) =>
          node.attributes.some((a) => a.name?.name === nome && (valor === undefined || a.value?.value === valor));
        const frase = tem("type", "date")
          ? "Date field is CampoData (components/ui/campo-data.tsx), never the browser's"
          : node.name.name === "audio" && tem("controls")
            ? "Audio is PlayerAudio (components/ui/player-audio.tsx), never the browser's controls"
            : null;
        if (frase)
          context.report({ node, message: `${frase} (docs/adr/2026-12-24-own-date-field-and-audio-player.md).` });
      },
    };
  },
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "features/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"],
    // The base layer and the catalog define the looks; the legal pages have reading sizes of their own.
    ignores: ["components/ui/**", "app/design/**", "features/legal/**", "**/*.test.ts", "lib/database.types.ts"],
    plugins: { atenda: { rules: { aparencia } } },
    rules: { "atenda/aparencia": "error" },
  },
  {
    files: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"],
    // database.types.ts is generated, never linted by these rules.
    ignores: ["components/ui/**", "app/design/**", "lib/database.types.ts"],
    rules: {
      "no-restricted-syntax": ["warn", ...conjunto()],
    },
  },
  {
    files: ["lib/format.ts", "lib/fuso.ts"],
    rules: { "no-restricted-syntax": ["warn", ...conjunto({ fuso: false })] },
  },
  {
    files: ["lib/mensagem.ts"],
    rules: { "no-restricted-syntax": ["warn", ...conjunto({ mensagem: false })] },
  },
  {
    files: REFRESH_PERMITIDO,
    rules: { "no-restricted-syntax": ["warn", ...conjunto({ refresh: false })] },
  },
  // Migrated areas (features/**): the project rules plus the data rules, as ERRORS.
  {
    files: ["features/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...conjunto(), ...regrasDeDados],
    },
  },
  {
    files: ["features/**/components/**/*.{ts,tsx}", "features/**/hooks/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/supabase/*", "@supabase/*"],
              message:
                "A component or hook never talks to Supabase: the area source does (docs/plano-dados-e-estado.md, 2.11).",
            },
          ],
        },
      ],
    },
  },
  // Tenant wall of the agent core (spec 14): the only door to the database is server/dados.ts (nucleo_*
  // functions with the company in the arguments). Only the production wiring holds the service client.
  {
    files: ["features/nucleo/**/*.ts"],
    ignores: ["features/nucleo/server/deps.ts", "features/nucleo/server/so-grava.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/supabase/*", "**/supabase/*", "@supabase/*"],
              message:
                "The core reads and writes only through features/nucleo/server/dados.ts (docs/plano-core-agente-v6.md, 14).",
            },
          ],
        },
      ],
    },
  },
  // The agent turn: no silent failure (regrasDoTurno). ERROR: the files are clean.
  {
    files: ARQUIVOS_DO_TURNO,
    rules: { "no-restricted-syntax": ["error", ...conjunto(), ...regrasDoTurno] },
  },
  {
    files: ["features/campanhas/server/origem.ts"],
    rules: { "no-restricted-syntax": ["error", ...conjunto(), ...regrasDeDados, ...regrasDoTurno] },
  },
  // service_role never enters code that runs in the browser. ERROR, not warning:
  // there are zero occurrences today.
  {
    files: ["components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/lib/supabase/service", "**/supabase/service"],
              message:
                "service_role is server-only: never import lib/supabase/service from a component (.claude/rules/engineering.md).",
            },
          ],
        },
      ],
    },
  },
  // process.env only in lib/env.ts (docs/plano-dados-e-estado.md, 2.9, enforced since
  // 16/11/2026 against the Vercel list). ERROR: zero occurrences in app code.
  // Tests, scripts and configs read their own variables and stay out.
  {
    files: [
      "app/**/*.{ts,tsx}",
      "components/**/*.{ts,tsx}",
      "lib/**/*.{ts,tsx}",
      "features/**/*.{ts,tsx}",
      "proxy.ts",
    ],
    ignores: ["lib/env.ts", "**/*.test.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message:
            "Read environment variables only through lib/env.ts (envDoServidor, envPublico; process.env.NODE_ENV stays literal with a disable comment). A new variable goes into its lists first.",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Copias isoladas dos subagentes (git worktree): nao sao codigo deste checkout.
    ".claude/worktrees/**",
  ]),
]);

export default eslintConfig;
