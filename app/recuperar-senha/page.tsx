"use client";

import { use, useState } from "react";
import { Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import TelaDeEntrada, {
  BotaoDaEntrada,
  CabecalhoDaEntrada,
  RodapeDaEntrada,
  TelaDeEmailEnviado,
} from "@/components/TelaDeEntrada";
import RotuloComIcone from "@/components/RotuloComIcone";
import { Input } from "@/components/ui/input";

// "Esqueci minha senha". Chama o Supabase Auth direto do browser (chave anon):
// nenhuma senha passa pelo nosso servidor. O link do e-mail cai em /auth/confirm
// e de lá em /definir-senha, as duas telas que já existem.
//
// A resposta é sempre a mesma, com e-mail cadastrado ou não: senão a tela vira
// um verificador de quem tem conta aqui.
//
// Na grade do login desde 04/12/2026 (revisão das telas de conta: era o último
// cartão solto no cinza, e o dono chegava nela vindo do login).
export default function RecuperarSenhaPage({
  searchParams,
}: {
  searchParams: Promise<{ modo?: string }>;
}) {
  // `?modo=criar` vem do aviso de link vencido no /login: quem foi convidado e
  // nunca criou senha não "esqueceu" nada. Mesmo caminho, outras palavras.
  const criar = use(searchParams).modo === "criar";
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [enviado, setEnviado] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const supabase = createClient();
    await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/auth/confirm?next=/definir-senha`,
    });
    setEnviado(true);
    setLoading(false);
  }

  if (enviado) {
    return (
      // O mesmo fim do cadastro: nos dois casos a próxima coisa a fazer é abrir o e-mail.
      <TelaDeEmailEnviado dica="Abra só o e-mail mais recente: cada link novo cancela os anteriores. Não chegou? Confira o spam.">
        Se existir uma conta com esse e-mail, o link para criar {criar ? "sua" : "uma nova"}{" "}
        senha chega em instantes.
      </TelaDeEmailEnviado>
    );
  }

  return (
    <TelaDeEntrada>
      <form onSubmit={handleSubmit} className="space-y-4">
        <CabecalhoDaEntrada titulo={criar ? "Criar sua senha" : "Recuperar senha"}>
          {criar
            ? "Informe o e-mail em que você recebeu o convite. Mandamos um link novo para criar a senha."
            : "Informe seu e-mail. Mandamos um link para você criar uma senha nova."}
        </CabecalhoDaEntrada>

        <div className="space-y-1.5">
          <RotuloComIcone htmlFor="email" icone={Mail}>
            E-mail
          </RotuloComIcone>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="seu@email.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <BotaoDaEntrada carregando={loading} rotulo="Enviar link" rotuloCarregando="Enviando…" />

        <RodapeDaEntrada href="/login">Voltar para o login</RodapeDaEntrada>
      </form>
    </TelaDeEntrada>
  );
}
