// Reconciliation with the instance (spec 4.4; F8), companies in `real` only. It recovers CUSTOMER
// messages. A `fromMe` seen after one of them means someone already answered: it is saved and opens no
// turn. `fromMe` is never recorded here: the app also sends through the API (campaigns, reminders), and
// those are not a person typing.
import { ehNumeroDeAvisos } from "@/lib/avisos";
import type { MensagemDaInstancia } from "@/lib/evolution-respostas";
import { abreTurno, ehGrupo } from "../regras/entrada";
import { ROTULO_SEM_TURNO } from "../regras/textos";
import { criarDados } from "./dados";
import type { Portas } from "./portas";

export const OLHAR_PARA_TRAS_MS = 15 * 60_000;
const MAXIMO_DE_PAGINAS = 5;

export async function reconciliar(p: Portas): Promise<number> {
  const d = criarDados(p.rpc);
  let recuperadas = 0;
  for (const empresa of await d.empresasReais()) {
    const desde = Math.max(p.agora() - OLHAR_PARA_TRAS_MS, new Date(empresa.real_desde).getTime());
    let vistas: MensagemDaInstancia[] = [];
    try {
      for (let pagina = 1, paginas = 1; pagina <= Math.min(paginas, MAXIMO_DE_PAGINAS); pagina++) {
        const r = await p.buscar(empresa.instancia, { desdeMs: desde, ateMs: p.agora(), pagina });
        paginas = r.paginas;
        vistas = vistas.concat(r.mensagens);
      }
    } catch {
      continue; // One instance not answering never stops the others.
    }
    vistas = vistas.filter((m) => m.emMs >= desde && !ehGrupo(m.remoteJid)).sort((a, b) => a.emMs - b.emMs);
    for (const m of vistas) {
      if (m.fromMe || ehNumeroDeAvisos(m.remoteJid, empresa.avisos)) continue;
      const respondida = vistas.some((x) => x.fromMe && x.remoteJid === m.remoteJid && x.emMs >= m.emMs);
      const r = await d.receber(
        { clientId: empresa.id, phone: m.remoteJid },
        {
          modo: "real",
          chave: m.id,
          dados: { legenda: m.texto, reconciliada: true },
          abreTurno: abreTurno(m.tipo) && !respondida,
          texto: m.texto || (ROTULO_SEM_TURNO[m.tipo] ?? ""),
          nome: m.nome,
          tipo: m.tipo,
          whatsappId: m.id,
        },
      );
      if (r.novo) recuperadas++;
    }
  }
  return recuperadas;
}
