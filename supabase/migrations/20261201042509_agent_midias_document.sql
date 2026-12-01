-- Entrega 4 (01/12/2026): o agente pode mandar um documento da empresa (por exemplo planos e preços em PDF) quando pedirem.
-- Só amplia o check; nenhuma linha muda. O ramo do n8n que manda documento vem depois do deploy do app (app antes do n8n).
alter table public.agent_midias drop constraint agent_midias_tipo_check;
alter table public.agent_midias add constraint agent_midias_tipo_check check (tipo in ('video', 'image', 'document'));
