import { Bebas_Neue } from "next/font/google";

// A fonte do número da manchete do painel, e de mais nada (23/12/2026). Mora aqui, e não
// no layout raiz, porque o Next pré-carrega a fonte só nas rotas que importam este arquivo.
export const bebas = Bebas_Neue({
  variable: "--font-bebas",
  weight: "400",
  subsets: ["latin"],
  display: "swap",
});
