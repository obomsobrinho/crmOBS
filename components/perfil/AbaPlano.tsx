"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ExternalLink } from "lucide-react";
import {
  FORMAS_DE_PAGAMENTO,
  PLAN_ORDER,
  ROTULO_DA_FORMA,
  billableSeats,
  planFor,
  seatState,
  type FormaDePagamento,
  type PlanKey,
} from "@/lib/billing";
import type { ResumoDaCobranca } from "@/lib/billing-respostas";
import type { FonteDaCobranca } from "@/lib/cobranca-fonte";
import { BRAND } from "@/lib/brand";
import { dataLongaDoDia, dataLongaSP, diaMes } from "@/lib/fuso";
import { mascaraCpfCnpj, plural, reais } from "@/lib/format";
import { EM_TODOS_OS_PLANOS, LINHA_DO_ATENDENTE_EXTRA, oQueMudaNaTroca, resumoDoPlano } from "@/lib/planos-na-tela";
import { useCarga } from "@/lib/use-carga";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ErroDoBloco } from "@/components/ui/erro-do-bloco";
import { Input } from "@/components/ui/input";
import { AreaRolavel } from "@/components/ui/dissolver-rolagem";
import { Medidor } from "@/components/ui/medidor";
import FormularioDeAssinatura from "./FormularioDeAssinatura";
import HistoricoDePagamentos from "./HistoricoDePagamentos";
import CancelarAssinatura from "./CancelarAssinatura";
import type { DadosDoPerfil } from "./tipos";

// A aba "Plano e pagamento" do Perfil (só o dono). De cima para baixo, o que pede ação
// no alto e cancelar no fim: situação, uso do plano, planos, dados de pagamento,
// histórico, cancelar. O estado da conta vem de `accessState().kind` (sessão); o que só o
// Asaas sabe (próxima cobrança, forma, quem paga, fatura) é lido quando a aba abre.

function SecaoTitulo({ titulo, apoio }: { titulo: string; apoio?: string }) {
  return (
    <div className="mb-2">
      <h2 className="text-cartao">{titulo}</h2>
      {apoio && <p className="text-apoio text-ink-2">{apoio}</p>}
    </div>
  );
}

function PagarFatura({ fonte, valor }: { fonte: FonteDaCobranca; valor: number | null }) {
  const [indo, setIndo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function pagar() {
    setErro(null);
    setIndo(true);
    try {
      window.location.href = await fonte.fatura();
      return;
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não foi possível abrir a fatura.");
    }
    setIndo(false);
  }
  return (
    <div className="space-y-1">
      <Button size="field" onClick={pagar} carregando={indo} data-slot="pagar-fatura">
        <ExternalLink size={15} />
        {indo ? "Aguarde…" : valor !== null ? `Pagar ${reais(valor)} agora` : "Pagar a fatura em aberto"}
      </Button>
      {erro && <p className="text-legenda text-danger-ink">{erro}</p>}
    </div>
  );
}

export default function AbaPlano({ dados, fonte }: { dados: DadosDoPerfil; fonte: FonteDaCobranca }) {
  const router = useRouter();
  const { dados: resumo, erro, tentarDeNovo } = useCarga(fonte.resumo);
  const { access, plano: chavePlano, trialEndsAt, graceUntil } = dados.conta;
  const plano = planFor(chavePlano);
  const kind = access.kind;
  const assinatura = resumo?.assinatura ?? null;
  const fatura = resumo?.fatura ?? null;

  const [assinarPlano, setAssinarPlano] = useState<PlanKey | null>(null);
  const [trocarPara, setTrocarPara] = useState<PlanKey | null>(null);
  const [trocando, setTrocando] = useState(false);
  const [erroTroca, setErroTroca] = useState<string | null>(null);

  async function confirmarTroca() {
    if (!trocarPara) return;
    setErroTroca(null);
    setTrocando(true);
    try {
      await fonte.trocarPlano(trocarPara);
      setTrocarPara(null);
      // eslint-disable-next-line no-restricted-syntax -- trocar de plano muda o estado da CONTA (plano, atendentes, teto de IA), que a tela inteira lê no servidor: o mesmo caso de login e troca de conta
      router.refresh();
    } catch (e) {
      setErroTroca(e instanceof Error ? e.message : "não foi possível trocar o plano.");
    }
    setTrocando(false);
  }

  if (kind === "vitalicio") {
    return (
      <Card variant="secao" data-slot="plano-situacao">
        <Badge variant="estado-bom">Vitalício</Badge>
        <p className="mt-2 text-cartao">Acesso completo, sem cobrança</p>
        <p className="text-apoio text-ink-2">Esta conta não tem plano nem fatura.</p>
      </Card>
    );
  }

  const assentos = seatState(plano, billableSeats(dados.empresa.membros));
  const sugerido: PlanKey =
    dados.planoSugerido ??
    (chavePlano ? (PLAN_ORDER[PLAN_ORDER.indexOf(chavePlano) + 1] ?? chavePlano) : "profissional");

  return (
    <div className="space-y-6" data-slot="aba-plano">
      {/* 1. Situação */}
      <Card variant="secao" data-slot="plano-situacao" data-kind={kind} className="flex flex-wrap items-start justify-between gap-4">
        <Situacao
          kind={kind}
          plano={plano}
          trialEndsAt={trialEndsAt}
          trialDaysLeft={access.trialDaysLeft}
          graceUntil={graceUntil}
          resumo={resumo}
          blockedMessage={access.message}
        />
        <div className="flex flex-col items-stretch gap-2">
          {fatura && <PagarFatura fonte={fonte} valor={fatura.valor} />}
          {kind === "bloqueado" && (
            <Button asChild variant="outline" size="field">
              <a href={BRAND.whatsappAjuda} target="_blank" rel="noreferrer">
                Falar com a gente
              </a>
            </Button>
          )}
          {kind !== "bloqueado" && !fatura && (
            <Button asChild variant={assinatura ? "outline" : "brand"} size="field">
              <a href="#planos">{assinatura ? "Trocar de plano" : kind === "cancelado_no_periodo" ? "Reativar assinatura" : "Escolher plano"}</a>
            </Button>
          )}
        </div>
      </Card>

      {erro && <ErroDoBloco frase="Não conseguimos ler a cobrança agora." aoTentar={tentarDeNovo} />}

      {/* 2. Uso do plano */}
      <section>
        <SecaoTitulo titulo="Uso do plano" />
        <div className="grid gap-3 md:grid-cols-2">
          <Card variant="secao" data-slot="uso-atendentes">
            <p className="text-rotulo uppercase text-ink-2">Atendentes</p>
            <p className="mt-1 text-apoio">
              <span className="text-titulo font-semibold tabular-nums">{assentos.used}</span>{" "}
              {assentos.included === null
                ? `além de você, sem limite no teste`
                : `de ${assentos.included} além de você`}
            </p>
            {assentos.included !== null && (
              <Medidor
                className="mt-2"
                valor={assentos.included > 0 ? (assentos.used / assentos.included) * 100 : 100}
                tom={assentos.withinPlan ? "marca" : "aviso"}
                rotulo="Atendentes do plano"
              />
            )}
            <Button asChild variant="link" size="link" className="mt-2">
              <Link href="/equipe">Ver equipe</Link>
            </Button>
          </Card>
          <Card variant="secao" data-slot="uso-ia">
            <p className="text-rotulo uppercase text-ink-2">IA do mês</p>
            {dados.iaPercentual === null ? (
              <p className="mt-1 text-apoio text-ink-2">Não conseguimos ler o uso agora.</p>
            ) : (
              <>
                <p className="mt-1 text-apoio">
                  <span className="text-titulo font-semibold tabular-nums">{Math.round(dados.iaPercentual)}%</span>{" "}
                  do limite usado
                </p>
                <Medidor
                  className="mt-2"
                  valor={dados.iaPercentual}
                  tom={dados.iaPercentual >= 100 ? "perigo" : dados.iaPercentual >= 80 ? "aviso" : "marca"}
                  rotulo="Uso de IA do mês"
                />
              </>
            )}
            <p className="mt-2 text-legenda text-ink-2">
              Renova no dia 1º. Se acabar antes, a IA para e o time segue atendendo.
            </p>
          </Card>
        </div>
      </section>

      {/* 3. Planos */}
      {kind !== "bloqueado" && (
        <section id="planos" className="scroll-mt-4">
          <SecaoTitulo titulo="Planos" apoio="A diferença entre eles é o tamanho da equipe e o uso de IA do mês." />
          <div className="grid gap-3 lg:grid-cols-3" data-slot="planos">
            {PLAN_ORDER.map((k) => {
              const p = resumoDoPlano(k);
              const atual = !!assinatura && chavePlano === k;
              return (
                <Card
                  key={k}
                  variant="secao"
                  data-slot="cartao-plano"
                  data-plano={k}
                  className={atual ? "flex flex-col border-brand-line bg-brand-surface" : "flex flex-col"}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-cartao">{p.nome}</h3>
                    {atual && <Badge variant="sugestao">Seu plano</Badge>}
                  </div>
                  <p className="mt-2">
                    <span className="text-pagina tabular-nums">R$ {p.preco}</span>{" "}
                    <span className="text-apoio text-ink-2">por mês</span>
                  </p>
                  <ul className="mt-3 flex-1 space-y-2">
                    {p.itens.map((item) => (
                      <li key={item} className="flex gap-2 text-apoio">
                        <Check size={15} className="mt-0.5 shrink-0 text-brand-ink" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <Button
                    className="mt-4 w-full justify-center"
                    size="field"
                    variant={!atual && k === sugerido ? "brand" : "outline"}
                    disabled={atual || resumo === null}
                    onClick={() => (assinatura ? setTrocarPara(k) : setAssinarPlano(k))}
                  >
                    {atual ? "Seu plano" : assinatura ? `Mudar para ${p.nome}` : `Assinar ${p.nome}`}
                  </Button>
                </Card>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-bloco px-4 py-3 text-apoio">
            <span className="font-semibold">Em todos os planos:</span>
            {EM_TODOS_OS_PLANOS.map((t) => (
              <span key={t} className="flex items-center gap-1.5 text-ink-2">
                <Check size={14} className="text-brand-ink" />
                {t}
              </span>
            ))}
          </div>
          <p className="mt-2 text-legenda text-ink-2">{LINHA_DO_ATENDENTE_EXTRA}</p>
        </section>
      )}

      {/* 4. Dados de pagamento: só depois de existir pagador no gateway. */}
      {resumo?.pagador && <DadosDePagamento resumo={resumo} fonte={fonte} />}

      {/* 5. Histórico */}
      <section>
        <SecaoTitulo titulo="Histórico de pagamentos" />
        <Card variant="secao" className="p-0">
          <HistoricoDePagamentos fonte={fonte} />
        </Card>
      </section>

      {/* 6. Cancelar */}
      {assinatura && (
        <CancelarAssinatura
          fonte={fonte}
          frasesAcumuladas={dados.frasesAcumuladas}
          ate={kind === "ativo" ? assinatura.proximoVencimento : null}
        />
      )}

      <Dialog open={assinarPlano !== null} onOpenChange={(v) => !v && setAssinarPlano(null)}>
        <DialogContent tamanho="gestao">
          <div className="space-y-1 p-5 pb-3">
          <DialogTitle>Assinar o plano {assinarPlano ? resumoDoPlano(assinarPlano).nome : ""}</DialogTitle>
          <DialogDescription>
            {kind === "em_teste" && trialEndsAt
              ? `A primeira cobrança vence no dia em que o teste acaba, ${dataLongaSP(trialEndsAt)}.`
              : kind === "cancelado_no_periodo" && graceUntil
                ? `A primeira cobrança vence quando acaba o período já pago, ${dataLongaSP(graceUntil)}.`
                : "A primeira cobrança vence hoje."}
          </DialogDescription>
          </div>
          <AreaRolavel className="min-h-0 flex-1 px-5 pb-5">
          {assinarPlano && (
            <FormularioDeAssinatura
              plano={assinarPlano}
              fonte={fonte}
              nomePadrao={dados.empresa.nome}
              emailPadrao={dados.pessoa.email}
              temPagador={!!resumo?.pagador}
            />
          )}
          </AreaRolavel>
        </DialogContent>
      </Dialog>

      <Dialog open={trocarPara !== null} onOpenChange={(v) => !v && setTrocarPara(null)}>
        <DialogContent className="max-w-md space-y-3">
          <DialogTitle>Mudar para o {trocarPara ? resumoDoPlano(trocarPara).nome : ""}?</DialogTitle>
          <DialogDescription asChild>
            <ul className="space-y-2">
              {trocarPara && oQueMudaNaTroca(chavePlano, trocarPara).map((l) => <li key={l}>{l}</li>)}
            </ul>
          </DialogDescription>
          {erroTroca && <p className="text-apoio text-danger-ink">{erroTroca}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="field" onClick={() => setTrocarPara(null)}>
              Voltar
            </Button>
            <Button size="field" onClick={confirmarTroca} carregando={trocando}>
              {trocando ? "Aguarde…" : "Confirmar a troca"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Situacao({
  kind,
  plano,
  trialEndsAt,
  trialDaysLeft,
  graceUntil,
  resumo,
  blockedMessage,
}: {
  kind: string;
  plano: ReturnType<typeof planFor>;
  trialEndsAt: string | null;
  trialDaysLeft: number | null;
  graceUntil: string | null;
  resumo: ResumoDaCobranca | null;
  blockedMessage: string | null;
}) {
  const a = resumo?.assinatura ?? null;
  const f = resumo?.fatura ?? null;
  const forma = a?.forma ? ROTULO_DA_FORMA[a.forma] : null;

  const linhas: { rotulo: string; valor: string }[] = [];
  if (a) {
    linhas.push({ rotulo: "Próxima cobrança", valor: `${dataLongaDoDia(a.proximoVencimento)}, ${reais(a.valor)}` });
    if (forma) linhas.push({ rotulo: "Forma", valor: forma });
  }

  let selo: { texto: string; tom: "estado-bom" | "estado-aviso" | "estado-perigo" | "estado-neutro" | "sugestao" };
  let titulo: string;
  let apoio: string | null = null;

  switch (kind) {
    case "em_teste": {
      const dias = trialDaysLeft;
      selo = { texto: "Teste grátis", tom: "sugestao" };
      titulo = dias !== null ? `Faltam ${dias} ${plural(dias, "dia", "dias")} de teste` : "Teste grátis";
      apoio = a
        ? `Plano ${plano?.name ?? ""} assinado. A primeira cobrança vence no fim do teste${trialEndsAt ? `, ${dataLongaSP(trialEndsAt)}` : ""}.`
        : `Vai até ${trialEndsAt ? dataLongaSP(trialEndsAt) : "o fim do teste"}. Nada é cobrado antes de você escolher um plano.`;
      break;
    }
    case "teste_encerrado":
      selo = { texto: "Teste encerrado", tom: "estado-perigo" };
      titulo = "Seu teste grátis terminou";
      apoio = f
        ? `A fatura de ${reais(f.valor)} vence em ${diaMes(f.vencimento)}. Quando o pagamento cair, tudo volta sozinho.`
        : "Escolha um plano para a IA voltar a responder. Tudo o que você configurou está guardado.";
      break;
    case "carencia":
    case "atrasado_bloqueado":
      selo = { texto: "Pagamento em atraso", tom: kind === "carencia" ? "estado-aviso" : "estado-perigo" };
      titulo = plano ? `Plano ${plano.name}` : "Pagamento em atraso";
      apoio = f
        ? `A fatura de ${reais(f.valor)} venceu em ${diaMes(f.vencimento)}. Quando o pagamento cair, tudo volta sozinho.`
        : blockedMessage;
      break;
    case "cancelado_no_periodo":
      selo = { texto: "Cancelada", tom: "estado-aviso" };
      titulo = plano ? `Plano ${plano.name}, cancelado` : "Assinatura cancelada";
      apoio = graceUntil
        ? `O acesso continua até ${dataLongaSP(graceUntil)}, o fim do período já pago. Para continuar depois, reative escolhendo um plano: a primeira cobrança vence nesse dia.`
        : null;
      break;
    case "cancelado":
      selo = { texto: "Cancelada", tom: "estado-perigo" };
      titulo = "Assinatura cancelada";
      apoio = "Escolha um plano para a IA voltar a responder. Tudo o que você configurou está guardado.";
      break;
    case "bloqueado":
      selo = { texto: "Bloqueada", tom: "estado-perigo" };
      titulo = "Conta bloqueada pela equipe";
      apoio = "A conta está em modo leitura. Nada foi apagado. Fale com a gente para entender e liberar.";
      break;
    case "ativo":
      selo = { texto: "Em dia", tom: "estado-bom" };
      titulo = plano ? `Plano ${plano.name}` : "Assinatura em dia";
      break;
    default:
      selo = { texto: "Sem plano", tom: "estado-neutro" };
      titulo = plano ? `Plano ${plano.name}` : "Nenhum plano escolhido";
  }

  return (
    <div className="min-w-0 flex-1">
      <Badge variant={selo.tom}>{selo.texto}</Badge>
      <p className="mt-2 text-cartao" data-slot="plano-situacao-titulo">
        {titulo}
      </p>
      {kind === "ativo" && plano && (
        <p className="mt-1">
          <span className="text-pagina tabular-nums">R$ {plano.priceBRL}</span>{" "}
          <span className="text-apoio text-ink-2">por mês</span>
        </p>
      )}
      {apoio && <p className="mt-1 max-w-prose text-apoio text-ink-2">{apoio}</p>}
      {linhas.length > 0 && (
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
          {linhas.map((l) => (
            <div key={l.rotulo}>
              <dt className="text-legenda text-ink-2">{l.rotulo}</dt>
              <dd className="text-apoio font-semibold">{l.valor}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function DadosDePagamento({ resumo, fonte }: { resumo: ResumoDaCobranca; fonte: FonteDaCobranca }) {
  const router = useRouter();
  const formaAtual = resumo.assinatura?.forma ?? null;
  const [forma, setForma] = useState<FormaDePagamento | null>(formaAtual);
  const [nome, setNome] = useState(resumo.pagador?.nome ?? "");
  const [email, setEmail] = useState(resumo.pagador?.email ?? "");
  const [doc, setDoc] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);

  const digitos = doc.replace(/\D/g, "");
  const docIncompleto = digitos.length > 0 && digitos.length !== 11 && digitos.length !== 14;
  const mudou: { forma?: FormaDePagamento; name?: string; email?: string; cpfCnpj?: string } = {};
  if (forma && forma !== formaAtual) mudou.forma = forma;
  if (nome.trim() && nome.trim() !== resumo.pagador?.nome) mudou.name = nome.trim();
  if (email.trim() && email.trim() !== (resumo.pagador?.email ?? "")) mudou.email = email.trim();
  if (digitos.length === 11 || digitos.length === 14) mudou.cpfCnpj = digitos;
  const temMudanca = Object.keys(mudou).length > 0;

  async function salvar() {
    setErro(null);
    setSalvo(false);
    setSalvando(true);
    try {
      await fonte.salvarDados(mudou);
      setSalvo(true);
      setDoc("");
      // eslint-disable-next-line no-restricted-syntax -- a forma e o pagador moram no gateway e a aba os relê do servidor: o mesmo caso de uma mudança de estado da CONTA
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não foi possível salvar.");
    }
    setSalvando(false);
  }

  return (
    <section data-slot="dados-pagamento">
      <SecaoTitulo titulo="Dados de pagamento" apoio="Para onde vai a fatura e em nome de quem ela sai." />
      <Card variant="secao" className="space-y-4">
        {resumo.assinatura && (
          <div>
            <p id="forma-atual" className="mb-2 text-apoio font-medium">
              Forma de pagamento
            </p>
            <div role="group" aria-labelledby="forma-atual" className="grid gap-2 sm:grid-cols-2">
              {FORMAS_DE_PAGAMENTO.map((f) => (
                <Button key={f} type="button" variant="alternavel" size="field" aria-pressed={forma === f} onClick={() => setForma(f)}>
                  {ROTULO_DA_FORMA[f]}
                </Button>
              ))}
            </div>
            <p className="mt-1 text-legenda text-ink-2">Vale também para a fatura que já está em aberto.</p>
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="pagador-nome" className="text-apoio font-medium">
              Nome ou razão social
            </label>
            <Input id="pagador-nome" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pagador-doc" className="text-apoio font-medium">
              CPF ou CNPJ
            </label>
            <Input
              id="pagador-doc"
              inputMode="numeric"
              autoComplete="off"
              placeholder={resumo.pagador?.documento ?? ""}
              value={doc}
              aria-invalid={docIncompleto}
              onChange={(e) => setDoc(mascaraCpfCnpj(e.target.value))}
            />
            <p className={docIncompleto ? "text-legenda text-danger-ink" : "text-legenda text-ink-2"}>
              {docIncompleto
                ? "CPF ou CNPJ incompleto."
                : `Digite só para trocar. Vai para a emissão da cobrança; o ${BRAND.name} não guarda.`}
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pagador-email" className="text-apoio font-medium">
              E-mail de cobrança
            </label>
            <Input id="pagador-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <p className="text-legenda text-ink-2">Recebe a fatura e os recibos. Pode ser diferente do seu login.</p>
          </div>
        </div>
        {erro && <p className="text-apoio text-danger-ink">{erro}</p>}
        {salvo && !temMudanca && (
          <p role="status" className="text-apoio text-human-ink">
            Dados de pagamento salvos.
          </p>
        )}
        <div className="flex justify-end border-t border-line pt-3">
          <Button size="field" onClick={salvar} carregando={salvando} disabled={!temMudanca || docIncompleto}>
            {salvando ? "Salvando…" : "Salvar dados de pagamento"}
          </Button>
        </div>
      </Card>
    </section>
  );
}
