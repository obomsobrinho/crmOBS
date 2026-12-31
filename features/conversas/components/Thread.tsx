"use client";

import { useMemo, useRef } from "react";
import { CircleDashed } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { DISSOLVER_BALAO } from "@/components/ui/dissolver-rolagem";
import AiSummary from "@/components/AiSummary";
import { quemAtende, type Qualification } from "@/lib/crm";
import { prettyPhone } from "@/lib/format";
import type { ChatRow, EnvioDeCampanha } from "@/lib/types";
import HandoffCard, { type Handoff } from "@/components/HandoffCard";
import MessageComposer from "./MessageComposer";
import { memberInitials, memberName, type Member } from "@/lib/team";
import { montarItens } from "./thread/bolhas";
import { BubbleView } from "./thread/BubbleView";
import { ThreadHeader } from "./thread/ThreadHeader";
import { useHandoffsDaConversa } from "./thread/useHandoffsDaConversa";
import { useMensagensDaConversa } from "./thread/useMensagensDaConversa";
import { useRolagemDaConversa } from "./thread/useRolagemDaConversa";

export default function Thread({
  phone,
  name,
  fotoPath = null,
  iaState,
  onToggleIa,
  initialRows,
  campanhas,
  temAntigasInicial = false,
  onToggleContext,
  contextOpen,
  clientId,
  readOnly,
  onAddNote,
  onInstruct,
  onOrientarPedido,
  assignedUserId,
  members,
  myUserId,
  onAssign,
  conversationId,
  pendingInstruction,
  onCancelInstruction,
  qualificacaoPreview,
  handoffAtInicial,
  handoffsPreview,
  onOpenContato,
}: {
  phone: string;
  name: string | null;
  /** Foto de perfil guardada (lib/fotos.ts). */
  fotoPath?: string | null;
  iaState: string | null;
  onToggleIa: () => void;
  initialRows: ChatRow[];
  /** O que as campanhas mandaram a este contato (fora de `chat_messages`). */
  campanhas?: EnvioDeCampanha[];
  /** A conversa tem mensagens mais antigas que as que vieram do servidor. */
  temAntigasInicial?: boolean;
  onToggleContext?: () => void;
  /** Celular: "Dados do contato" nos três pontos abre a folha do contato. */
  onOpenContato?: () => void;
  contextOpen?: boolean;
  clientId: string;
  /** Conta bloqueada por assinatura: só leitura (sem envio, sem ligar a IA). */
  readOnly?: boolean;
  /** Repassados à caixa de mensagem (abas "Nota interna" e "Orientar"). */
  onAddNote?: (body: string) => void | Promise<void>;
  onInstruct?: (text: string) => void | Promise<void>;
  /** Orientar o pedido de ajuda aberto (a caixa em modo pedido): resolve e a IA responde na hora. */
  onOrientarPedido?: (text: string, pedidoId: number) => void | string | Promise<void | string>;
  /* A segunda linha do cabeçalho carrega quem é o dono da conversa e como ela
     está classificada. São decisões sobre a conversa, então moram junto dela e
     não a duas colunas de distância, no painel. */
  assignedUserId?: string | null;
  members?: Member[];
  myUserId?: string;
  onAssign?: (userId: string | null) => void;
  conversationId?: number | null;
  /** Orientação pendente da IA, mostrada colada na caixa de escrita. */
  pendingInstruction?: string | null;
  onCancelInstruction?: () => void | Promise<void>;
  /** Só o preview /design: injeta o entendimento, que sem banco não existe. */
  qualificacaoPreview?: Qualification;
  /** `handoff_at` já lido pelo servidor (R-14), repassado à faixa do entendimento. */
  handoffAtInicial?: string | null;
  /** Só o preview /design: os pedidos de ajuda, que sem banco não existem. */
  handoffsPreview?: Handoff[];
}) {
  // PEDIDOS DE AJUDA DA IA (tabela `handoffs`, 27/09/2026): viram cartões na
  // linha do tempo. Carregados e escutados em tempo real, porque quem abre e
  // fecha é o servidor (o agente e o Resolvido), fora desta tela.
  const { handoffs, carregarHandoffs, fila, pedidoAtual, resolverHandoff } =
    useHandoffsDaConversa({ clientId, phone, handoffsPreview });

  // ⚠️ NÃO EXISTE MAIS ESTADO DE ROLAGEM AQUI (19/09/2026, quarta rodada). Eram
  // `rolou` e `temMais`, e os dois só serviam para acender as sombras das bordas.
  // As duas sombras saíram: quem diz "tem mais conversa deste lado" é a
  // DISSOLUÇÃO do `ScrollArea`, que já faz a própria medida para a máscara. O
  // Thread não precisa medir de novo, e por isso o `onViewportScroll` também
  // saiu daqui.
  //
  // O esmaecimento das pontas mora no ScrollArea (prop `fade`), porque as três
  // listas da tela precisam dele; o que é desta tela é só o TAMANHO dele
  // (`DISSOLVER_BALAO`).
  const bottomRef = useRef<HTMLDivElement>(null);
  /** O elemento que rola de verdade, dentro do ScrollArea. */
  const viewportRef = useRef<HTMLDivElement>(null);

  const { bubbles, pending, temAntigas, carregandoAntigas, topoRef, handleSend, handleSendMedia } =
    useMensagensDaConversa({
      phone,
      initialRows,
      campanhas,
      temAntigasInicial,
      viewportRef,
      pedidoAtualId: pedidoAtual?.id,
      carregarHandoffs,
    });

  useRolagemDaConversa({ viewportRef, phone, bubbles, pendentes: pending.length });

  const iaPausada = iaState === "pause";

  const items = useMemo(() => montarItens(bubbles, handoffs), [bubbles, handoffs]);

  const displayName = name || prettyPhone(phone);
  const attendant =
    assignedUserId && members
      ? (members.find((m) => m.userId === assignedUserId) ?? null)
      : null;
  // A LINHA DE ESTADO do celular (plano do mobile, fase 1): no lugar do
  // telefone, embaixo do nome, diz quem responde esta conversa agora. Sai de
  // `quemAtende`, a MESMA regra da lista, para as duas telas nunca discordarem.
  const quem = quemAtende({
    pausada: iaState === "pause",
    temAtendente: !!assignedUserId,
  });
  const estadoLinha =
    quem === "ia"
      ? "IA atendendo"
      : quem === "ninguem"
        ? "Ninguém atendendo"
        : attendant && attendant.userId !== myUserId
          ? `${memberName(attendant.email)} está atendendo`
          : "Você está atendendo";


  // A letra do avatar do time. O banco não guarda quem mandou cada mensagem: a letra é a
  // de quem está logado, como o "Você" escrito ao lado da hora.
  const eu = members?.find((m) => m.userId === myUserId);
  const inicial = eu ? memberInitials(eu.email).slice(0, 1) : "V";

  return (
    <>
      <ThreadHeader
        phone={phone}
        name={name}
        fotoPath={fotoPath}
        displayName={displayName}
        quem={quem}
        estadoLinha={estadoLinha}
        iaState={iaState}
        iaPausada={iaPausada}
        onToggleIa={onToggleIa}
        readOnly={readOnly}
        attendant={attendant}
        assignedUserId={assignedUserId}
        members={members}
        myUserId={myUserId}
        onAssign={onAssign}
        onOpenContato={onOpenContato}
        onToggleContext={onToggleContext}
        contextOpen={contextOpen}
      />

      {/* "O CLIENTE QUER": o entendimento da IA virou FAIXA no topo da conversa
          (desenho de 18/09/2026). Antes morava só na coluna da direita, onde
          disputava atenção com dados cadastrais e sumia junto com a coluna quando
          alguém clicava em "Ocultar cliente". É a primeira pergunta que quem abre
          a conversa faz, então é a primeira linha que ele lê. */}
      {conversationId != null && (
        <AiSummary
          phone={phone}
          clientId={clientId}
          variante="faixa"
          qualificacaoForcada={qualificacaoPreview}
          handoffAtInicial={handoffAtInicial}
        />
      )}

      <div className="relative flex min-h-0 flex-1 flex-col">
        <ScrollArea
          className="min-h-0 flex-1"
          viewportClassName="pb-1.5 pt-4"
          viewportRef={viewportRef}
          fade={DISSOLVER_BALAO}
          seta
          setaRotulo="Ver as mensagens mais recentes"
        >
          {/* Coluna de leitura de 860px, centrada: linha mais longa que isso cansa. */}
          <div className="mx-auto w-full max-w-[860px] pl-4 pr-3 min-[1381px]:pl-5 max-md:px-3">
            {temAntigas && (
              <div ref={topoRef} data-slot="conversa-antigas" className="flex justify-center pb-2">
                {carregandoAntigas && (
                  <span className="text-legenda text-ink-3">Carregando mensagens anteriores…</span>
                )}
              </div>
            )}
            {items.map((item) =>
              item.kind === "day" ? (
                <div
                  key={item.key}
                  className="mb-1 mt-3.5 text-center text-legenda text-ink-3"
                  data-slot="conversa-dia"
                >
                  {item.label}
                </div>
              ) : item.kind === "marco" ? (
                <div
                  key={item.key}
                  className="mb-1 mt-3.5 flex items-center gap-3 before:h-px before:flex-1 before:bg-line-soft after:h-px after:flex-1 after:bg-line-soft"
                  data-slot="conversa-marco"
                >
                  <span className="text-legenda font-semibold text-ink-2" suppressHydrationWarning>
                    {item.label}
                  </span>
                </div>
              ) : item.kind === "handoff" ? (
                <HandoffCard key={item.key} h={item.handoff} />
              ) : (
                <BubbleView
                  key={item.bubble.key}
                  b={item.bubble}
                  inicio={item.inicio}
                  fim={item.fim}
                  inicial={inicial}
                />
              )
            )}
          </div>
          <div ref={bottomRef} />
        </ScrollArea>
      </div>

      <div className="relative z-10 shrink-0">
        {/* NINGUÉM ATENDENDO (23/12/2026): a dívida vira duas saídas, no lugar onde a
            pessoa está olhando. São os mesmos gestos do cabeçalho. */}
        {quem === "ninguem" && !pedidoAtual && !readOnly && (
          <div className="px-3 pl-4 min-[1381px]:px-4 min-[1381px]:pl-5 max-md:px-3">
            <div
              data-slot="conversa-sem-dono"
              className="mx-auto flex max-w-[834px] items-center gap-2 pb-0.5 pt-2 text-apoio text-ink-2 max-md:flex-wrap"
            >
              <CircleDashed size={16} className="shrink-0 text-ink-3" aria-hidden />
              <span className="min-w-0 flex-1 max-md:basis-[80%]">
                <b className="font-bold text-ink">Ninguém está atendendo.</b> A IA está pausada.
              </span>
              <Button variant="outline" onClick={onToggleIa} className="max-md:h-11 max-md:flex-1 max-md:justify-center">
                Ligar a IA
              </Button>
              {onAssign && myUserId && (
                <Button variant="team" onClick={() => onAssign(myUserId)} className="max-md:h-11 max-md:flex-1 max-md:justify-center">
                  Assumir
                </Button>
              )}
            </div>
          </div>
        )}
        <MessageComposer
          // Trocar de pedido remonta a caixa, e ela volta a abrir em orientar.
          key={pedidoAtual ? `pedido-${pedidoAtual.id}` : "normal"}
          rascunhoDe={phone}
          pedido={
            pedidoAtual && !readOnly
              ? {
                  handoff: pedidoAtual,
                  posicao: 1,
                  total: fila.length,
                  proximo: fila[1]?.summary ?? null,
                  onOrientar: async (t: string) => {
                    if (handoffsPreview || !onOrientarPedido) return;
                    const aviso = await onOrientarPedido(t, pedidoAtual.id);
                    await carregarHandoffs();
                    return aviso;
                  },
                  onResolvido: async () => {
                    if (handoffsPreview) return;
                    await resolverHandoff(pedidoAtual.id);
                  },
                }
              : undefined
          }
          onSend={handleSend}
          onSendMedia={handleSendMedia}
          onAddNote={onAddNote}
          onInstruct={onInstruct}
          pendingInstruction={pendingInstruction}
          onCancelInstruction={onCancelInstruction}
          iaAtiva={iaState !== null && !iaPausada}
          clientId={clientId}
          readOnly={readOnly}
          atende={
            quem === "pessoa"
              ? attendant && attendant.userId !== myUserId
                ? { quem: "outro", nome: memberName(attendant.email) }
                : { quem: "voce" }
              : { quem }
          }
        />
      </div>
    </>
  );
}
