"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, QrCode } from "lucide-react";
import { FORMAS_DE_PAGAMENTO, ROTULO_DA_FORMA, type FormaDePagamento, type PlanKey } from "@/lib/billing";
import { dataLongaDoDia } from "@/lib/fuso";
import { mascaraCpfCnpj } from "@/lib/format";
import { resumoDoPlano } from "@/lib/planos-na-tela";
import { digitosDoDocumento, documentoCompleto } from "@/lib/billing-respostas";
import type { FonteDaCobranca } from "@/lib/cobranca-fonte";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// O segundo passo de assinar (no modal de cobrança e no Perfil): Pix ou cartão, o
// documento que o gateway exige e o e-mail de cobrança. Sem boleto (decisão do dono,
// 02/12/2026): a assinatura nasce com a forma escolhida aqui. O cartão é digitado na
// página do Asaas, nunca aqui. Quem já é pagador no Asaas (cancelou e voltou) não digita
// o documento de novo.

const APOIO_DA_FORMA: Record<FormaDePagamento, string> = {
  PIX: "QR e copia e cola na fatura",
  CREDIT_CARD: "Cobrado todo mês no cartão",
};

// A linha antes do botão (CDC art. 6, III; auditoria LGPD e consumidor de 04/12/2026,
// item 6): preço por mês, renovação automática, cartão cobrado sozinho, onde cancelar.
// Curta, no jeito do mercado (Kommo e RD Station: "cancele a qualquer momento, sem multa").
function avisoDeRenovacao(preco: number, forma: FormaDePagamento): string {
  const como =
    forma === "CREDIT_CARD"
      ? "a cobrança cai sozinha no cartão"
      : "a cada mês sai uma fatura nova para pagar no Pix";
  return `R$ ${preco} por mês, renovado automaticamente todo mês: ${como}. Sem fidelidade: cancele quando quiser em Perfil, Plano e pagamento, sem multa.`;
}

export default function FormularioDeAssinatura({
  plano,
  fonte,
  nomePadrao,
  emailPadrao,
  temPagador,
}: {
  plano: PlanKey;
  fonte: FonteDaCobranca;
  nomePadrao: string;
  emailPadrao: string;
  /** Já existe pagador no Asaas: documento e e-mail não são pedidos de novo. */
  temPagador: boolean;
}) {
  const router = useRouter();
  const p = resumoDoPlano(plano);
  const [forma, setForma] = useState<FormaDePagamento>("PIX");
  const [doc, setDoc] = useState("");
  const [email, setEmail] = useState(emailPadrao);
  const [tocouDoc, setTocouDoc] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pronto, setPronto] = useState<string | null>(null);

  const digitos = digitosDoDocumento(doc);
  const docOk = documentoCompleto(digitos);
  const podeEnviar = temPagador || (docOk && email.trim() !== "");

  async function assinar() {
    setErro(null);
    setEnviando(true);
    try {
      const r = await fonte.assinar({ plan: plano, forma, cpfCnpj: digitos, email: email.trim(), name: nomePadrao });
      if (r.pagarAgora && r.invoiceUrl) {
        // Sai do app para a fatura do Asaas, já na forma escolhida.
        window.location.href = r.invoiceUrl;
        return;
      }
      setPronto(r.vencimento);
      // eslint-disable-next-line no-restricted-syntax -- assinar muda o estado da CONTA (plano, cobrança), que a tela inteira lê no servidor (getMyClient): o mesmo caso de login e troca de conta
      router.refresh();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "não foi possível continuar.");
    }
    setEnviando(false);
  }

  if (pronto !== null) {
    return (
      <div role="status" data-slot="assinatura-feita" className="space-y-1">
        <p className="text-apoio font-semibold">Assinatura do plano {p.nome} feita.</p>
        <p className="text-apoio text-ink-2">
          {pronto
            ? `A primeira cobrança, de R$ ${p.preco}, vence em ${dataLongaDoDia(pronto)}. Nada é cobrado antes disso.`
            : "A fatura aparece no histórico de pagamentos."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-slot="formulario-assinatura">
      <div>
        <p id="forma-rotulo" className="mb-2 text-apoio font-medium">
          Forma de pagamento
        </p>
        <div role="group" aria-labelledby="forma-rotulo" className="grid gap-2 sm:grid-cols-2">
          {FORMAS_DE_PAGAMENTO.map((f) => (
            <Button
              key={f}
              type="button"
              variant="alternavel"
              size="linha-alta"
              aria-pressed={forma === f}
              onClick={() => setForma(f)}
              data-slot="forma-de-pagamento"
            >
              <span className="flex items-center gap-2 text-apoio font-semibold">
                {f === "PIX" ? <QrCode size={16} /> : <CreditCard size={16} />}
                {ROTULO_DA_FORMA[f]}
              </span>
              <span className="text-legenda font-normal text-ink-2">{APOIO_DA_FORMA[f]}</span>
            </Button>
          ))}
        </div>
      </div>

      {!temPagador && (
        <>
          <div className="space-y-1.5">
            <label htmlFor="doc" className="text-apoio font-medium">
              CPF ou CNPJ de quem paga
            </label>
            <Input
              id="doc"
              inputMode="numeric"
              autoComplete="off"
              value={doc}
              aria-invalid={tocouDoc && !docOk}
              aria-describedby="doc-apoio"
              onBlur={() => setTocouDoc(true)}
              onChange={(e) => setDoc(mascaraCpfCnpj(e.target.value))}
            />
            <p id="doc-apoio" className={tocouDoc && !docOk ? "text-legenda text-danger-ink" : "text-legenda text-ink-2"}>
              {tocouDoc && !docOk
                ? "CPF ou CNPJ incompleto."
                : "Exigido para emitir a cobrança. Fica só com o meio de pagamento."}
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="email-cobranca" className="text-apoio font-medium">
              E-mail de cobrança
            </label>
            <Input
              id="email-cobranca"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <p className="text-legenda text-ink-2">
              Vai no cadastro de quem paga. Pode ser diferente do seu login. Faturas e recibos ficam no histórico de
              pagamentos, aqui no Perfil.
            </p>
          </div>
        </>
      )}

      {erro && <p className="text-apoio text-danger-ink">{erro}</p>}

      <p data-slot="aviso-de-renovacao" className="text-legenda text-ink-2">
        {avisoDeRenovacao(p.preco, forma)}
      </p>

      <Button
        size="field"
        onClick={assinar}
        carregando={enviando}
        disabled={!podeEnviar}
        className="w-full justify-center max-md:h-11"
      >
        {enviando ? "Aguarde…" : `Assinar o ${p.nome}, R$ ${p.preco} por mês`}
      </Button>
      <p className="text-center text-legenda text-ink-2">
        {forma === "PIX" ? "Você paga pelo Pix na fatura." : "Você digita o cartão na página segura do meio de pagamento."}
      </p>
    </div>
  );
}
