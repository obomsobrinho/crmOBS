import { z } from "zod";
import type { ChatTurn } from "./agent";
import { campo, corpoJson } from "./esquema";
import { ACOES_DO_AGENTE } from "./agentes";

// OS CORPOS DAS ROTAS DO AGENTE, DA BASE DE CONHECIMENTO E DA BANCADA
// (docs/plano-dados-e-estado.md, 2.9; varredura do passo 5). Cada rota responde as frases
// que já dizia: o esquema decide só o que vinha antes de qualquer leitura (o JSON, o modo,
// o `enabled`), e o resto (montar a persona, conferir o grupo na Evolution, o tamanho do
// arquivo) continua no handler, na mesma ordem. O agente ainda não mudou para `features/`,
// então o esquema mora ao lado de `lib/agent-prompt.ts`.

const SEM_JSON = "JSON inválido";

/** `PUT /api/clients/[id]/agent-config`: o modo decide o resto. */
export const corpoDaConfigDoAgente = corpoJson(
  {
    mode: z
      .unknown()
      .refine((v): v is "guiado" | "avancado" | "horario" => v === "guiado" || v === "avancado" || v === "horario", "modo inválido"),
    config: campo<unknown>(),
    persona: campo<string>(),
    confirmOverwrite: campo<boolean>(),
    /** Só no mode "horario". */
    hours: campo<unknown>(),
    /** O agente extra editado (27/11/2026); ausente = o padrão, como sempre. O horário é da empresa e ignora. */
    agenteId: z.uuid({ error: "Agente inválido." }).optional(),
  },
  SEM_JSON,
).transform((c) => ({ ...c, mode: c.mode as "guiado" | "avancado" | "horario" }));

/** `POST`/`DELETE /api/clients/[id]/agent-rules`: o texto é conferido por `mudarRegras`. */
export const corpoDasRegras = corpoJson(
  {
    texto: campo<unknown>(),
    pedidoId: campo<unknown>(),
    /** O agente extra dono das regras (27/11/2026); ausente = o padrão (`clients.regras_salvas`). */
    agenteId: z.uuid({ error: "Agente inválido." }).optional(),
  },
  SEM_JSON,
);

/** `POST /api/clients/[id]/agentes`: nome conferido no handler (`nomeDoAgente`); `duplicarDe` = id de um agente ou "padrao". */
export const corpoDoNovoAgente = corpoJson(
  {
    nome: campo<unknown>(),
    duplicarDe: z.union([z.uuid(), z.literal("padrao")], { error: "Agente para duplicar inválido." }).optional(),
  },
  SEM_JSON,
);

/** `GET /api/clients/[id]/agentes?depois=&id=`: o cursor da próxima página (os dois ou nenhum). */
export const consultaDosAgentes = z
  .object({
    depois: z.iso.datetime({ offset: true, error: "Cursor inválido." }).optional(),
    id: z.uuid({ error: "Cursor inválido." }).optional(),
  })
  .refine((c) => !c.depois === !c.id, "Cursor inválido.");

/** `PATCH /api/clients/[id]/agentes`. */
export const corpoDaAcaoDoAgente = corpoJson(
  {
    agenteId: z.uuid({ error: "Agente inválido." }),
    acao: z.enum(ACOES_DO_AGENTE, { error: "Ação inválida." }),
    nome: campo<unknown>(),
  },
  SEM_JSON,
);

/** `PUT /api/clients/[id]/publish`. */
export const corpoDoPublicar = corpoJson(
  { enabled: z.unknown().refine((v): v is boolean => typeof v === "boolean", "informe enabled") },
  SEM_JSON,
).transform((c) => ({ enabled: c.enabled as boolean }));

/** `PUT /api/clients/[id]/notify-target`: número OU grupo, conferidos no handler (o grupo contra a lista). */
export const corpoDoDestinoDosAvisos = corpoJson({ numero: campo<unknown>(), grupo: campo<unknown>() }, SEM_JSON);

/**
 * `POST /api/clients/[id]/connect-whatsapp`: corpo opcional (sem ele, o QR). Um corpo que
 * não é JSON (ou não é objeto) vale "sem corpo", como antes.
 */
export const corpoDoConectar = z.preprocess(
  (v) => (v !== null && typeof v === "object" && !Array.isArray(v) ? v : {}),
  z.looseObject({ number: campo<unknown>() }),
);

/** `DELETE /api/clients/[id]/knowledge` e `POST .../knowledge/process`. */
export const corpoDoDocumento = corpoJson({ document_id: campo<string>() }, SEM_JSON);

/** `POST .../knowledge/upload-url` e `.../whatsapp-media/upload-url`: nome, tipo e tamanho, conferidos no handler. */
export const corpoDoEnvioDeArquivo = corpoJson(
  { filename: campo<string>(), mime: campo<string>(), size: campo<number>() },
  SEM_JSON,
);

/** `POST /api/playground`: a bancada testa a configuração EM EDIÇÃO (o servidor compila). */
export const corpoDaBancada = corpoJson(
  {
    /** O agente extra testado (27/11/2026); ausente = o padrão, como sempre. */
    agenteId: z.uuid({ error: "Agente inválido." }).optional(),
    message: campo<string>(),
    history: campo<ChatTurn[]>(),
    currentStage: campo<string | null>(),
    stageSource: campo<string | null>(),
    instruction: campo<string | null>(),
    /** A bancada orientou um pedido de ajuda: a IA responde SEM mensagem nova do cliente. */
    retomada: campo<{ instruction?: string } | null>(),
    /** O que a conversa de teste guarda entre turnos, como a rota devolveu (`lerConversaDeTeste` confere). */
    conversa: campo<unknown>(),
    /** Na retomada: o pedido que o time respondeu (id da `conversa`). */
    pedidoId: campo<number>(),
    /** Só para começar sem `conversa` (as suítes pagas): os resumos dos pedidos já abertos. */
    pedidosAbertos: campo<string[]>(),
    /** Configuração em edição: "guiado" usa `config`, "avancado" usa `persona`. */
    mode: campo<string>(),
    config: campo<unknown>(),
    persona: campo<string>(),
    /** Base do aviso de handoff em edição (só usada no modo avançado). */
    handoffNotice: campo<string>(),
    /** Regras salvas pelo time (os dois modos). Ausente = as do tenant, do banco. */
    regrasSalvas: campo<unknown>(),
    /** Hora fixa do turno (ISO), para a bateria de testes de data e horário. */
    agoraTeste: campo<string>(),
    /** Horário fixo no modo avançado (a bateria não depende do horário salvo). Sempre dryRun. */
    hours: campo<unknown>(),
    /** Agenda ligada de teste (`{ config, servicos }`), para a suíte paga. Sempre dryRun. */
    agendaTeste: campo<{ config?: unknown; servicos?: unknown }>(),
    /**
     * Agenda DESLIGADA no teste (01/12/2026), qualquer que seja a do tenant: as suítes pagas
     * que supõem empresa sem agenda não dependem do banco. Sempre dryRun; ganha de `agendaTeste`.
     */
    semAgenda: campo<boolean>(),
  },
  SEM_JSON,
);

/**
 * `POST /api/playground/transcrever` (multipart): o campo `audio`. O formulário torto
 * ("envio inválido") e o tamanho (413) continuam no handler, com os status de antes.
 */
export const formularioDoAudio = z.object({
  audio: z.unknown().refine((v): v is File => v instanceof File && v.size > 0, "áudio vazio"),
});

const TIPO_DA_MIDIA = z.enum(["video", "image", "document"], { error: "Tipo de mídia inválido." });
const QUEM_PODE_USAR = z.object({
  todos: z.boolean({ error: "Escolha quem pode usar." }),
  agentes: z.array(z.uuid({ error: "Agente inválido." })).max(50).default([]),
});

/** `POST /api/clients/[id]/midias/upload-url`: tipo, formato e tamanho (conferidos por `problemaDoArquivo`). */
export const corpoDoEnvioDeMidia = corpoJson(
  { tipo: TIPO_DA_MIDIA, mime: z.string({ error: "Formato inválido." }).max(100), size: z.number({ error: "Tamanho inválido." }) },
  SEM_JSON,
);

/** `POST /api/clients/[id]/midias`: a mídia nova, depois do arquivo no bucket. Textos conferidos por `problemaDaMidia`. */
export const corpoDaMidiaNova = corpoJson(
  {
    tipo: TIPO_DA_MIDIA,
    path: z.string({ error: "Arquivo inválido." }).max(300),
    mime: z.string({ error: "Formato inválido." }).max(100),
    chave: z.string({ error: "Chave inválida." }).max(80),
    descricao: z.string({ error: "Descrição inválida." }).max(2000),
    quandoEnviar: z.string({ error: "Quando enviar inválido." }).max(2000),
    legenda: z.string().max(2000).default(""),
    nomeArquivo: z.string().max(300).default(""),
    ativo: z.boolean().default(true),
    acesso: QUEM_PODE_USAR.default({ todos: true, agentes: [] }),
  },
  SEM_JSON,
);

/** `PATCH /api/clients/[id]/midias`: os textos e a chave de uma mídia (o arquivo e a chave não mudam). */
export const corpoDaMudancaDaMidia = corpoJson(
  {
    id: z.number({ error: "Mídia inválida." }).int().positive(),
    descricao: z.string({ error: "Descrição inválida." }).max(2000),
    quandoEnviar: z.string({ error: "Quando enviar inválido." }).max(2000),
    legenda: z.string().max(2000).default(""),
    nomeArquivo: z.string().max(300).default(""),
    ativo: z.boolean({ error: "Ativo inválido." }),
  },
  SEM_JSON,
);

/** `PUT /api/clients/[id]/acesso`: quem pode usar um documento ou uma mídia (`definir_acesso_por_agente`). */
export const corpoDoAcesso = corpoJson(
  {
    tipo: z.enum(["documento", "midia"], { error: "Item inválido." }),
    id: z.string({ error: "Item inválido." }).min(1).max(60),
    acesso: QUEM_PODE_USAR,
  },
  SEM_JSON,
);
