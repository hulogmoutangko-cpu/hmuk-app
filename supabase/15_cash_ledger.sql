-- Run in Supabase: SQL Editor -> New query -> paste -> Run
create table if not exists public.cash_ledger (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id),
  kind text not null check (kind in ('opening','transfer','cash_in','cash_out','reversal')),
  from_account text check (from_account in ('cash','bank')),
  to_account text check (to_account in ('cash','bank')),
  amount numeric(12,2) not null check (amount > 0),
  note text not null check (length(trim(note)) > 0),
  reversed_of uuid unique references public.cash_ledger(id),
  check (from_account is not null or to_account is not null),
  check (from_account is distinct from to_account)
);

alter table public.cash_ledger enable row level security;

-- Admins can read and add entries. There is no update or delete policy,
-- so entries can never be changed or removed. Mistakes are fixed with a reversal.
drop policy if exists "admin reads cash ledger" on public.cash_ledger;
create policy "admin reads cash ledger" on public.cash_ledger
  for select to authenticated using (public.is_admin());
drop policy if exists "admin adds cash ledger" on public.cash_ledger;
create policy "admin adds cash ledger" on public.cash_ledger
  for insert to authenticated with check (public.is_admin() and created_by = auth.uid());

-- Do not allow an account to go below zero
create or replace function public.cash_ledger_check_balance() returns trigger as $$
declare v_balance numeric;
begin
  if new.from_account is not null then
    select coalesce(sum(case when to_account = new.from_account then amount else 0 end)
                  - sum(case when from_account = new.from_account then amount else 0 end), 0)
    into v_balance from public.cash_ledger;
    if v_balance < new.amount then
      raise exception 'Not enough in % (balance %).', new.from_account, v_balance;
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists cash_ledger_balance_trigger on public.cash_ledger;
create trigger cash_ledger_balance_trigger before insert on public.cash_ledger
  for each row execute function public.cash_ledger_check_balance();
