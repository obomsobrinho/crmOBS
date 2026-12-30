"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useQueryStates } from "nuqs";
import { ArrowRight, ExternalLink, MessagesSquare, Sparkles, TriangleAlert, X } from "lucide-react";
import AvatarContato from "@/components/AvatarContato";
import ContactArquivos from "@/components/ContactArquivos";
import ContactFields from "@/components/ContactFields";
import ContactNotes from "@/components/ContactNotes";
import ContactTags from "@/components/ContactTags";
import PrimeiraMensagemDialog from "@/components/PrimeiraMensagemDialog";
import { Button } from "@/components/ui/button";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import AmbienteDaFicha, { type PreviaDoBloco } from "@/features/financeiro/components/AmbienteDaFicha";
import { FaixaDeErro } from "@/features/financeiro/components/contexto";
import { ParaResolver, PontoDeAtraso, ProximoHorario, ResumoDoFinanceiro } from "@/features/financeiro/components/FichaResumo";
import FinanceiroDaFicha, { PARTES_DO_FINANCEIRO, type NovaNoLugar, type Pagando, type ParteDoFinanceiro } from "@/features/financeiro/components/FinanceiroDaFicha";
import LinhaDoTempo from "@/features/financeiro/components/LinhaDoTempo";
import type { InicioDaCobranca } from "@/features/financeiro/components/NovaCobranca";
import { useTrocaDeFormulario } from "@/features/financeiro/components/pecas";
import { preenchidos } from "@/lib/clientes";
import { diaMesLimpoSP } from "@/lib/fuso";
import { numeroBR, phoneDigits, plural, prettyPhone } from "@/lib/format";
import { parametroDeAba } from "@/lib/url";
import { useNomeDoContato } from "@/lib/use-nome-contato";
import { cn } from "@/lib/utils";
import { fonteMemoriaDoNavegador } from "../api/navegador";
import type { FonteMemoria } from "../api/memoria";
import { useMemoriaDoContato } from "../hooks/useContatos";
import Memoria from "./Memoria";

const ABAS = ["resumo", "financeiro", "dados", "memoria", "historico"] as const;
type Aba = (typeof ABAS)[number];
const ROTULO: Record<Aba, string> = { resumo: "Resumo", financeiro: "Financeiro", dados: "Dados", memoria: "Memória", historico: "Histórico" };

type Campos = React.ComponentProps<typeof ContactFields>;

interface Props {
  contatoId: number;
  clientId: string;
  phone: string;
  name: string | null;
  /** The name without the nickname, for when the nickname is deleted (R-15). */
  nomeBase?: string | null;
  fotoPath?: string | null;
  firstMessageAt: string | null;
  messageCount: number;
  members: React.ComponentProps<typeof ContactNotes>["members"];
  myUserId: string;
  conversationId: number | null;
  /** The last summary of the AI (`conversation_qualifications.summary`). */
  entendimento: string | null;
  /** Cold contact (60+ days with no message, `lib/clientes.ts`). */
  diasSemContato: number | null;
  editableName: string | null;
  customFields: Campos["initialCustomFields"];
  email: string | null;
  birthDate: string | null;
  dono: boolean;
  /** A blocked company (read-only mode) sends nothing. */
  podeEnviar: boolean;
  /** Where the X goes: the list, on the page and filter it was. */
  fechar: string;
  /** Owner only: "Apagar este contato". */
  apagar?: React.ReactNode;
  /** `/design` only. */
  simular?: boolean;
  previa?: PreviaDoBloco;
  memoria?: FonteMemoria;
  arquivos?: React.ComponentProps<typeof ContactArquivos>["preview"];
}

/**
 * THE CONTACT CARD OF CONTATOS, in tabs (owner, 30/12/2026, docs/plano-financeiro-tabelas.md, 15): "Resumo"
 * says what waits for a person, the other tabs hold what used to be one long column. The conversation
 * keeps the stacked card (`components/FichaContato.tsx`) with the same blocks.
 */
export default function FichaEmAbas(p: Props) {
  return (
    <AmbienteDaFicha preview={p.previa}>
      <Ficha {...p} />
    </AmbienteDaFicha>
  );
}

function Ficha(p: Props) {
  const { phone, clientId, conversationId } = p;
  const nome = useNomeDoContato(phone, p.name, p.nomeBase ?? null) || null;
  const [url, setUrl] = useQueryStates({ aba: parametroDeAba(ABAS), ver: parametroDeAba(PARTES_DO_FINANCEIRO) }, { history: "push" });
  const { aba, ver } = url;
  // A tab stays mounted once seen: what was being typed in it is there on the way back.
  const [vistas, setVistas] = useState<Aba[]>([aba]);
  if (!vistas.includes(aba)) setVistas([...vistas, aba]);
  const corpo = useRef<HTMLDivElement>(null);
  // `ver` stays when only the tab changes: Financeiro is still mounted, with the form that was open in it.
  const ir = (nova: Aba, parte: ParteDoFinanceiro = ver) => {
    void setUrl({ aba: nova === "resumo" ? null : nova, ver: parte === "a_receber" ? null : parte });
    if (corpo.current) corpo.current.scrollTop = 0;
  };

  const [aberta, setAberta] = useState<number | null>(null);
  const [pagando, setPagando] = useState<Pagando | null>(null);
  const [nova, setNova] = useState<NovaNoLugar | null>(null);
  // One money form at a time: opening another asks first when this one has something typed. Who stays goes
  // back to it.
  const { onSujo, seguir, pergunta } = useTrocaDeFormulario(() => ir("financeiro"));
  const lancar = (inicio: InicioDaCobranca) =>
    seguir(() => {
      setPagando(null);
      setNova((n) => ({ inicio, vez: (n?.vez ?? 0) + 1 }));
      ir("financeiro");
    });
  const pagar = (p: Pagando, depois?: () => void) =>
    seguir(() => {
      setNova(null);
      setPagando((x) => ({ ...p, vez: (x?.vez ?? 0) + 1 }));
      depois?.();
    });
  const verParte = (parte: ParteDoFinanceiro) =>
    seguir(() => {
      setNova(null);
      setAberta(null);
      setPagando(null);
      ir("financeiro", parte);
    });

  const memoria = useMemoriaDoContato(p.memoria ?? fonteMemoriaDoNavegador(), clientId, phone);
  const temMemoria = !!memoria.resumo || memoria.pendencias.length > 0 || memoria.memorias.length > 0;
  const nuncaEscreveu = p.messageCount === 0;
  const conversa = `/inbox/${encodeURIComponent(phone)}`;
  const temConversa = !nuncaEscreveu && conversationId != null;
  const n = preenchidos({ nomeCadastrado: !!p.editableName?.trim(), birthDate: p.birthDate, email: p.email }).filter(Boolean).length;
  const notas = <ContactNotes clientId={clientId} foraDaConversa conversationId={conversationId} myUserId={p.myUserId} members={p.members} />;

  const paineis: Record<Aba, React.ReactNode> = {
    resumo: (
      <>
        <OQueAIaEntendeu
          texto={p.entendimento}
          conversa={temConversa ? conversa : null}
          onMemoria={temMemoria ? () => ir("memoria") : undefined}
          primeira={nuncaEscreveu && p.podeEnviar ? <PrimeiraMensagem nome={nome} phone={phone} simular={p.simular} /> : null}
          nuncaEscreveu={nuncaEscreveu}
        />
        <ParaResolver
          phone={phone}
          nome={nome}
          pendencias={memoria.pendencias}
          onReceber={(cobrancaId) => pagar({ cobrancaId }, () => ir("financeiro", "a_receber"))}
          onLancar={lancar}
        />
        <ResumoDoFinanceiro phone={phone} onAbrir={() => (ver === "a_receber" ? ir("financeiro") : verParte("a_receber"))} onNova={() => lancar({})} />
        <ProximoHorario phone={phone} />
        <div className="flex flex-col gap-3">
          {notas}
          {n < 3 && (
            <Button variant="link" size="link" className="self-start max-md:h-11" onClick={() => ir("dados")}>
              Completar dados ({n} de 3)
            </Button>
          )}
        </div>
      </>
    ),
    financeiro: (
      <FinanceiroDaFicha
        phone={phone}
        nome={nome}
        ver={ver}
        setVer={verParte}
        aberta={aberta}
        pagando={pagando}
        setPagando={(p) => (p ? pagar(p) : setPagando(null))}
        nova={nova}
        onNova={() => lancar({})}
        onFecharNova={() => setNova(null)}
        onSujo={onSujo}
      />
    ),
    dados: (
      <>
        <ContactFields
          phone={phone}
          initialDisplayName={p.editableName}
          initialCustomFields={p.customFields}
          initialEmail={p.email}
          initialBirthDate={p.birthDate}
          editable
        />
        {notas}
        <ContactArquivos clientId={clientId} phone={phone} preview={p.arquivos} />
        {p.apagar}
      </>
    ),
    memoria: <Memoria contatoId={p.contatoId} clientId={clientId} phone={phone} dono={p.dono} fonte={p.memoria} />,
    historico: (
      <LinhaDoTempo
        phone={phone}
        nome={nome}
        preview={p.previa}
        onAbrirCobranca={(id) =>
          seguir(() => {
            setNova(null);
            setPagando(null);
            setAberta(id);
            ir("financeiro", "servicos");
          })
        }
      />
    ),
  };

  return (
    <Tabs value={aba} onValueChange={(v) => ir(v as Aba)} className="group/ficha flex min-h-0 flex-1 flex-col" data-abas data-slot="ficha-abas">
      <header className="flex shrink-0 flex-col gap-2.5 px-4 pb-1.5 pt-4">
        <div className="flex items-start gap-3">
          <AvatarContato size="2xl" name={nome} fotoPath={p.fotoPath ?? null} />
          <div className="min-w-0 flex-1">
            <h1 data-slot="painel-nome" title={nome ?? undefined} className="line-clamp-2 break-words text-saudacao text-ink">
              {nome || "Contato sem nome"}
            </h1>
            <a
              data-slot="painel-telefone"
              href={`https://wa.me/${phoneDigits(phone)}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir esta conversa no WhatsApp"
              className="inline-flex max-w-full items-center gap-1.5 text-apoio text-ink-2 underline underline-offset-[3px] hover:text-ink max-md:relative max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-3"
            >
              <span className="truncate">{prettyPhone(phone)}</span>
              <ExternalLink size={13} className="shrink-0" aria-hidden />
            </a>
            <p data-slot="painel-metrica" className="text-legenda text-ink-3" suppressHydrationWarning>
              {p.firstMessageAt ? `Cliente desde ${diaMesLimpoSP(p.firstMessageAt)}, ` : ""}
              {numeroBR(p.messageCount)} {plural(p.messageCount, "mensagem", "mensagens")}
            </p>
            {nuncaEscreveu && (
              <p data-slot="ficha-nunca" className="text-legenda text-ink-3">
                Este número nunca escreveu para você
              </p>
            )}
            {/* Said with no alarm: amber means "someone waits for you", and here nobody does. */}
            {temConversa && p.diasSemContato != null && (
              <p data-slot="ficha-frio" className="text-legenda text-ink-3">
                Última mensagem há {p.diasSemContato} dias
              </p>
            )}
          </div>
          <div className="-mr-1.5 flex shrink-0">
            {aba !== "resumo" && temConversa && (
              <Button asChild variant="ghost" size="icon-control" className="max-md:size-11">
                <Link href={conversa} aria-label="Abrir conversa" title="Abrir conversa">
                  <MessagesSquare size={18} />
                </Link>
              </Button>
            )}
            <Button asChild variant="ghost" size="icon-control" className="max-md:size-11">
              <Link href={p.fechar} aria-label="Fechar ficha" title="Fechar ficha" data-slot="ficha-fechar">
                <X size={18} />
              </Link>
            </Button>
          </div>
        </div>
        <div className={cn((aba !== "resumo" && aba !== "dados") && "hidden")}>
          <ContactTags conversationId={conversationId} clientId={clientId} />
        </div>
      </header>
      <TabsList variant="ficha" aria-label="Partes da ficha">
        {ABAS.map((a) => (
          <TabsTrigger key={a} value={a} variant="ficha">
            {ROTULO[a]}
            {a === "financeiro" && <PontoDeAtraso phone={phone} />}
          </TabsTrigger>
        ))}
      </TabsList>
      <AreaRolavel ref={corpo} className="min-h-0 flex-1">
        <FaixaDeErro className="mx-4 mt-4" />
        {ABAS.map((a) => (
          <TabsContent key={a} value={a} forceMount className="flex flex-col gap-7 p-4 pb-8 focus-visible:outline-none!">
            {(vistas.includes(a) || a === aba) && paineis[a]}
          </TabsContent>
        ))}
      </AreaRolavel>
      {pergunta}
    </Tabs>
  );
}

/** What the AI understood, solid: the sentence whoever opens the card came for. */
function OQueAIaEntendeu({
  texto,
  conversa,
  onMemoria,
  primeira,
  nuncaEscreveu,
}: {
  texto: string | null;
  conversa: string | null;
  onMemoria?: () => void;
  primeira: React.ReactNode;
  nuncaEscreveu: boolean;
}) {
  const rotulo = (
    <span className={cn("flex items-center gap-1.5 text-apoio font-medium", texto ? "ficha-ia-apoio" : "text-brand-ink")}>
      <Sparkles size={15} aria-hidden />O que a IA entendeu
    </span>
  );
  const acoes = (conversa || onMemoria || primeira) && (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      {conversa && (
        <Button asChild variant={texto ? "claro" : "brand"} size="primary" className="max-md:h-11">
          <Link data-slot="ficha-abrir-conversa" href={conversa}>
            <MessagesSquare size={16} />
            Abrir conversa
          </Link>
        </Button>
      )}
      {primeira}
      {onMemoria && (
        <Button variant="nu" size="none" className={cn("min-h-9 gap-1.5 text-apoio font-semibold hover:underline max-md:min-h-11", !texto && "text-brand-ink")} onClick={onMemoria}>
          Ver memória
          <ArrowRight size={15} />
        </Button>
      )}
    </div>
  );
  if (texto) {
    return (
      <section data-slot="ficha-entendimento" className="ficha-ia">
        {rotulo}
        <p className="ficha-ia-frase text-pretty break-words">{texto}</p>
        {acoes}
      </section>
    );
  }
  return (
    <section data-slot="ficha-entendimento" className="flex flex-col gap-3 rounded-xl bg-brand-surface p-4">
      {rotulo}
      <p className="text-corpo text-ink">
        {nuncaEscreveu ? "Ainda não há conversa com esta pessoa." : "Ainda é cedo. A conversa não mostrou o que a pessoa quer."}
      </p>
      {acoes}
    </section>
  );
}

/** Who never wrote is written to through a warning. */
function PrimeiraMensagem({ nome, phone, simular }: { nome: string | null; phone: string; simular?: boolean }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <Button variant="outline" size="primary" className="max-md:h-11" data-slot="ficha-primeira-mensagem" onClick={() => setAberta(true)}>
        <TriangleAlert size={15} className="text-warn-ink" />
        Enviar primeira mensagem
      </Button>
      <PrimeiraMensagemDialog aberto={aberta} onFechar={() => setAberta(false)} nome={nome || prettyPhone(phone)} phone={phone} simular={simular} />
    </>
  );
}
