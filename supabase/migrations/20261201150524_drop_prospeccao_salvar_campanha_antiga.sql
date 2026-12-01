-- Depois do deploy de 01/12/2026: a main chama só a versão com p_agente e p_partes
-- (20261201035814). A de 8 argumentos (p_variantes) sai.
drop function if exists public.prospeccao_salvar_campanha(uuid, uuid, text, uuid, timestamptz, jsonb, integer, text[]);
