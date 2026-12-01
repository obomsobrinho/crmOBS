-- Diante de um robô de campanha (01/12/2026, dono): o turno pede uma pessoa UMA vez e depois fica em silêncio.
-- agent_turns.robo registra o que o turno fez: 'pediu_pessoa' (a mensagem única) ou 'silencio'. null = não era robô.
-- O turno seguinte lê se já pediu depois do envio da campanha (só em conversa de campanha).
alter table public.agent_turns add column if not exists robo text null check (robo in ('pediu_pessoa', 'silencio'));
comment on column public.agent_turns.robo is 'Diante de robô em campanha: pediu_pessoa (uma vez) ou silencio. null = não era robô.';
