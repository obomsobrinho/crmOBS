import ListaCentral from "@/features/central/components/ListaCentral";
import { adminDaPagina, paginaDeClientes, totalDeClientes } from "@/lib/admin";
import { ehFiltroDeSituacao } from "@/lib/admin-alertas";
import { PAGINA_EMPRESAS } from "@/lib/admin-empresas";
import { AGENT_MODEL } from "@/lib/agent";
import { cotacaoPtax } from "@/lib/cambio-servidor";
import { agoraMs } from "@/lib/periodo";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";
export const metadata = { title: "Clientes", robots: { index: false } };

// CLIENTES (docs/plano-central-clientes.md): a central do dono do produto, com as
// empresas que usam o CRM. Só o dono do produto (`ADMIN_USER_IDS`). Quem não é
// admin NÃO recebe 404 (revelaria o caminho): `adminDaPagina` o redireciona para
// `/contatos`, onde essa lista morava. Cada rota `/api/admin` confere de novo.
//
// A central continua lendo a primeira página no servidor (D16, passo 5 de
// docs/plano-dados-e-estado.md): a do recorte da URL (`?q=`, `?situacao=`, `?pagina=`), que a tela
// põe no cache como dado fresco só para essa chave.
export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; situacao?: string | string[]; pagina?: string | string[] }>;
}) {
  await adminDaPagina();

  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const situacao = ehFiltroDeSituacao(sp.situacao) ? sp.situacao : null;
  const n = Number(sp.pagina ?? 1);
  const pagina = Number.isInteger(n) && n > 1 ? Math.min(n, 100_000) : 1;
  const svc = createServiceClient();
  const agora = agoraMs();
  // A cotação do dólar segue como promessa (a lista não espera por ela): ver `useCambio`.
  const cambio = cotacaoPtax(agora);
  const busca = q.trim();
  // A failed read hands nothing to the screen, which reads again from the browser.
  const primeira = await Promise.all([
    paginaDeClientes(svc, { agora, busca, depois: null, pular: (pagina - 1) * PAGINA_EMPRESAS, modelo: AGENT_MODEL, situacao }),
    totalDeClientes(svc, { busca, situacao }),
  ]).then(
    ([itens, total]) => ({ params: { busca, situacao }, pagina, itens, total }),
    (e) => {
      console.error("clientes, primeira página:", e);
      return null;
    }
  );

  return <ListaCentral inicial={primeira} cambio={cambio} />;
}
