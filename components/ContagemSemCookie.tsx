"use client";

import { Analytics } from "@vercel/analytics/next";
import { contagemSemCookie } from "@/lib/medicao";

// Contagem de visitas sem cookie (Vercel Web Analytics). Roda SEM esperar o aceite de cookies, porque
// não grava cookie nem identifica ninguém. Só conta as telas de `telaComMedicao` e só o caminho: a
// regra está em `contagemSemCookie` (`lib/medicao.ts`), que devolve `null` para o resto. É um
// componente de cliente porque a função não atravessa do servidor para o cliente como prop.
export default function ContagemSemCookie() {
  return <Analytics beforeSend={contagemSemCookie} />;
}
