-- Run in Supabase after 12_notification_images.sql
drop policy if exists "admin manages notifications" on public.notifications;
create policy "admin manages notifications" on public.notifications
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin manages user notifications" on public.user_notifications;
create policy "admin manages user notifications" on public.user_notifications
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
