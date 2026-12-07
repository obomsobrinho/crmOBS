"use client";

import { useEffect, useState } from "react";
import { registrarEvento } from "@/lib/medicao-eventos";
import { CHAVE_DA_ORIGEM, origemDoPrimeiroToque } from "@/lib/origem-cadastro";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { TRIAL_DAYS } from "@/lib/billing";
import BrandMark from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { cardVariants } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import LinksLegais from "@/features/legal/components/LinksLegais";
import {
  FRASE_ACEITE_OBRIGATORIO,
  NOME_PRIVACIDADE,
  NOME_TERMOS,
  NOVA_ABA,
  ROTA_PRIVACIDADE,
  ROTA_TERMOS,
} from "@/features/legal/versao";

const CLASSE_LINK_ACEITE = "font-medium text-brand-ink hover:underline";

// Cadastro público. O formulário NÃO pede senha de propósito: a senha nunca
// passa pelo nosso servidor. A pessoa recebe um link por e-mail e escolhe a
// própria senha em /definir-senha (mesmo caminho do convite de equipe). Isso
// também deixa a confirmação de e-mail obrigatória por construção.
export default function CadastroPage() {
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [aceite, setAceite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [enviado, setEnviado] = useState(false);

  // A origem (UTM, gclid, fbclid e a página de onde veio) é lida na hora do envio, não no
  // render: o servidor não vê a URL do navegador. O primeiro toque fica na sessão, para quem
  // foi a /login e voltou. Vai no corpo do cadastro, independente do aceite de cookies.
  function origemDoCadastro() {
    let guardado: string | null = null;
    try {
      guardado = sessionStorage.getItem(CHAVE_DA_ORIGEM);
    } catch {
      /* sem sessionStorage: vale só a URL de agora */
    }
    // A página do próprio app (o login, por exemplo) não é origem.
    const veioDe = document.referrer.startsWith(location.origin) ? null : document.referrer;
    return origemDoPrimeiroToque(location.search, veioDe, guardado);
  }

  // Guarda na sessão a origem com que a pessoa chegou, antes de ela sair para /login e voltar.
  useEffect(() => {
    const origem = origemDoCadastro();
    if (Object.keys(origem).length === 0) return;
    try {
      sessionStorage.setItem(CHAVE_DA_ORIGEM, JSON.stringify(origem));
    } catch {
      /* sem sessionStorage: segue só com a URL */
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    // Sem o aceite não envia (a rota também recusa, pelo esquema `aceiteDoCadastro`).
    if (!aceite) {
      setError(FRASE_ACEITE_OBRIGATORIO);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ companyName, email, aceitouTermos: true, origem: origemDoCadastro() }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "não foi possível criar sua conta.");
        setLoading(false);
        return;
      }
      setEnviado(true);
      registrarEvento({ tipo: "cadastro" });
    } catch {
      setError("falha de conexão. Tente de novo.");
    }
    setLoading(false);
  }

  if (enviado) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas p-4 max-md:items-stretch max-md:p-0">
        <div className={cn(cardVariants({ variant: "pagina" }), "w-full max-w-sm space-y-5 p-7 max-md:max-w-none max-md:px-5 max-md:pb-8 max-md:pt-12")}>
          <BrandMark />

          <div className="flex items-start gap-2">
            <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-human-ink" />
            <div>
              <h1 className="text-titulo">Confira seu e-mail</h1>
              <p className="text-apoio text-ink-2">
                Mandamos um link para <span className="font-medium">{email}</span>.
                Abra o link para criar sua senha e começar.
              </p>
            </div>
          </div>

          <p className="rounded-lg border border-line bg-bloco px-3 py-2 text-apoio text-ink-2">
            Não chegou em alguns minutos? Confira a caixa de spam. O link vale
            por tempo limitado.
          </p>

          <div className="border-t border-line pt-4 text-center">
            <Link
              href="/login"
              className="text-legenda text-ink-2 transition-colors hover:text-ink"
            >
              Voltar para o login
            </Link>
          </div>

          <LinksLegais novaAba />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas p-4 max-md:items-stretch max-md:p-0">
      <form
        onSubmit={handleSubmit}
        className={cn(cardVariants({ variant: "pagina" }), "w-full max-w-sm space-y-5 p-7 max-md:max-w-none max-md:px-5 max-md:pb-8 max-md:pt-12")}
      >
        <BrandMark />

        <div>
          <h1 className="text-titulo">Criar conta</h1>
          <p className="text-apoio text-ink-2">
            {TRIAL_DAYS} dias para testar, sem cartão.
          </p>
          {/* Discreta, e aqui no começo (23/10/2026, dono): a montagem termina
              lendo um QR, e quem descobre isso só no fim, no celular, para. */}
          <p data-slot="cadastro-dica-computador" className="mt-2 text-legenda text-ink-3">
            Dica: faça pelo computador. No final você conecta o WhatsApp lendo
            um QR code.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="company" className="text-apoio font-medium">
            Nome da empresa
          </label>
          <Input
            id="company"
            type="text"
            autoComplete="organization"
            required
            maxLength={80}
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
          />
          <p className="text-legenda text-ink-2">
            É o nome que aparece pra sua equipe dentro do sistema.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="email" className="text-apoio font-medium">
            Seu e-mail
          </label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <p className="text-legenda text-ink-2">
            Você escolhe sua senha pelo link que vamos mandar nesse e-mail.
          </p>
        </div>

        {/* Aceite obrigatório (02/12/2026): os dois textos abrem em nova aba para o
            formulário não se perder. */}
        <div className="relative flex items-start gap-2.5">
          <Checkbox
            id="aceite"
            aria-required
            checked={aceite}
            onCheckedChange={(v) => {
              setAceite(v === true);
              if (v === true) setError((e) => (e === FRASE_ACEITE_OBRIGATORIO ? null : e));
            }}
            className="mt-0.5"
          />
          <label htmlFor="aceite" className="cursor-pointer text-apoio text-ink-2">
            Li e aceito os{" "}
            <Link href={ROTA_TERMOS} {...NOVA_ABA} className={CLASSE_LINK_ACEITE}>
              {NOME_TERMOS}
            </Link>{" "}
            e a{" "}
            <Link href={ROTA_PRIVACIDADE} {...NOVA_ABA} className={CLASSE_LINK_ACEITE}>
              {NOME_PRIVACIDADE}
            </Link>
          </label>
        </div>

        {error && <p className="text-apoio text-danger-ink">{error}</p>}

        <Button
          type="submit"
          size="field"
          carregando={loading}
          className="w-full justify-center max-md:h-11"
        >
          {loading ? "Criando conta…" : "Criar conta"}
        </Button>

        <div className="border-t border-line pt-4 text-center">
          <span className="text-legenda text-ink-2">Já tem conta? </span>
          <Link
            href="/login"
            className="text-legenda font-medium text-brand-ink transition-colors hover:underline"
          >
            Entrar
          </Link>
        </div>

        <LinksLegais novaAba />
      </form>
    </div>
  );
}
