import MolduraDeCarregamento from "@/components/MolduraDeCarregamento";

// Moldura do Painel no clique (passo 0 de docs/plano-dados-e-estado.md). Sem
// cartão em volta, como a página, e sem título: a saudação leva o nome da conta.
export default function Loading() {
  return <MolduraDeCarregamento corpo="painel" cabecalho="solto" cartao={false} />;
}
