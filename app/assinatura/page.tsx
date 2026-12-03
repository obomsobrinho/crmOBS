import { redirect } from "next/navigation";

// `/assinatura` deixou de ser tela (decisão do dono, 02/12/2026): pagar, trocar de plano e
// cancelar acontecem na aba "Plano e pagamento" do Perfil. O endereço continua vivo porque
// o site e e-mails antigos linkam para cá: redireciona levando o `?plano=` que
// pré-seleciona o plano. O proxy continua exigindo login (a rota não é pública).
export default async function AssinaturaPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const v = (await searchParams).plano;
  const plano = Array.isArray(v) ? v[0] : v;
  const valido = plano === "essencial" || plano === "profissional" || plano === "avancado";
  redirect(valido ? `/perfil?aba=plano&plano=${plano}` : "/perfil?aba=plano");
}
