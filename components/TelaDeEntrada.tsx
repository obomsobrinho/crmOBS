import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, MailCheck } from "lucide-react";
import BrandMark from "@/components/BrandMark";
import PainelMarca from "@/components/PainelMarca";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import LinksLegais from "@/features/legal/components/LinksLegais";
import { BRAND } from "@/lib/brand";

// O LAYOUT DAS TELAS DE ENTRADA: login, cadastro e definir senha (04/12/2026,
// dono: o cadastro "nem parece que é o mesmo design do login"). No computador, a
// coluna do formulário à esquerda e o painel de marca à direita, até a borda da
// tela; no celular, o formulário e depois a faixa do painel. Uma tela de entrada
// nova entra AQUI, e não copiando a grade do login.
//
// A coluna do formulário é `max-w-sm` de propósito: é a medida do login, que o
// dono aprovou, e numa tela larga quem ocupa o resto é o painel, não o campo.

/** Fora do componente: o painel é fixo, e a tela renderiza a cada tecla digitada. */
const PAINEL = <PainelMarca />;

export default function TelaDeEntrada({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-raised lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]">
      <main className="[--h-field:var(--h-entrada)] flex flex-1 flex-col items-center gap-6 px-5 pb-6 pt-10 lg:px-6 lg:py-6">
        <div className="my-auto w-full max-w-sm">{children}</div>

        <p className="text-center text-legenda text-ink-2">
          Precisa de ajuda?{" "}
          <a
            href={BRAND.whatsappAjuda}
            target="_blank"
            rel="noopener noreferrer"
            className="toque-44 font-medium text-brand-ink hover:underline"
          >
            Fale com a gente no WhatsApp
          </a>
        </p>

        <LinksLegais novaAba />
      </main>
      {PAINEL}
    </div>
  );
}

/**
 * O selo grande e o título centralizado do login. Fica DENTRO do formulário de
 * cada tela (o e2e do login confere que o `form` leva o nome da marca).
 */
export function CabecalhoDaEntrada({
  titulo,
  children,
}: {
  titulo: string;
  /** O subtítulo, uma frase. */
  children?: ReactNode;
}) {
  return (
    <>
      <div className="pb-1">
        <BrandMark size="lg" />
      </div>
      <div className="space-y-1 pb-1 text-center">
        <h1 className="text-entrada">{titulo}</h1>
        {children && <p className="text-corpo text-ink-2">{children}</p>}
      </div>
    </>
  );
}

// ── As peças repetidas das telas de entrada (04/12/2026, /simplify) ──────────
// Cada uma existia copiada em três ou quatro telas, e as cópias já divergiam.

/** A geometria dos botões de largura toda das telas de entrada (mais alto no celular). */
const LARGURA_TODA = "w-full justify-center max-md:h-11";

/** A ação principal da tela: largura toda, a seta no fim, o texto de espera no lugar. */
export function BotaoDaEntrada({
  carregando,
  rotulo,
  rotuloCarregando,
  disabled,
  decisao = false,
}: {
  carregando: boolean;
  rotulo: string;
  rotuloCarregando: string;
  /** Só para dado que falta (link vencido), nunca para a espera: essa é `carregando`. */
  disabled?: boolean;
  /** O botão do site, para o passo que é uma decisão grande (criar conta). */
  decisao?: boolean;
}) {
  return (
    <Button
      type="submit"
      variant={decisao ? "premium" : "brand"}
      size={decisao ? "decisao" : "field"}
      carregando={carregando}
      disabled={disabled}
      className={LARGURA_TODA}
    >
      {carregando ? (
        rotuloCarregando
      ) : (
        <>
          {rotulo}
          <ArrowRight size={16} aria-hidden />
        </>
      )}
    </Button>
  );
}

/** O botão branco de contorno abaixo do traço: o outro caminho da tela (entrar, criar conta, voltar). */
export function RodapeDaEntrada({ href, children }: { href: string; children: ReactNode }) {
  return (
    <div className="border-t border-line pt-4">
      <Button asChild variant="outline" size="field" className={LARGURA_TODA}>
        <Link href={href}>{children}</Link>
      </Button>
    </div>
  );
}

/** A frase de erro do formulário, anunciada pelo leitor de tela. */
export function ErroDaEntrada({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-apoio text-danger-ink">
      {children}
    </p>
  );
}

/**
 * O link do e-mail que não abriu a sessão (login com `?erro=convite`, definir senha sem
 * sessão ou com a gravação recusada). Cada link do Supabase vale UMA vez.
 */
export function AvisoLinkVencido() {
  return (
    <Aviso role="alert" data-slot="aviso-link">
      {/* ⚠️ "o MAIS RECENTE" (29/09/2026, achado do dono): pedir um link
          novo invalida os anteriores, e clicar num e-mail antigo prendia
          a pessoa num ciclo de pedir link e cair aqui de novo. */}
      {/* ⚠️ "Esqueci minha senha" CONFUNDIA quem foi convidado e nunca
          criou senha (achado do dono, 29/09/2026; resolvido em 02/10). O
          caminho é o mesmo (link novo pelo Supabase Auth, cai em
          /definir-senha), mas a tela diz "criar", não "recuperar". */}
      Esse link expirou ou já foi usado.{" "}
      <Link href="/recuperar-senha?modo=criar" className="font-semibold underline">
        Receber um link novo para criar a senha
      </Link>{" "}
      e abra só o e-mail mais recente: cada link novo cancela os anteriores.
    </Aviso>
  );
}

/**
 * "Confira seu e-mail": o fim do cadastro e do recuperar senha, que pedem a mesma coisa,
 * abrir o e-mail. `children` é o subtítulo; `dica`, a caixa com o envelope.
 */
export function TelaDeEmailEnviado({ children, dica }: { children: ReactNode; dica: ReactNode }) {
  return (
    <TelaDeEntrada>
      <div className="space-y-4">
        <CabecalhoDaEntrada titulo="Confira seu e-mail">{children}</CabecalhoDaEntrada>
        <Aviso tom="neutro" icone={MailCheck} className="bg-bloco">
          {dica}
        </Aviso>
        <RodapeDaEntrada href="/login">Voltar para o login</RodapeDaEntrada>
      </div>
    </TelaDeEntrada>
  );
}
