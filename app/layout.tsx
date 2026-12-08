import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Manrope, Space_Grotesk } from "next/font/google";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { BRAND } from "@/lib/brand";
import ContagemSemCookie from "@/components/ContagemSemCookie";
import Medicao from "@/components/Medicao";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: BRAND.name,
  description: BRAND.tagline,
  // FAVICON: `app/favicon.ico` é o MESMO arquivo do site da OBS (decisão do
  // dono, 27/09/2026). Houve uma versão com um ícone por tema do navegador
  // (`media` no link), e ela saiu: o dono não gostou do resultado e preferiu o
  // padrão da marca. `app/apple-icon.png` (fundo branco) é o ícone da tela
  // inicial do iPhone. Os dois são emitidos pelo Next a partir da pasta `app/`.
};

/**
 * `viewportFit: cover` deixa a página chegar até as bordas do celular (a área
 * segura é respeitada por `env(safe-area-inset-*)` onde precisa), e
 * `resizes-content` faz o teclado ENCOLHER a área visível, em vez de cobrir a
 * caixa de escrita presa embaixo. Plano do mobile, fase 0.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Tema definido no servidor a partir do cookie (escrito pelo ThemeToggle).
  // Assim o data-theme já vem no HTML e não há flash nem timing de script no
  // refresh. Sem cookie, abre no claro (decisão do dono, 05/11/2026).
  const theme =
    (await cookies()).get("theme")?.value === "dark" ? "dark" : "light";

  return (
    <html
      lang="pt-BR"
      data-theme={theme}
      suppressHydrationWarning
      className={`${manrope.variable} ${spaceGrotesk.variable} h-full antialiased`}
    >
      {/* ⚠️ `suppressHydrationWarning` também no BODY, e não só no html.
          Extensão de navegador escreve atributo no `<body>` ANTES de o React
          carregar, e aí a hidratação acusa uma diferença que não é do nosso
          código. Medido em 28/08/2026: o diff do React apontava exatamente
          `cz-shortcut-listen="true"` (ColorZilla), e o mesmo erro aparecia no
          `/login`, uma tela sem nada de dinâmico.
          Isto silencia só o aviso do PRÓPRIO elemento, um nível, então uma
          diferença de verdade dentro da árvore continua sendo reportada. */}
      <body className="min-h-full" suppressHydrationWarning>
        {/* Estado de navegação na URL (D3, docs/plano-dados-e-estado.md 2.8), sempre no modo raso. */}
        <NuqsAdapter>{children}</NuqsAdapter>
        {/* Aviso de cookies e GA4/Pixel: só com os IDs no ambiente, só depois do aceite e só nas telas de `telaComMedicao` (lib/medicao.ts). */}
        <Medicao />
        {/* Contagem de visitas sem cookie (Vercel Web Analytics): sem aceite, mas só as telas de `telaComMedicao` e só o caminho (`contagemSemCookie`, lib/medicao.ts). */}
        <ContagemSemCookie />
      </body>
    </html>
  );
}
