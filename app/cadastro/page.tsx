"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, Mail, MailCheck } from "lucide-react";
import { TRIAL_DAYS } from "@/lib/billing";
import TelaDeEntrada, { CabecalhoDaEntrada } from "@/components/TelaDeEntrada";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  FRASE_ACEITE_OBRIGATORIO,
  NOME_PRIVACIDADE,
  NOME_TERMOS,
  NOVA_ABA,
  ROTA_PRIVACIDADE,
  ROTA_TERMOS,
} from "@/features/legal/versao";

const CLASSE_LINK_ACEITE = "font-medium text-brand-ink hover:underline";

/** As frases de `/api/signup` começam em minúscula; na tela, a frase começa em maiúscula. */
function comMaiuscula(frase: string) {
  return frase.charAt(0).toUpperCase() + frase.slice(1);
}

// Cadastro público. O formulário NÃO pede senha de propósito: a senha nunca
// passa pelo nosso servidor. A pessoa recebe um link por e-mail e escolhe a
// própria senha em /definir-senha (mesmo caminho do convite de equipe). Isso
// também deixa a confirmação de e-mail obrigatória por construção.
//
// O desenho é o do login (`TelaDeEntrada`, 04/12/2026, dono: "nem parece que é o
// mesmo design do login"): a mesma coluna, o mesmo selo e o painel de marca.
export default function CadastroPage() {
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [aceite, setAceite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [enviado, setEnviado] = useState(false);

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
        body: JSON.stringify({ companyName, email, aceitouTermos: true }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(comMaiuscula(json.error ?? "não foi possível criar sua conta. Tente de novo."));
        setLoading(false);
        return;
      }
      setEnviado(true);
    } catch {
      setError("Sem conexão. Confira a internet e tente de novo.");
    }
    setLoading(false);
  }

  if (enviado) {
    return (
      <TelaDeEntrada>
        <div className="space-y-4">
          <CabecalhoDaEntrada titulo="Confira seu e-mail">
            Mandamos um link para <span className="font-medium text-ink">{email}</span>.
            Abra o link para criar sua senha e começar.
          </CabecalhoDaEntrada>

          <p className="flex items-start gap-2 rounded-lg border border-line bg-bloco px-3 py-2 text-apoio text-ink-2">
            <MailCheck size={16} aria-hidden className="mt-0.5 shrink-0 text-brand-ink" />
            {/* 24 horas: o prazo do convite no Supabase, o mesmo que o e-mail diz
                (`supabase/templates/convite.html`). Mudou lá, muda aqui. */}
            Não chegou em alguns minutos? Confira o spam. O link vale por 24 horas.
          </p>

          <div className="border-t border-line pt-4">
            <Button
              asChild
              variant="outline"
              size="field"
              className="w-full justify-center max-md:h-11"
            >
              <Link href="/login">Voltar para o login</Link>
            </Button>
          </div>
        </div>
      </TelaDeEntrada>
    );
  }

  return (
    <TelaDeEntrada>
      <form onSubmit={handleSubmit} className="space-y-4">
        <CabecalhoDaEntrada titulo="Criar conta">
          {TRIAL_DAYS} dias para testar, sem cartão.
        </CabecalhoDaEntrada>

        {/* Discreta, e aqui no começo (23/10/2026, dono): a montagem termina
            lendo um QR, e quem descobre isso só no fim, no celular, para. */}
        <p
          data-slot="cadastro-dica-computador"
          className="-mt-2 pb-1 text-center text-legenda text-ink-3"
        >
          Dica: faça pelo computador. No final você conecta o WhatsApp lendo um
          QR code.
        </p>

        <div className="space-y-1.5">
          <label htmlFor="company" className="flex items-center gap-1.5 text-apoio font-medium">
            <Building2 size={15} aria-hidden className="text-ink-2" />
            Nome da empresa
          </label>
          <Input
            id="company"
            type="text"
            autoComplete="organization"
            placeholder="Como sua empresa se chama"
            required
            maxLength={80}
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
          />
          <p className="text-legenda text-ink-2">
            É o nome que sua equipe vê no sistema.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="email" className="flex items-center gap-1.5 text-apoio font-medium">
            <Mail size={15} aria-hidden className="text-ink-2" />
            Seu e-mail
          </label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="seu@email.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <p className="text-legenda text-ink-2">
            Você cria a senha pelo link que mandamos para esse e-mail.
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

        {error && (
          <p role="alert" className="text-apoio text-danger-ink">
            {error}
          </p>
        )}

        <Button
          type="submit"
          size="field"
          carregando={loading}
          className="w-full justify-center max-md:h-11"
        >
          {loading ? (
            "Criando conta…"
          ) : (
            <>
              Criar conta
              <ArrowRight size={16} aria-hidden />
            </>
          )}
        </Button>

        <div className="border-t border-line pt-4">
          <Button
            asChild
            variant="outline"
            size="field"
            className="w-full justify-center max-md:h-11"
          >
            <Link href="/login">Já tenho conta, entrar</Link>
          </Button>
        </div>
      </form>
    </TelaDeEntrada>
  );
}
