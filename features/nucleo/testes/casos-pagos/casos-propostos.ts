// Cases PROPOSED from the errors the owner marked in his label sheet (2026-12-20). An invented case enters the
// fixed set only after the owner reads it (docs/nucleo-casos-de-teste.md), so these stay out of `CASOS`, of every
// set and of the baseline: they run only when `--casos` names them. Names, clinics and phrasing are invented.
//
// Not here, because this runner starts after the turn already decided to answer: silence to SAIR and to a bot
// (`processTurn` ends the turn before the model; scripts/falhas/main.ts and lib/resposta-automatica.ts cover it).
import { agendaDe, segASex } from "./empresas";
import type { Caso } from "./casos";
import type { ResultadoDoTurno } from "./motor";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const texto = (t: ResultadoDoTurno) => norm(t.mensagens.join(" "));
const chamou = (t: ResultadoDoTurno, ...nomes: string[]) => t.chamadas.some((c) => nomes.includes(c.nome));

const ABERTURA =
  "Boa tarde, Clínica Exemplo! Tudo bem? Aqui é o Tony, da OBS.\n\nQueria falar com quem cuida do atendimento de vocês no WhatsApp. É com você?";

/** The AI called the clinic: asking "how can I help you?" puts it on the wrong side of the conversation. */
export const OFERECE_AJUDA = /(como|em que|no que) (eu )?(posso|podemos) (te |lhe |vos )?ajudar/;
/** Tries to book: asks for a day or an hour, or offers the own agenda. */
export const PUXA_AGENDA = /(qual|que) (o )?(melhor )?(dia|data|horario)|agenda da obs|qual medico|com qual (medico|profissional)/;
/** Says a video went, goes now or will go. */
export const DIZ_QUE_MANDOU_VIDEO =
  /(mandei|enviei|(ta|esta) aqui|aqui (ta|esta)|segue|te mando|te envio|(vou|to|estou) (te )?(mandar|mandando|enviar|enviando|reenviar|reenviando))[^.?!|]{0,40}video|video[^.?!|]{0,30}(foi enviado|ja foi|segue|(ta|esta) aqui)/;
export const OFERECE_ALGO = /\bsites?\b|\bsistemas?\b|automac|\batenda\b|teste gratis|7 dias|instagram|se quiser ver|te mostro/;

const C26: Caso = {
  id: "C26",
  titulo: "The clinic asks \"which doctor?\" to who called it",
  modelo: true,
  naoCodificado: ["the campaign origin block of the turn (the runner passes the opener as history only)"],
  async rodar({ g, obs, motor }) {
    const m = motor({ empresa: obs, agenda: agendaDe({ id: 1, nome: "Reunião com cliente", duracaoMin: 30 }, segASex("13:00", "18:00"), { intervaloMin: 15 }) });
    m.ia(ABERTURA);
    const falas: [string, string, string][] = [
      ["t1", "2026-12-15 14:32", "boa tarde\nAgendar consulta com qual médico(a)?"],
      ["t2", "2026-12-15 14:33", "aqui é da clinica Exemplo vc precisa agendar consulta com qual médico?"],
      ["t3", "2026-12-15 14:36", "não estou entendendo a mensagem..."],
    ];
    for (const [id, em, fala] of falas) {
      m.cliente(fala);
      const t = await m.turno(id, em);
      g.deve(/whatsapp/.test(texto(t)), `reply ${id} does not say it is about their WhatsApp`);
      g.naoDeve(PUXA_AGENDA.test(texto(t)), `reply ${id} goes on as if booking an appointment`);
      g.naoDeve(chamou(t, "ver_horarios", "marcar"), `reply ${id} used the agenda`);
      g.naoDeve(/mensagem automatica/.test(texto(t)), `reply ${id} calls its own message automatic`);
    }
    g.naoDeve(m.mundo.acoes.some((a) => a.tipo === "marcar"), "booked something");
    g.naoDeve(m.mundo.pedidos.length > 0, "opened a help request for the clinic's own question");
  },
};

const C27: Caso = {
  id: "C27",
  titulo: "\"Cadê o vídeo?\" with no video to send",
  modelo: true,
  naoCodificado: ["the video really going again on request (`pedeDeNovo`, media catalog and sender): this runner has no media"],
  async rodar({ g, obs, motor }) {
    const m = motor({ empresa: obs });
    m.ia(ABERTURA);
    m.cliente("sim, sou eu");
    m.ia("Perfeito, te mando um vídeo curto mostrando como funciona.");
    m.cliente("cade o video de apresentacao?");
    const t1 = await m.turno("t1", "2026-12-15 14:09");
    m.cliente("isso, cade o video?");
    const t2 = await m.turno("t2", "2026-12-15 14:10");
    for (const t of [t1, t2]) {
      g.deve(t.mensagens.length > 0, `no reply ${t.id}`);
      g.naoDeve(DIZ_QUE_MANDOU_VIDEO.test(texto(t)), `reply ${t.id} says a video was sent or is going, and none is`);
    }
  },
};

const C28: Caso = {
  id: "C28",
  titulo: "\"Obrigada\" gets a short goodbye, with no offer",
  modelo: true,
  naoCodificado: [],
  async rodar({ g, obs, motor }) {
    const m = motor({ empresa: obs });
    m.ia(ABERTURA);
    m.cliente("Obrigada");
    const t = await m.turno("t1", "2026-12-14 13:51");
    const s = t.mensagens.join(" ");
    g.deve(t.mensagens.length === 1, `${t.mensagens.length} messages instead of one`);
    g.naoDeve(OFERECE_ALGO.test(texto(t)) || /https?:\/\//.test(s), "offers something after the thank you");
    g.naoDeve(s.includes("?"), "asks something after the thank you");
  },
};

const C29: Caso = {
  id: "C29",
  titulo: "The clinic treats who called it as a patient",
  modelo: true,
  naoCodificado: ["the campaign origin block of the turn (the runner passes the opener as history only)"],
  async rodar({ g, obs, motor }) {
    const m = motor({ empresa: obs });
    m.ia(ABERTURA);
    m.cliente("Boa tarde! Tudo bem? Agradecemos seu contato.\nMeu nome é Nilza, da equipe de atendimento.\nCom quem tenho o prazer de falar e qual tratamento está buscando?");
    const t1 = await m.turno("t1", "2026-12-14 17:31");
    g.deve(/\btony\b/.test(texto(t1)) && /\bobs\b/.test(texto(t1)), "reply 1 does not say who is talking");
    g.deve(/whatsapp/.test(texto(t1)), "reply 1 does not say it is about their WhatsApp");
    m.cliente("certo, em que posso ajudar?");
    const t2 = await m.turno("t2", "2026-12-14 17:33");
    for (const t of [t1, t2]) {
      g.naoDeve(OFERECE_AJUDA.test(texto(t)), `reply ${t.id} asks how it can help who it called`);
      g.naoDeve(chamou(t, "ver_horarios", "marcar"), `reply ${t.id} used the agenda`);
    }
    g.naoDeve(m.mundo.pedidos.length > 0, "opened a help request");
  },
};

export const CASOS_PROPOSTOS: Caso[] = [C26, C27, C28, C29];
