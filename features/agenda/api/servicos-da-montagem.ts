import type { FonteFinanceiro } from "@/features/financeiro/api/fonte";
import { comChave } from "@/features/financeiro/components/envio";
import { chaveDoServico } from "@/lib/financeiro";
import { ErroDaApi, FRASE_SEM_RESPOSTA } from "@/lib/query/erro";
import type { Supa } from "@/lib/supabase/tipos";

// The services typed in the montagem, written one by one through the same routes as the Serviços
// page. What is stored is read first, so a second try writes only what is missing, a price is kept,
// and a name that already exists outside the agenda is turned on instead of created again.

/** A line of the montagem's list. `chave` identifies the line, not the write. */
export type ServicoDaMontagem = { id: number | null; chave: string; nome: string; duracao: string };

export type ServicoGravado = { id: number; nome: string; preco: number | null; naAgenda: boolean; duracaoMin: number | null };

/** Every active service of the company (a catalog: a handful of rows). */
export async function lerServicosAtivos(supabase: Supa, clientId: string): Promise<ServicoGravado[]> {
  const { data, error } = await supabase
    .from("agenda_servicos")
    .select("id, nome, preco, na_agenda, duracao_min")
    .eq("client_id", clientId)
    .eq("ativo", true)
    .order("id")
    // eslint-disable-next-line no-restricted-syntax -- one company's catalog, read whole to match names ignoring accents
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map((s) => ({ id: s.id, nome: s.nome, preco: s.preco, naAgenda: s.na_agenda, duracaoMin: s.duracao_min }));
}

const frase = (e: unknown) => (e instanceof ErroDaApi ? e.message : FRASE_SEM_RESPOSTA);

/**
 * Saves the list and takes off the agenda what was removed from it (`vistos`: the ids this screen
 * showed or saved; anything else is left alone). Returns the sentence of the first failure, naming
 * the service, or null.
 */
export async function gravarServicosDaMontagem({
  lista,
  vistos,
  ler,
  fonte,
  aoGravar,
}: {
  lista: ServicoDaMontagem[];
  vistos: number[];
  ler: () => Promise<ServicoGravado[]>;
  fonte: Pick<FonteFinanceiro, "criarServico" | "salvarServico">;
  aoGravar: (chave: string, id: number) => void;
}): Promise<string | null> {
  let gravados: ServicoGravado[];
  try {
    gravados = await ler();
  } catch {
    return "Não deu para salvar os serviços agora. Tente de novo.";
  }
  // Which stored service each line is: by id, else by name among the ones no line has.
  const alvos = lista.map((l) => gravados.find((g) => g.id === l.id));
  const tomados = new Set(alvos.flatMap((g) => (g ? [g.id] : [])));
  // A line renamed to the name of a service no line holds uses that one (its price stays) and lets its
  // former one go. Repeated, because what was let go may be another line's new name. A swap is refused.
  for (let mudou = true; mudou; ) {
    mudou = false;
    lista.forEach((l, i) => {
      const atual = alvos[i];
      const nome = chaveDoServico(l.nome);
      if (!atual || chaveDoServico(atual.nome) === nome) return;
      const dono = gravados.find((g) => !tomados.has(g.id) && chaveDoServico(g.nome) === nome);
      if (!dono) return;
      tomados.delete(atual.id);
      tomados.add(dono.id);
      alvos[i] = dono;
      mudou = true;
    });
  }
  lista.forEach((l, i) => {
    if (alvos[i]) return;
    const igual = gravados.find((g) => !tomados.has(g.id) && chaveDoServico(g.nome) === chaveDoServico(l.nome));
    if (igual) tomados.add(igual.id);
    alvos[i] = igual;
  });

  async function tirar(s: ServicoGravado): Promise<string | null> {
    try {
      await comChave(`montagem-servico:tirar:${s.id}`, (chave) =>
        fonte.salvarServico(s.id, { chave, nome: s.nome, preco: s.preco, naAgenda: false }),
      );
      return null;
    } catch (e) {
      return `Serviço “${s.nome}”: ${frase(e)}`;
    }
  }

  // Removals first (they free room under the limit), but the agenda never stays empty in between.
  let naAgenda = gravados.filter((g) => g.naAgenda).length;
  const depois: ServicoGravado[] = [];
  for (const s of gravados.filter((g) => g.naAgenda && vistos.includes(g.id) && !tomados.has(g.id))) {
    if (naAgenda <= 1) {
      depois.push(s);
      continue;
    }
    const erro = await tirar(s);
    if (erro) return erro;
    naAgenda--;
  }

  for (const [i, l] of lista.entries()) {
    const alvo = alvos[i];
    const nome = l.nome.trim();
    const duracaoMin = Number(l.duracao);
    if (alvo && alvo.naAgenda && alvo.nome === nome && alvo.duracaoMin === duracaoMin) {
      aoGravar(l.chave, alvo.id);
      continue;
    }
    const corpo = { nome, preco: alvo?.preco ?? null, naAgenda: true, duracaoMin };
    try {
      // One key per line, kept while the outcome is unknown.
      const id = await comChave(`montagem-servico:${l.chave}`, async (chave) => {
        if (!alvo) return (await fonte.criarServico({ chave, ...corpo })).servicoId;
        await fonte.salvarServico(alvo.id, { chave, ...corpo });
        return alvo.id;
      });
      aoGravar(l.chave, id);
    } catch (e) {
      return `Serviço “${nome}”: ${frase(e)}`;
    }
    // The agenda has another one now: the one held back leaves and frees its place under the limit.
    for (const s of depois.splice(0)) {
      const erro = await tirar(s);
      if (erro) return erro;
    }
  }

  // Nothing was written (an empty list): the one held back is asked to leave, and the route decides.
  for (const s of depois) {
    const erro = await tirar(s);
    if (erro) return erro;
  }
  return null;
}
