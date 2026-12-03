"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, ExternalLink, Lock, X } from "lucide-react";
import { PLAN_ORDER, planFor, type AccessState, type PlanKey } from "@/lib/billing";
import { BRAND } from "@/lib/brand";
import { fonteDaCobranca, type FonteDaCobranca } from "@/lib/cobranca-fonte";
import { dataLongaDoDia } from "@/lib/fuso";
import { reais } from "@/lib/format";
import { resumoDoPlano } from "@/lib/planos-na-tela";
import { useCarga } from "@/lib/use-carga";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import FormularioDeAssinatura from "@/components/perfil/FormularioDeAssinatura";

// O MODAL DE COBRANÇA por cima do app (decisão do dono, 02/12/2026): substitui a ida a
// `/assinatura`. Numa tela travada (`/regularizar`) ele não fecha, mas sempre tem saída
// (Conversas, Perfil); em Conversas fecha (X ou Esc) e fica a faixa vermelha; no Perfil
// não abre (é onde se paga). O que ele mostra sai do `kind` (sessão) e, para o dono, da
// cobrança no Asaas (`/api/billing/conta`): com fatura em aberto, pagar; sem assinatura,
// escolher plano e forma em dois passos; bloqueio manual e atendente não pagam aqui.

const LINHAS_DO_QUE_SEGUE = [
  "As mensagens continuam chegando e você vê tudo em Conversas.",
  "Nada foi apagado: contatos, funil e o agente estão guardados.",
];

function Saidas({ fechavel }: { fechavel: boolean }) {
  return (
    <div className="flex flex-col items-center gap-1">
      {fechavel ? (
        <DialogClose asChild>
          <Button variant="ghost" size="control">
            Continuar em Conversas, só leitura
          </Button>
        </DialogClose>
      ) : (
        <Button asChild variant="ghost" size="control">
          <Link href="/inbox">Ir para Conversas, só leitura</Link>
        </Button>
      )}
    </div>
  );
}

function OQueSegue() {
  return (
    <ul className="space-y-1.5 rounded-lg bg-bloco p-3">
      {LINHAS_DO_QUE_SEGUE.map((l) => (
        <li key={l} className="flex gap-2 text-apoio text-ink-2">
          <Check size={15} className="mt-0.5 shrink-0 text-human-ink" />
          {l}
        </li>
      ))}
    </ul>
  );
}

function Cabeca({ titulo, texto, passo }: { titulo: string; texto: string; passo?: string }) {
  return (
    <div className="space-y-1.5">
      {passo ? (
        <p className="text-legenda text-ink-2">{passo}</p>
      ) : (
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-danger-surface text-danger-ink">
          <Lock size={16} />
        </span>
      )}
      <DialogTitle>{titulo}</DialogTitle>
      <DialogDescription>{texto}</DialogDescription>
    </div>
  );
}

/** O dono: o que a cobrança no Asaas diz que falta. */
function ConteudoDoDono({
  access,
  planoAtual,
  fonte,
  fechavel,
}: {
  access: AccessState;
  planoAtual: PlanKey | null;
  fonte: FonteDaCobranca;
  fechavel: boolean;
}) {
  const { dados: resumo, erro, tentarDeNovo } = useCarga(fonte.resumo);
  const [passo, setPasso] = useState<1 | 2>(1);
  const [escolhido, setEscolhido] = useState<PlanKey>(planoAtual ?? "profissional");
  const [indo, setIndo] = useState(false);
  const [erroPagar, setErroPagar] = useState<string | null>(null);

  if (erro) {
    return (
      <div className="space-y-4">
        <Cabeca titulo="Seu atendimento está pausado" texto={access.message ?? ""} />
        <ErroDoBloco frase="Não conseguimos ler a cobrança agora." aoTentar={tentarDeNovo} />
        <Button asChild variant="outline" size="field" className="w-full justify-center">
          <Link href="/perfil?aba=plano">Ver plano e pagamento</Link>
        </Button>
        <Saidas fechavel={fechavel} />
      </div>
    );
  }
  if (!resumo) {
    return (
      <div className="space-y-4">
        <Cabeca titulo="Seu atendimento está pausado" texto={access.message ?? ""} />
        <p role="status" className="text-apoio text-ink-2">
          Carregando a cobrança…
        </p>
      </div>
    );
  }

  const fatura = resumo.fatura;
  if (fatura) {
    const plano = planFor(planoAtual);
    async function pagar() {
      setErroPagar(null);
      setIndo(true);
      try {
        window.location.href = await fonte.fatura();
        return;
      } catch (e) {
        setErroPagar(e instanceof Error ? e.message : "não foi possível abrir a fatura.");
      }
      setIndo(false);
    }
    return (
      <div className="space-y-4" data-slot="modal-cobranca-pagar">
        <Cabeca
          titulo="Seu atendimento está pausado"
          texto={
            fatura.vencida
              ? `A fatura de ${dataLongaDoDia(fatura.vencimento)} venceu. Pague para a IA voltar a responder.`
              : `A fatura vence em ${dataLongaDoDia(fatura.vencimento)}. Pague para a IA voltar a responder.`
          }
        />
        <div className="flex items-center justify-between gap-3 rounded-lg bg-bloco p-4">
          <div className="min-w-0">
            <p className="text-apoio font-semibold">{plano ? `Plano ${plano.name}` : "Assinatura"}</p>
            <p className="text-legenda text-ink-2">
              {fatura.vencida ? "Venceu" : "Vence"} em {dataLongaDoDia(fatura.vencimento)}
            </p>
          </div>
          <p className="text-titulo font-semibold tabular-nums">{reais(fatura.valor)}</p>
        </div>
        <OQueSegue />
        {erroPagar && <p className="text-apoio text-danger-ink">{erroPagar}</p>}
        <div className="space-y-2">
          <Button size="field" className="w-full justify-center" onClick={pagar} carregando={indo}>
            <ExternalLink size={15} />
            {indo ? "Aguarde…" : `Pagar ${reais(fatura.valor)} agora`}
          </Button>
          <Button asChild variant="outline" size="field" className="w-full justify-center">
            <Link href="/perfil?aba=plano">Ver plano e pagamento</Link>
          </Button>
        </div>
        <Saidas fechavel={fechavel} />
        <p className="text-center text-legenda text-ink-2">Quando o pagamento cair, tudo volta sozinho.</p>
      </div>
    );
  }

  if (resumo.assinatura) {
    // Assinatura viva e nenhuma fatura em aberto: pagamento a caminho.
    return (
      <div className="space-y-4">
        <Cabeca
          titulo="Estamos esperando o pagamento"
          texto="Não há fatura em aberto. Se você acabou de pagar, o acesso volta em instantes."
        />
        <Button asChild variant="outline" size="field" className="w-full justify-center">
          <Link href="/perfil?aba=plano">Ver plano e pagamento</Link>
        </Button>
        <Saidas fechavel={fechavel} />
      </div>
    );
  }

  const titulo = access.kind === "teste_encerrado" ? "Seu teste grátis terminou" : "Sua assinatura foi cancelada";
  if (passo === 1) {
    return (
      <div className="space-y-4" data-slot="modal-cobranca-passo-1">
        <Cabeca
          passo="Passo 1 de 2"
          titulo={titulo}
          texto="Escolha um plano para a IA voltar a responder. Tudo o que você configurou está guardado."
        />
        <div role="group" aria-label="Planos" className="space-y-2">
          {PLAN_ORDER.map((k) => {
            const p = resumoDoPlano(k);
            return (
              <Button
                key={k}
                type="button"
                variant="alternavel"
                size="linha-alta"
                aria-pressed={escolhido === k}
                onClick={() => setEscolhido(k)}
                className="w-full"
                data-slot="modal-plano"
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="text-apoio font-semibold">{p.nome}</span>
                  <span className="text-apoio font-semibold tabular-nums">
                    R$ {p.preco}
                    <span className="font-normal text-ink-2">/mês</span>
                  </span>
                </span>
                <span className="text-legenda font-normal text-ink-2">{p.linhaCurta}</span>
              </Button>
            );
          })}
        </div>
        <Button asChild variant="link" size="link">
          <Link href="/perfil?aba=plano#planos">Comparar os planos no Perfil</Link>
        </Button>
        <Button size="field" className="w-full justify-center" onClick={() => setPasso(2)}>
          Continuar com o {resumoDoPlano(escolhido).nome}
        </Button>
        <Saidas fechavel={fechavel} />
      </div>
    );
  }

  return (
    <div className="space-y-4" data-slot="modal-cobranca-passo-2">
      <Cabeca
        passo="Passo 2 de 2"
        titulo={`Plano ${resumoDoPlano(escolhido).nome}`}
        texto="Escolha como pagar. A primeira cobrança vence hoje."
      />
      <FormularioDeAssinatura
        plano={escolhido}
        fonte={fonte}
        nomePadrao={resumo.pagador?.nome ?? ""}
        emailPadrao={resumo.pagador?.email ?? ""}
        temPagador={!!resumo.pagador}
      />
      <Button variant="ghost" size="control" onClick={() => setPasso(1)}>
        Voltar aos planos
      </Button>
    </div>
  );
}

export default function ModalDeCobranca({
  access,
  papel,
  planoAtual,
  fechavel,
  onFechar,
  fonte = fonteDaCobranca,
}: {
  access: AccessState;
  papel: string | null;
  planoAtual: PlanKey | null;
  /** Em Conversas fecha (X, Esc, fora); numa tela travada, nunca. */
  fechavel: boolean;
  onFechar?: () => void;
  fonte?: FonteDaCobranca;
}) {
  const dono = papel === "dono";
  return (
    <Dialog open onOpenChange={(aberto) => !aberto && fechavel && onFechar?.()}>
      <DialogContent
        tamanho="gestao"
        className="max-w-md"
        data-slot="modal-cobranca"
        data-kind={access.kind}
        onEscapeKeyDown={(e) => !fechavel && e.preventDefault()}
        onPointerDownOutside={(e) => !fechavel && e.preventDefault()}
        onInteractOutside={(e) => !fechavel && e.preventDefault()}
      >
        {fechavel && (
          <DialogClose asChild>
            <Button variant="ghost" size="icon-control" className="absolute right-3 top-3 z-10" aria-label="Fechar">
              <X size={16} />
            </Button>
          </DialogClose>
        )}
        <AreaRolavel className="min-h-0 flex-1 p-6 max-md:p-4">
          {access.kind === "bloqueado" ? (
            <div className="space-y-4" data-slot="modal-cobranca-bloqueio">
              <Cabeca
                titulo="Sua conta está em modo leitura"
                texto={`A equipe ${BRAND.name} bloqueou o acesso desta conta. Fale com a gente para entender e liberar.`}
              />
              <OQueSegue />
              <Button asChild size="field" className="w-full justify-center">
                <a href={BRAND.whatsappAjuda} target="_blank" rel="noreferrer">
                  Falar com a gente
                </a>
              </Button>
              <Saidas fechavel={fechavel} />
            </div>
          ) : !dono ? (
            <div className="space-y-4" data-slot="modal-cobranca-atendente">
              <Cabeca
                titulo="Seu atendimento está pausado"
                texto={`${access.message ?? ""} Quem é dono da conta regulariza no Perfil, em Plano e pagamento.`}
              />
              <OQueSegue />
              <Saidas fechavel={fechavel} />
            </div>
          ) : (
            <ConteudoDoDono access={access} planoAtual={planoAtual} fonte={fonte} fechavel={fechavel} />
          )}
        </AreaRolavel>
      </DialogContent>
    </Dialog>
  );
}
