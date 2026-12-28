-- Financeiro receipts (docs/plano-financeiro.md, section 7, P14): private bucket, 10 MB, photo or
-- PDF, enforced by the bucket. No policy on storage.objects: only service_role writes and signs.
-- Path {client_id}/{uuid}.{ext}, so the company purge already covers it. NOT applied in production.
-- Rollback (after emptying the bucket):
--   delete from storage.buckets where id = 'financeiro-comprovantes';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('financeiro-comprovantes', 'financeiro-comprovantes', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
