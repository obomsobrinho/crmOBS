"use client";

import { useEffect, useState } from "react";
import { registrarEvento } from "@/lib/medicao-eventos";
import { CHAVE_DA_ORIGEM, origemDoPrimeiroToque } from "@/lib/origem-cadastro";
import Link from "next/link";
import { Building2, Mail } from "lucide-react";
import { TRIAL_DAYS } from "@/lib/billing";
import { primeiraMaiuscula } from "@/lib/format";
import TelaDeEntrada, {
  BotaoDaEntrada,
  CabecalhoDaEntrada,
  ErroDaEntrada,
  RodapeDaEntrada,
  TelaDeEmailEnviado,
} from "@/components/TelaDeEntrada";
import RotuloComIcone from "@/components/RotuloComIcone";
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
        setError(primeiraMaiuscula(json.error ?? "não foi possível criar sua conta. Tente de novo."));
        setLoading(false);
        return;
      }
      setEnviado(true);
      registrarEvento({ tipo: "cadastro" });
    } catch {
      setError("Sem conexão. Confira a internet e tente de novo.");
    }
    setLoading(false);
  }

  if (enviado) {
    return (
      <TelaDeEmailEnviado
        // 24 horas: o prazo do convite no Supabase, o mesmo que o e-mail diz
        // (`supabase/templates/convite.html`). Mudou lá, muda aqui.
        dica="Não chegou em alguns minutos? Confira o spam. O link vale por 24 horas."
      >
        Mandamos um link para <span className="font-medium text-ink">{email}</span>.
        Abra o link para criar sua senha e começar.
      </TelaDeEmailEnviado>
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
          className="-mt-2 pb-1 text-center text-legenda text-ink-3 md:hidden"
        >
          Dica: faça pelo computador. No final você conecta o WhatsApp lendo um
          QR code.
        </p>

        <div className="space-y-1.5">
          <RotuloComIcone htmlFor="company" icone={Building2}>
            Nome da empresa
          </RotuloComIcone>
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
          <RotuloComIcone htmlFor="email" icone={Mail}>
            Seu e-mail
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

        {error && <ErroDaEntrada>{error}</ErroDaEntrada>}

        <BotaoDaEntrada decisao carregando={loading} rotulo="Criar conta" rotuloCarregando="Criando conta…" />

        <RodapeDaEntrada href="/login">Já tenho conta, entrar</RodapeDaEntrada>
      </form>
    </TelaDeEntrada>
  );
}
