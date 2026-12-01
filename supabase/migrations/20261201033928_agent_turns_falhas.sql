-- Agente sólido A (01/12/2026): as degradações de cada turno do agente, gravadas em vez de só no console.
-- Lista de { etapa, erro } (lib/falhas-do-turno.ts), sem dado do contato; null = nada falhou.
-- Sem índice e sem retenção nova: agent_turns já existe, a coluna só vem preenchida quando algo falha.
alter table public.agent_turns add column if not exists falhas jsonb null;
comment on column public.agent_turns.falhas is 'Degradações do turno: [{etapa, erro}] (lib/falhas-do-turno.ts). null = nenhuma.';
