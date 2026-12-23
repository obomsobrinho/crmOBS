"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { cardVariants } from "@/components/ui/card";
import { envPublico } from "@/lib/env";
import {
  cookieDoAceite,
  escolhaDoCookie,
  idDoGa,
  idDoPixel,
  scriptDoGa,
  scriptDoPixel,
  telaComMedicao,
  type EscolhaDeCookies,
} from "@/lib/medicao";
import { definirMedicaoAtiva, esvaziarFila } from "@/lib/medicao-eventos";
import { cn } from "@/lib/utils";
import { NOME_PRIVACIDADE, ROTA_PRIVACIDADE } from "@/features/legal/versao";

// O aviso de cookies e o carregamento do GA4 e do Pixel (spec de medição do funil, 07/12/2026).
// As regras (qual tela mede, o cookie, os scripts) estão em `lib/medicao.ts`; aqui só a tela e o
// que mexe no navegador. Tudo isto é nada quando os dois IDs não existem no ambiente: nenhum
// aviso, nenhum script. Antes do aceite, nenhum script. Fora das telas de `telaComMedicao`
// (conversa, contato, painel), nenhum script, e o que já carregou antes fica desligado.

const gaId = idDoGa(envPublico.gaId);
const pixelId = idDoPixel(envPublico.pixelId);
/** Sem nenhum dos dois IDs, este componente não faz nada. */
const configurado = !!(gaId || pixelId);

/** Apaga os cookies que o GA4 (`_ga`, `_ga_*`, `_gcl_*`) e o Pixel (`_fbp`, `_fbc`) já escreveram, no host e no domínio pai. */
function limparCookiesDeMedicao() {
  const partes = location.hostname.split(".");
  const dominios = [location.hostname];
  for (let i = 1; i < partes.length - 1; i++) dominios.push("." + partes.slice(i).join("."));
  for (const entrada of document.cookie.split("; ")) {
    const nome = entrada.split("=")[0];
    if (!/^(_ga|_gcl|_fbp|_fbc)/.test(nome)) continue;
    for (const dominio of [undefined, ...dominios]) {
      document.cookie = `${nome}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${dominio ? `; domain=${dominio}` : ""}`;
    }
  }
}

/** Liga ou desliga o que já está carregado nesta página. */
function aplicar(ativo: boolean) {
  // `ga-disable-<ID>` é a chave que o próprio gtag.js lê para parar de enviar.
  if (gaId) Object.assign(window, { [`ga-disable-${gaId}`]: !ativo });
  window.gtag?.("consent", "update", { analytics_storage: ativo ? "granted" : "denied" });
  window.fbq?.("consent", ativo ? "grant" : "revoke");
}

export default function Medicao() {
  const caminho = usePathname();
  const medida = telaComMedicao(caminho);
  // `undefined` = o cookie ainda não foi lido; `null` = lido, sem escolha.
  const [escolha, setEscolha] = useState<EscolhaDeCookies | null | undefined>(undefined);
  const lida = escolha !== undefined;
  const [aberto, setAberto] = useState(false);
  const caminhoAnterior = useRef(caminho);

  // A escolha vem do cookie (compartilhado com o site); o servidor não sabe dela. Sem escolha, o aviso abre.
  useEffect(() => {
    if (!configurado) {
      definirMedicaoAtiva(null);
      return;
    }
    const salva = escolhaDoCookie(document.cookie);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o cookie só existe no navegador, lido depois de montar
    setEscolha(salva);
    setAberto(salva === null);
    const aoClicar = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest("[data-consent-open]")) setAberto(true);
    };
    document.addEventListener("click", aoClicar);
    return () => document.removeEventListener("click", aoClicar);
  }, []);

  const ativo = escolha === "accepted" && medida;

  // Saiu de uma tela medida (ou recusou): o que já carregou para de enviar. Voltou: liga de novo.
  useEffect(() => {
    if (!configurado) return;
    aplicar(ativo);
    if (escolha === "rejected") limparCookiesDeMedicao();
  }, [ativo, escolha]);

  // Diz aos eventos do funil se a medição está ativa, e entrega o que nasceu antes de os scripts
  // carregarem (o passo 1 da montagem) assim que eles estiverem na página.
  useEffect(() => {
    if (!lida) return;
    if (!ativo) {
      definirMedicaoAtiva(null);
      return;
    }
    definirMedicaoAtiva({ ga: !!gaId, pixel: !!pixelId });
    const espera = setInterval(() => {
      if (esvaziarFila()) clearInterval(espera);
    }, 100);
    return () => clearInterval(espera);
  }, [ativo, lida]);

  // O Pixel conta a primeira carga sozinho; a navegação dentro do app ele não vê.
  useEffect(() => {
    if (caminhoAnterior.current === caminho) return;
    caminhoAnterior.current = caminho;
    if (ativo) window.fbq?.("track", "PageView");
  }, [caminho, ativo]);

  if (!configurado) return null;

  function decidir(nova: EscolhaDeCookies) {
    document.cookie = cookieDoAceite(nova, location.hostname, location.protocol === "https:");
    setEscolha(nova);
    setAberto(false);
  }

  return (
    <>
      {ativo && gaId ? (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} strategy="afterInteractive" />
          <Script id="ga-init" strategy="afterInteractive">
            {scriptDoGa(gaId)}
          </Script>
        </>
      ) : null}
      {ativo && pixelId ? (
        <Script id="meta-pixel-init" strategy="afterInteractive">
          {scriptDoPixel(pixelId)}
        </Script>
      ) : null}

      {aberto && medida ? (
        <div
          role="region"
          aria-label="Aviso de cookies"
          data-slot="aviso-de-cookies"
          className={cn(
            cardVariants({ variant: "conteudo" }),
            "fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md lg:mr-3 space-y-3 p-4 max-md:max-w-none"
          )}
        >
          <p className="text-apoio font-semibold">Cookies de medição</p>
          <p className="text-apoio text-ink-2">
            Com o seu aceite, usamos cookies de medição e de publicidade (Google e Meta) para saber de onde vêm os cadastros e
            melhorar o Atenda. Os cookies necessários para entrar e usar o sistema não dependem disso.{" "}
            <Link href={ROTA_PRIVACIDADE} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-ink hover:underline">
              {NOME_PRIVACIDADE}
            </Link>
            .
          </p>
          <div className="flex gap-2">
            <Button size="control" onClick={() => decidir("accepted")}>
              Aceitar
            </Button>
            <Button size="control" variant="outline" onClick={() => decidir("rejected")}>
              Recusar
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
