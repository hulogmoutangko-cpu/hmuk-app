-- Run in Supabase: SQL Editor -> New query -> paste -> Run
alter table public.notifications add column if not exists image_url text;

insert into storage.buckets (id, name, public)
values ('notification-images', 'notification-images', true)
on conflict (id) do nothing;

drop policy if exists "admin uploads notification images" on storage.objects;
create policy "admin uploads notification images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'notification-images' and public.is_admin());
