-- Run in Supabase: SQL Editor -> New query -> paste -> Run
insert into storage.buckets (id, name, public)
values ('branding', 'branding', true)
on conflict (id) do nothing;

drop policy if exists "admin manages branding" on storage.objects;
create policy "admin manages branding" on storage.objects
  for all to authenticated
  using (bucket_id = 'branding' and public.is_admin())
  with check (bucket_id = 'branding' and public.is_admin());
