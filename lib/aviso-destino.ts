import { variantesDoCelular } from "@/lib/telefone-br";
import { jidDoNumero } from "@/lib/avisos";

// Descobre o JID que EXISTE no WhatsApp para um celular digitado (07/12/2026).
// O destino dos avisos grava o que a Evolution devolve, nunca a grafia digitada:
// a conta pode estar registrada com ou sem o nono dígito.

export type DestinoResolvido =
  | { tipo: "achou"; jid: string }
  | { tipo: "nao_tem" }
  | { tipo: "indisponivel" };

type Conferir = (digitos: string) => Promise<{ existe: boolean; jid: string | null } | null>;

/** Pura: a consulta à Evolution (`numeroNoWhatsApp`) entra por parâmetro. */
export async function resolverDestino(
  digitos: string,
  conferir: Conferir
): Promise<DestinoResolvido> {
  let semResposta = false;
  for (const grafia of variantesDoCelular(digitos)) {
    const r = await conferir(grafia);
    if (!r) {
      semResposta = true;
      continue;
    }
    if (r.existe) return { tipo: "achou", jid: r.jid ?? jidDoNumero(grafia) };
  }
  // Uma grafia sem resposta e a outra sem WhatsApp: não dá para afirmar que o
  // número não existe. Recusa como indisponível, nunca grava no escuro.
  return semResposta ? { tipo: "indisponivel" } : { tipo: "nao_tem" };
}

