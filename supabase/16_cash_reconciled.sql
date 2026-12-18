-- Run in Supabase SQL Editor. Replaces 15_cash_ledger.sql (any test entries from it are cleared).
drop table if exists public.cash_counts;
drop table if exists public.cash_ledger cascade;
drop function if exists public.cash_ledger_check_balance() cascade;

-- What the system says the coop should be holding
create or replace function public.system_cash()
returns table(item text, amount numeric) as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return query
    select 'Approved contributions', coalesce(sum(c.amount), 0) from public.contributions c where c.status = 'approved'
    union all
    select 'Penalties collected', coalesce(sum(p.amount), 0) from public.contributions c join public.penalties p on p.id = c.penalty_id where c.status = 'approved'
    union all
    select 'Loan principal repaid', coalesce(sum(principal_portion), 0) from public.loan_payments where status = 'approved'
    union all
    select 'Loan interest collected', coalesce(sum(interest_portion), 0) from public.loan_payments where status = 'approved'
    union all
    select 'Loans released (out)', -coalesce(sum(principal_amount), 0) from public.loans where status in ('approved', 'active', 'completed')
    union all
    select 'Member withdrawals (out)', -coalesce(sum(net_payout), 0) from public.coop_account_withdrawals;
end;
$$ language plpgsql security definer stable set search_path = public;
grant execute on function public.system_cash() to authenticated;

-- Only the split between cash and bank, and non-system adjustments, are recorded by hand
create table public.cash_ledger (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id),
  kind text not null check (kind in ('transfer','adjustment','reversal')),
  from_account text check (from_account in ('cash','bank')),
  to_account text check (to_account in ('cash','bank')),
  amount numeric(12,2) not null check (amount > 0),
  note text not null check (length(trim(note)) > 0),
  reversed_of uuid unique references public.cash_ledger(id),
  check (from_account is not null or to_account is not null),
  check (from_account is distinct from to_account)
);
alter table public.cash_ledger enable row level security;
create policy "admin reads cash ledger" on public.cash_ledger for select to authenticated using (public.is_admin());
create policy "admin adds cash ledger" on public.cash_ledger for insert to authenticated
  with check (public.is_admin() and created_by = auth.uid());
-- no update or delete policy: entries are permanent, mistakes are reversed

create or replace function public.cash_ledger_check_balance() returns trigger as $$
declare v_sys numeric; v_adj numeric; v_bank numeric;
begin
  if new.from_account is null then return new; end if;
  select coalesce(sum(amount), 0) into v_sys from public.system_cash();
  select coalesce(sum(case when from_account is null then amount when to_account is null then -amount else 0 end), 0),
         coalesce(sum(case when to_account = 'bank' then amount when from_account = 'bank' then -amount else 0 end), 0)
    into v_adj, v_bank from public.cash_ledger;
  if new.from_account = 'bank' and v_bank < new.amount then
    raise exception 'Not enough in the bank (balance %).', v_bank;
  elsif new.from_account = 'cash' and (v_sys + v_adj - v_bank) < new.amount then
    raise exception 'Not enough cash on hand (balance %).', v_sys + v_adj - v_bank;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;
create trigger cash_ledger_balance_trigger before insert on public.cash_ledger
  for each row execute function public.cash_ledger_check_balance();

-- Physical counts, to compare with the computed figures
create table public.cash_counts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id),
  counted_cash numeric(12,2) not null,
  counted_bank numeric(12,2) not null,
  expected_cash numeric(12,2) not null,
  expected_bank numeric(12,2) not null,
  note text
);
alter table public.cash_counts enable row level security;
create policy "admin reads cash counts" on public.cash_counts for select to authenticated using (public.is_admin());
create policy "admin adds cash counts" on public.cash_counts for insert to authenticated
  with check (public.is_admin() and created_by = auth.uid());
