"use client";

import {
  Bell,
  CalendarDays,
  Bot,
  Building2,
  CalendarClock,
  Check,
  LayoutTemplate,
  ShieldCheck,
  Store,
  Target,
} from "lucide-react";
import Link from "next/link";
import AgentHoursEditor from "@/components/AgentHoursEditor";
import AgentBulletList from "@/components/AgentBulletList";
import KnowledgeManager from "@/components/KnowledgeManager";
import type { AgenteParaEscolher } from "@/components/agente/QuemPodeUsar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Aviso } from "@/components/ui/aviso";
import {
  estimarTokens,
  foraDoCache,
  DEFAULT_HANDOFF_NOTICE,
  GOALS,
  LIMITS,
  TONES,
  type AgentConfig,
  type Goal,
  type Tone,
} from "@/lib/agent-prompt";
import { AGENT_PRESETS, type AgentPreset } from "@/lib/agent-presets";
import type { KnowledgeDoc } from "@/lib/crm";
import { CampoPodeAgendar } from "./ChavesDoAgenteExtra";
import AvisosCampo from "./AvisosCampo";

/** /design: a lista de grupos que o WhatsApp devolveria. */
export const GRUPOS_PREVIEW = [
  { jid: "120363000000000001@g.us", nome: "Time de atendimento" },
  { jid: "120363000000000002@g.us", nome: "Sócios" },
];
import { AvisoCache, Destaque, Field, Hint, Par, SubBloco, Trio } from "./ui";

// Os campos do agente, em três grupos, na ordem em que se pensa sobre um
// funcionário novo: quem é você, o que você sabe, o que você pode fazer.
//
// ⚠️ ESTE ARQUIVO EXISTE PARA QUE O CAMPO NÃO EXISTA DUAS VEZES. São duas
// superfícies (o assistente de `/montagem` e as abas de `/agente`) sobre UM
// formulário: mesmos componentes, mesma validação (`validateConfig`, no
// servidor) e mesmo `PUT`. Se o assistente ganhar inputs próprios, os dois
// divergem na primeira mudança.
//
// A ÚNICA bifurcação entre as duas superfícies é `mostrarOpcionais`. O
// assistente passa `false` e some com o que não é obrigatório e não muda a
// primeira resposta do agente; as abas passam `true` e mostram tudo. Qualquer
// outra diferença entre as superfícies é bug, não decisão.

export interface CamposComuns {
  cfg: AgentConfig;
  patch: (p: Partial<AgentConfig>) => void;
  /** Erros por campo, como o `PUT /agent-config` devolve em `fields`. */
  fields: Record<string, string>;
  /**
   * Mostra os campos que não são obrigatórios nem mudam a primeira resposta.
   * `false` no assistente de montagem.
   */
  mostrarOpcionais?: boolean;
}

// ————————————————————————— 1. Quem atende —————————————————————————

export function CamposQuemAtende({
  cfg,
  patch,
  fields,
  mostrarOpcionais = true,
}: CamposComuns) {
  // Dois blocos com o cabeçalho do construtor (22/09/2026, pedido do dono:
  // "dentro de quem atende faltou os ícones"). Os campos são os mesmos e na
  // mesma ordem; o que entrou foi só a divisão entre empresa e agente, que é a
  // fronteira que o próprio prompt já faz (A EMPRESA e IDENTIDADE).
  return (
    <>
      <SubBloco
        titulo="A empresa"
        icone={Building2}
        descricao="Como o agente apresenta o seu negócio nas conversas."
        primeiro
      >
        <div className="space-y-4">
          {mostrarOpcionais ? (
            <Trio>
              <CampoNomeEmpresa cfg={cfg} patch={patch} fields={fields} />
              <Field label="Site">
                <Input
                  value={cfg.companySite}
                  onChange={(e) => patch({ companySite: e.target.value })}
                  placeholder="https://…"
                />
              </Field>
              <Field label="Endereço">
                <Input
                  value={cfg.companyAddress}
                  onChange={(e) => patch({ companyAddress: e.target.value })}
                />
              </Field>
            </Trio>
          ) : (
            <CampoNomeEmpresa cfg={cfg} patch={patch} fields={fields} />
          )}

          <Field
            label="O que a empresa faz"
            error={fields.companyWhat}
            required
          >
            <Textarea
              value={cfg.companyWhat}
              onChange={(e) => patch({ companyWhat: e.target.value })}
              rows={2}
              // ⚠️ O placeholder NÃO nomeia um segmento. A versão anterior dizia
              // "Ex.: é uma clínica odontológica no centro de...", e o público é misto
              // (advogado, pediatra, barbeiro, engenheiro, clínica, loja): texto
              // fixo de tela que assume uma vertical faz o resto parecer não ser
              // para você. Quem dá exemplo de segmento é o modelo escolhido, que
              // preenche o campo de verdade.
              placeholder="Uma ou duas frases, do jeito que você explicaria para alguém que nunca ouviu falar."
              className="resize-none"
            />
          </Field>
        </div>
      </SubBloco>

      <SubBloco
        titulo="O agente"
        icone={Bot}
        descricao="Quem responde no WhatsApp e o jeito de falar."
      >
        <div className="space-y-4">
          {mostrarOpcionais ? (
            <Par>
              <CampoNomeAgente cfg={cfg} patch={patch} fields={fields} />
              <Field label="Função (opcional)">
                <Input
                  value={cfg.agentRole}
                  onChange={(e) => patch({ agentRole: e.target.value })}
                  placeholder="Ex.: atendente, consultora"
                />
              </Field>
            </Par>
          ) : (
            <CampoNomeAgente cfg={cfg} patch={patch} fields={fields} />
          )}

          <Field label="Tom de voz">
            <div className="flex flex-wrap gap-2">
              {TONES.map((t) => (
                <Button
                  key={t.value}
                  variant="alternavel"
                  onClick={() => patch({ tone: t.value as Tone })}
                  aria-pressed={cfg.tone === t.value}
                  className="rounded-full"
                >
                  {t.label}
                </Button>
              ))}
            </div>
          </Field>
        </div>
      </SubBloco>
    </>
  );
}

function CampoNomeEmpresa({
  cfg,
  patch,
  fields,
}: Omit<CamposComuns, "mostrarOpcionais">) {
  return (
    <Field label="Nome da empresa" error={fields.companyName} required>
      <Input
        value={cfg.companyName}
        onChange={(e) => patch({ companyName: e.target.value })}
      />
      <Hint>
        Esse é o nome que o agente usa nas conversas; não muda o nome da sua
        conta.
      </Hint>
    </Field>
  );
}

function CampoNomeAgente({
  cfg,
  patch,
  fields,
}: Omit<CamposComuns, "mostrarOpcionais">) {
  return (
    <Field label="Nome do agente" error={fields.agentName} required>
      <Input
        value={cfg.agentName}
        onChange={(e) => patch({ agentName: e.target.value })}
        placeholder="Ex.: Alê"
      />
    </Field>
  );
}

/**
 * Seletor de modelo por segmento.
 *
 * As duas apresentações existem porque o mesmo controle muda de natureza com o
 * contexto: na montagem ele é CONVITE (a pessoa não tem nada a perder e o modelo
 * é a forma mais rápida de sair do zero), na edição ele é AÇÃO DESTRUTIVA
 * (substitui tom, objetivos, regras e detalhes de quem já configurou).
 *
 * ⚠️ NA EDIÇÃO ELE É UM MENU NA LINHA DAS ABAS desde 22/09/2026 (decisão do
 * dono). Morava no pé de "Quem atende", e ali parecia valer só para os campos
 * daquela aba, quando reescreve as três: só o tom mora em "Quem atende". A linha
 * das abas é o lugar das ações sobre o agente inteiro, ao lado de "Escrever o
 * prompt à mão". Continua passando pela confirmação de `choosePreset` quando o
 * formulário já tem conteúdo.
 */
export function SeletorDePreset({
  onEscolher,
  escolhido,
  apresentacao,
}: {
  onEscolher: (p: AgentPreset) => void;
  /** id do modelo aplicado agora, para marcar a pílula. Só no convite. */
  escolhido?: string | null;
  /**
   * `lista` é a do CELULAR (plano do mobile, fase 4): linhas de toque com a
   * descrição de cada modelo, dentro de uma folha de baixo. O menu suspenso
   * de 240px não serve para dedo, e o título do item (`title`) não aparece
   * sem ponteiro.
   */
  apresentacao: "convite" | "menu" | "lista";
}) {
  if (apresentacao === "lista") {
    return (
      <div data-slot="preset-lista" className="flex flex-col">
        <p className="px-3 pb-2 text-legenda text-ink-3">
          Substitui tom, objetivos, limites e detalhes
        </p>
        {AGENT_PRESETS.map((p) => (
          <Button
            key={p.id}
            variant="linha"
            size="linha-alta"
            onClick={() => onEscolher(p)}
          >
            <span className="text-corpo text-ink">{p.label}</span>
            <span className="text-legenda text-ink-3">{p.description}</span>
          </Button>
        ))}
      </div>
    );
  }

  if (apresentacao === "menu") {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="chrome"
            data-preset-menu
          >
            <LayoutTemplate size={14} />
            Usar um modelo
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel>
            Substitui tom, objetivos, limites e detalhes
          </DropdownMenuLabel>
          {AGENT_PRESETS.map((p) => (
            <DropdownMenuItem
              key={p.id}
              title={p.description}
              onSelect={() => onEscolher(p)}
            >
              {p.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  // ⚠️ VIROU DESTAQUE em 23/10/2026 (dono): era uma linha de texto acima das
  // pílulas, e era fácil passar sem ver. O convite só existe na montagem.
  return (
    <div data-slot="preset-convite">
      <Destaque
        chave="modelo"
        icone={LayoutTemplate}
        titulo="Comece de um modelo do seu segmento"
        porque="Ele preenche de uma vez o tom, os objetivos e os limites do agente. Você ajusta tudo depois."
      >
        <div className="flex flex-wrap gap-2">
          {AGENT_PRESETS.map((p) => (
            <Button
              key={p.id}
              variant="alternavel"
              title={p.description}
              aria-pressed={escolhido === p.id}
              onClick={() => onEscolher(p)}
              className="rounded-full"
            >
              {p.label}
            </Button>
          ))}
        </div>
      </Destaque>
    </div>
  );
}

// ————————————————————————— 2. O que ele sabe —————————————————————————

export function CamposOQueSabe({
  cfg,
  patch,
  mostrarOpcionais = true,
  personaPreview,
  clientId,
  knowledgeDocs,
  knowledgeKeyConfigured,
  preview = false,
  agentes,
}: Omit<CamposComuns, "fields"> & {
  /** Persona compilada, só para medir o risco de ficar fora do cache. */
  personaPreview: string;
  clientId: string;
  knowledgeDocs: KnowledgeDoc[];
  knowledgeKeyConfigured: boolean;
  preview?: boolean;
  /** Os agentes da empresa (só nas empresas do dono do produto): cada documento diz quem pode usar. */
  agentes?: readonly AgenteParaEscolher[];
}) {
  // Persona curta demais para o cache de prompt da OpenAI pegar. Interessa ao
  // dono porque é custo: a persona vai inteira em TODA mensagem, e sem cache
  // cada turno paga o preço cheio de entrada. Só aparece quando o risco existe.
  const semCache = foraDoCache(personaPreview);

  const horario = <CampoHorario cfg={cfg} patch={patch} />;

  // A base de conhecimento mora nesta aba desde 26/08/2026, e o argumento é o
  // código, não navegação: a seção FONTES E HONESTIDADE do prompt lista
  // "detalhes do negócio" e os trechos da base na MESMA frase, como o que o
  // agente pode afirmar.
  // ⚠️ UMA instância só. Duas divergiriam no primeiro upload.
  const documentos = (className?: string) => (
    <SubBloco className={className}>
      <KnowledgeManager
        clientId={clientId}
        initialDocs={knowledgeDocs}
        keyConfigured={knowledgeKeyConfigured}
        apresentacao="bloco"
        preview={preview}
        agentes={agentes}
      />
    </SubBloco>
  );

  // É o campo que mais muda a qualidade da resposta e o único que resolve o
  // aviso de cache de prompt.
  const detalhes = (primeiro: boolean) => (
    <SubBloco
      titulo="Detalhes do negócio"
      icone={Store}
      descricao="O que o agente sabe de cor em toda conversa: produtos, serviços, perguntas frequentes, promoções."
      primeiro={primeiro}
    >
      <div className="space-y-1.5">
        <Textarea
          value={cfg.details}
          onChange={(e) =>
            patch({ details: e.target.value.slice(0, LIMITS.details) })
          }
          rows={8}
          className="min-h-[200px] max-h-[420px] resize-none [field-sizing:content]"
        />
        <div className="text-right text-legenda tabular-nums text-ink-3">
          {cfg.details.length}/{LIMITS.details}
        </div>
        {semCache && (
          <AvisoCache tokens={estimarTokens(personaPreview)}>
            Detalhar mais aqui deixa o agente melhor e mais barato ao mesmo
            tempo. Documento enviado não resolve isto: ele entra por consulta,
            depois do prompt.
          </AvisoCache>
        )}
      </div>
    </SubBloco>
  );

  // No assistente o horário não aparece (`mostrarOpcionais`, a única bifurcação
  // permitida), e aí a ordem continua a de antes: detalhes, depois documentos.
  if (!mostrarOpcionais) {
    return (
      <>
        {detalhes(true)}
        {documentos()}
      </>
    );
  }

  // ⚠️ HORÁRIO E DOCUMENTOS LADO A LADO, DETALHES EMBAIXO NA LARGURA INTEIRA
  // (22/09/2026, pedido do dono). Os dois de cima são blocos curtos, e o de
  // baixo é o texto longo: na largura inteira ele ganha linha para escrever. O
  // horário continua o primeiro da aba (à esquerda), que foi o pedido anterior.
  // ⚠️ Os dois CARTÕES têm a mesma altura (a grade estica, e cada bloco passa a
  // altura adiante até a moldura), e os dois cabeçalhos têm o mesmo respiro até
  // ela, pedido do dono: "está tudo torto". Por isso a frase "Entra no ar..." dos
  // documentos mora DENTRO do cartão: embaixo dele, os fundos nunca alinhariam.
  return (
    <>
      <div className="grid gap-x-8 gap-y-4 lg:grid-cols-2">
        {horario}
        {/* Em tela estreita os dois empilham e o filete do `SubBloco` separa;
            lado a lado, o filete sai e o bloco estica até a altura do vizinho. */}
        {documentos("lg:h-full lg:border-t-0 lg:pt-0")}
      </div>
      {detalhes(false)}
    </>
  );
}

/**
 * O horário de atendimento. Exportado à parte porque a revisão antes de ativar
 * da montagem o abre num painel (23/10/2026): o passo "o que ele sabe" do
 * assistente não mostra o horário, e a conta ia ao ar com o padrão sem ver.
 */
export function CampoHorario({
  cfg,
  patch,
  semCabecalho = false,
}: Pick<CamposComuns, "cfg" | "patch"> & {
  /** Dentro de um `Destaque` (passo 1 da montagem), que já traz título e ícone. */
  semCabecalho?: boolean;
}) {
  // ⚠️ A OBSERVAÇÃO DE HORÁRIO SAIU DA TELA em 22/09/2026 (pedido do dono), mas
  // `hoursNote` segue no `agent_config` e no prompt: tirar o campo do tipo
  // mexeria na base do prompt. Conferido no banco no mesmo dia: nenhum tenant
  // tinha valor nela, então nada ficou invisível continuando a valer.
  return (
    <SubBloco
      titulo={semCabecalho ? undefined : "Horário de atendimento"}
      icone={CalendarClock}
      descricao="Quando sua empresa atende. O agente informa esses horários aos clientes."
      primeiro
      className="flex h-full flex-col"
    >
      {/* CONFERIR (23/10/2026, dono): o horário pronto é sugestão, e nada de
          salvá-lo como se a empresa o tivesse escolhido. Mexer em qualquer dia
          também confere. Sem conferir, ele não vale (`horarioDaConfig`). */}
      {!cfg.hoursConfirmed && (
        <Aviso
          data-slot="horario-nao-conferido"
          className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2"
        >
          <p className="min-w-0 flex-1 basis-60">
            Este horário é só uma sugestão: até você conferir, a IA não usa.
          </p>
          <Button
            variant="outline"
            size="control"
            data-slot="horario-confirmar"
            onClick={() => patch({ hoursConfirmed: true })}
          >
            <Check size={14} />
            Este é o nosso horário
          </Button>
        </Aviso>
      )}
      <AgentHoursEditor
        value={cfg.hours}
        onChange={(v) => patch({ hours: v, hoursConfirmed: true })}
        className="flex-1"
      />
    </SubBloco>
  );
}

// ———————————————————— 3. O que ele pode fazer ————————————————————

export function CamposOQuePodeFazer({
  cfg,
  patch,
  fields,
  clientId,
  initialNotifyJid,
  preview = false,
  onDraft,
  extra,
}: Omit<CamposComuns, "mostrarOpcionais"> & {
  clientId: string;
  /** Destino dos avisos como está no banco (clients.notify_group_jid). */
  initialNotifyJid: string | null;
  preview?: boolean;
  /** Rascunho ainda não adicionado numa lista, guardado pelo pai. */
  onDraft: (campo: "dontDo" | "escalateWhen", v: string) => void;
  /**
   * Um agente EXTRA (27/11/2026): no lugar do caminho da agenda, "Pode marcar na agenda"
   * dele; sem o destino dos avisos, que é da empresa e mora no formulário do padrão.
   */
  extra?: { agenteId: string; podeAgendar: boolean };
}) {
  return (
    <>
      {/* Objetivos SEM pintura. Eram três cartões em `bg-brand-surface`, o
          elemento de maior contraste do corpo da tela, para a escolha menos
          disputada do formulário: ela já vem com default e quase ninguém mexe. */}
      <SubBloco
        titulo="Objetivos"
        icone={Target}
        descricao="O que o agente busca em cada conversa."
        error={fields.goals}
        required
        primeiro
      >
        <div className="grid gap-1 sm:grid-cols-2">
          {GOALS.map((g) => {
            const active = cfg.goals.includes(g.value as Goal);
            return (
              // <label> com Checkbox de verdade, e não um <button> com um
              // quadrado desenhado dentro: a caixa aqui é caixa de marcar, e o
              // leitor de tela precisa saber disso.
              <label
                key={g.value}
                className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[var(--active-bg)]"
              >
                <Checkbox
                  checked={active}
                  onCheckedChange={(v) =>
                    patch({
                      goals:
                        v === true
                          ? [...cfg.goals, g.value as Goal]
                          : cfg.goals.filter((x) => x !== g.value),
                    })
                  }
                  className="mt-0.5"
                />
                <span>
                  <span className="block text-apoio font-medium">
                    {g.label}
                  </span>
                  <span className="block text-legenda text-ink-3">
                    {g.hint}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </SubBloco>

      {/* AGENDA PRÓPRIA (28/10/2026): ligar e configurar mora em Configurações da
          Agenda; aqui só o caminho, porque desligada ela some do menu. */}
      {extra ? (
        <CampoPodeAgendar clientId={clientId} agenteId={extra.agenteId} podeAgendar={extra.podeAgendar} />
      ) : (
        <SubBloco
          titulo="Agenda"
          icone={CalendarDays}
          descricao="Para quem atende com horário marcado: a IA marca, remarca e cancela pela conversa."
        >
          <Button variant="link" size="link" asChild>
            <Link href={preview ? "/design/agenda/configuracoes" : "/agenda/configuracoes"}>Configurar a agenda</Link>
          </Button>
        </SubBloco>
      )}

      {/* AVISOS, SEMPRE VISÍVEL (29/09/2026). Era "Grupo de WhatsApp para
          avisar", um JID digitado e só com "Agendar" marcado; virou o destino
          único de TODO aviso (pedido de ajuda, reunião marcada, "a IA não
          respondeu"), então não depende mais de objetivo nenhum. O aviso de
          que está vazio mora embaixo do campo que resolve. */}
      {!extra && (
        <SubBloco
          titulo="Avisos"
          icone={Bell}
          descricao="Quando a IA pedir sua ajuda, o aviso chega neste WhatsApp."
        >
          <AvisosCampo
            clientId={clientId}
            initialJid={initialNotifyJid}
            avisarSeVazio
            preview={preview}
            gruposPreview={preview ? GRUPOS_PREVIEW : undefined}
          />
        </SubBloco>
      )}

      {/* ⚠️ DEIXOU DE RECOLHER em 22/09/2026 (pedido do dono: "não precisa ser
          colapsado também, tem espaço abaixo, não faz sentido deixar
          colapsado"). Junto foi embora o `manterMontado`, e vale registrar por
          que ele existia: `AgentBulletList` guarda o rascunho ainda não
          adicionado num estado do pai, e o save o incorpora, então desmontar o
          bloco ao recolher faria o texto sumir da tela CONTINUANDO a ser
          salvo. Sem recolher, não há o que desmontar, e a armadilha deixa de
          existir para este bloco. Ela volta no minuto em que alguém puser
          `AgentBulletList` dentro de algo que desmonte. */}
      <BlocoLimites cfg={cfg} patch={patch} onDraft={onDraft} />
    </>
  );
}

/**
 * Limites e quando chamar o time: as regras e a mensagem de quando chama alguém.
 * Exportado à parte pelo mesmo motivo de `CampoHorario`: a revisão antes de
 * ativar da montagem o abre num painel (23/10/2026).
 *
 * ⚠️ No painel da montagem o bloco DESMONTA ao fechar, que é a armadilha do
 * comentário acima. Lá o painel salva ao fechar, e o save incorpora o rascunho.
 */
export function BlocoLimites({
  cfg,
  patch,
  onDraft,
  primeiro = false,
}: Pick<CamposComuns, "cfg" | "patch"> & {
  onDraft: (campo: "dontDo" | "escalateWhen", v: string) => void;
  primeiro?: boolean;
}) {
  return (
    <SubBloco
      titulo="Limites e quando chamar o time"
      icone={ShieldCheck}
      descricao="O que o agente nunca faz e quando ele passa a conversa para você."
      primeiro={primeiro}
    >
      <div className="space-y-4">
        <Field label="O que o agente NÃO deve fazer">
          <AgentBulletList
            value={cfg.dontDo}
            onChange={(v) => patch({ dontDo: v })}
            onDraftChange={(v) => onDraft("dontDo", v)}
            placeholder="Ex.: nunca dar desconto por conta própria"
            maxLen={LIMITS.bullet}
          />
        </Field>
        <Field label="Quando chamar um humano">
          <AgentBulletList
            value={cfg.escalateWhen}
            onChange={(v) => patch({ escalateWhen: v })}
            onDraftChange={(v) => onDraft("escalateWhen", v)}
            placeholder="Ex.: quando pedirem orçamento fechado"
            maxLen={LIMITS.bullet}
          />
        </Field>
        <Field label="O que avisar ao passar para o time">
          <Input
            value={cfg.handoffNotice}
            onChange={(e) =>
              patch({
                handoffNotice: e.target.value.slice(0, LIMITS.handoffNotice),
              })
            }
            placeholder={DEFAULT_HANDOFF_NOTICE}
          />
          <Hint>
            É a base da frase, não a frase pronta: o agente adapta ao que a
            pessoa acabou de pedir (por exemplo &quot;vou verificar se tem
            horário pra hoje&quot;). Em branco, ele usa a frase acima.
          </Hint>
        </Field>
        <label className="flex cursor-pointer items-center gap-2 text-apoio">
          <Checkbox
            checked={cfg.neverAdmitAi}
            onCheckedChange={(v) => patch({ neverAdmitAi: v === true })}
          />
          Nunca admitir que é uma IA
        </label>
      </div>
    </SubBloco>
  );
}
