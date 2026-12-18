-- Run in Supabase SQL Editor after 16_cash_reconciled.sql
create table if not exists public.cash_accounts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id),
  name text not null check (length(trim(name)) > 0),
  last4 text check (last4 ~ '^[0-9]{4}$'),
  is_active boolean not null default true
);
alter table public.cash_accounts enable row level security;
drop policy if exists "admin reads cash accounts" on public.cash_accounts;
create policy "admin reads cash accounts" on public.cash_accounts for select to authenticated using (public.is_admin());
drop policy if exists "admin adds cash accounts" on public.cash_accounts;
create policy "admin adds cash accounts" on public.cash_accounts for insert to authenticated
  with check (public.is_admin() and created_by = auth.uid());
drop policy if exists "admin archives cash accounts" on public.cash_accounts;
create policy "admin archives cash accounts" on public.cash_accounts for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Ledger accounts are now 'cash' or a cash_accounts id
alter table public.cash_ledger drop constraint if exists cash_ledger_from_account_check;
alter table public.cash_ledger drop constraint if exists cash_ledger_to_account_check;

-- Existing "bank" entries go to a first account called Bank
do $$
declare v_id uuid;
begin
  if exists (select 1 from public.cash_ledger where 'bank' in (from_account, to_account)) then
    insert into public.cash_accounts (name, created_by)
    values ('Bank', (select created_by from public.cash_ledger order by created_at limit 1))
    returning id into v_id;
    update public.cash_ledger set from_account = v_id::text where from_account = 'bank';
    update public.cash_ledger set to_account = v_id::text where to_account = 'bank';
  end if;
end $$;

create or replace function public.cash_ledger_check_balance() returns trigger as $$
declare v_sys numeric; v_adj numeric; v_banks numeric; v_from numeric;
begin
  if new.from_account is null then return new; end if;
  select coalesce(sum(amount), 0) into v_sys from public.system_cash();
  select coalesce(sum(case when from_account is null then amount when to_account is null then -amount else 0 end), 0),
         coalesce(sum(case when to_account <> 'cash' then amount else 0 end) - sum(case when from_account <> 'cash' then amount else 0 end), 0)
    into v_adj, v_banks from public.cash_ledger;
  if new.from_account = 'cash' then
    v_from := v_sys + v_adj - v_banks;
  else
    select coalesce(sum(case when to_account = new.from_account then amount else 0 end)
                  - sum(case when from_account = new.from_account then amount else 0 end), 0)
    into v_from from public.cash_ledger;
  end if;
  if v_from < new.amount then raise exception 'Not enough in that account (balance %).', v_from; end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
