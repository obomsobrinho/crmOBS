import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cardVariants } from "@/components/ui/card";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { cn } from "@/lib/utils";

/**
 * Uma frase real, do jeito que saiu, nos balões da conversa.
 *
 * POR QUE ISTO VALE MAIS QUE UM AGREGADO: o medo do dono não é estatístico, é
 * linguístico. Ele quer saber se essa coisa fala como a empresa dele ou como um
 * robô de banco. Uma frase resolve o que dez números não resolvem.
 *
 * ⚠️ REGRA OBJETIVA, NUNCA ESCOLHIDA A DEDO. Quem escolhe é `escolherVerbatim`
 * em lib/painel.ts. Um dia ela vai mostrar uma resposta ruim no topo do painel,
 * e isso é o ponto: é o caminho mais curto até o conserto.
 */
export default function PainelUltimaResposta({
  mensagens,
  nome,
  quando,
  href,
  pergunta,
  perguntaHora,
  latencia,
  foraDoHorario = false,
}: {
  /** O turno já separado em mensagens (`separarMensagens`, lib/painel.ts): nunca o " | " do n8n na tela. */
  mensagens: string[];
  /** Nome de quem recebeu, já resolvido por `lib/inbox.ts`. */
  nome: string;
  /** Já legível ("há 14 minutos"). */
  quando: string;
  href: string;
  /** A pergunta que gerou a resposta: a resposta prova que ele escreve bem, o PAR prova que entendeu. */
  pergunta?: string;
  /** Hora, já legível ("21h34"). */
  perguntaHora?: string;
  /** Quanto tempo depois a IA respondeu, já legível. Ausente quando o dado não permite medir: nunca um número inventado. */
  latencia?: string;
  /** A resposta saiu com a empresa fechada: é a prova do valor. */
  foraDoHorario?: boolean;
}) {
  return (
    <section
      data-slot="painel-ultima-resposta"
      aria-labelledby="painel-ultima-resposta-titulo"
      className={cn(cardVariants(), "painel-fala flex min-w-0 flex-col px-[18px] py-4")}
    >
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h2 id="painel-ultima-resposta-titulo" className="text-cartao text-ink">
          A última resposta do agente
        </h2>
        <span className="shrink-0 whitespace-nowrap text-legenda text-ink-3">{quando}</span>
      </div>

      <AreaRolavel className="my-3 flex max-h-80 min-h-0 flex-1 flex-col">
        {/* `my-auto` centraliza sem cortar o começo quando a resposta é longa. */}
        <div className="my-auto">
          <p className="mb-1 text-legenda text-ink-3">
            {nome}
            {perguntaHora ? `, às ${perguntaHora}` : ""}
          </p>
          {pergunta && (
            <p className="balao balao-cliente mr-9 text-corpo" data-lado="in" data-fim="sim">
              {pergunta}
            </p>
          )}
          <p className="mb-1 mt-3.5 text-right text-legenda text-ink-3">
            {latencia ? `${latencia} depois` : "A IA respondeu"}
            {foraDoHorario && " · fora do horário"}
          </p>
          <div className="ml-9 flex flex-col items-end gap-1">
            {mensagens.map((m, i) => (
              <p
                key={i}
                className="balao balao-ia text-corpo"
                data-lado="out"
                data-fim={i === mensagens.length - 1 ? "sim" : "nao"}
              >
                {m}
              </p>
            ))}
          </div>
        </div>
      </AreaRolavel>

      <Link
        href={href}
        className="flex items-center gap-1.5 border-t border-line-soft pt-2.5 text-apoio font-semibold text-brand-ink underline-offset-3 hover:underline"
      >
        Ver a conversa
        <ArrowRight size={14} aria-hidden />
      </Link>
    </section>
  );
}
