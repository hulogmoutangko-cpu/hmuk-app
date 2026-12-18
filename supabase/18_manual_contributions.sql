-- Run in Supabase SQL Editor
alter table public.contributions alter column signature_url drop not null;
alter table public.contributions add column if not exists manual boolean not null default false;
alter table public.contributions add column if not exists manual_note text;

drop policy if exists "Admins can post contributions manually" on public.contributions;
create policy "Admins can post contributions manually"
  on public.contributions for insert
  with check (public.is_admin() and manual = true and updated_by = auth.uid());
