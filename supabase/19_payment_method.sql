-- Run in Supabase SQL Editor (after 17_bank_accounts.sql and 18_manual_contributions.sql)
alter table public.contributions add column if not exists payment_method text check (payment_method in ('cash','bank_transfer'));
alter table public.contributions add column if not exists payment_bank text;
alter table public.contributions add column if not exists reference_no text;
alter table public.contributions add column if not exists proof_url text;

-- Members can see the names of active accounts so they know where to send money
drop policy if exists "Members see active payment accounts" on public.cash_accounts;
create policy "Members see active payment accounts" on public.cash_accounts
  for select to authenticated using (is_active);

-- Wraps the existing function, then records how the member paid
create or replace function public.submit_contribution_with_payment(
  p_account_id uuid, p_amount numeric, p_due_date date, p_pay_date date,
  p_signature_url text, p_penalty_amount numeric,
  p_method text, p_bank text, p_reference text, p_proof_url text
) returns void as $$
begin
  if p_method not in ('cash', 'bank_transfer') then raise exception 'Choose cash or bank transfer.'; end if;
  if p_method = 'bank_transfer' then
    if coalesce(trim(p_bank), '') = '' then raise exception 'Choose the bank you paid to.'; end if;
    if coalesce(trim(p_reference), '') = '' and p_proof_url is null then
      raise exception 'Enter the reference number or upload a screenshot.';
    end if;
  end if;

  perform public.create_contribution_with_penalty(
    p_account_id := p_account_id, p_amount := p_amount, p_due_date := p_due_date,
    p_pay_date := p_pay_date, p_signature_url := p_signature_url, p_penalty_amount := p_penalty_amount
  );

  update public.contributions
  set payment_method = p_method,
      payment_bank = case when p_method = 'bank_transfer' then trim(p_bank) end,
      reference_no = nullif(trim(coalesce(p_reference, '')), ''),
      proof_url = p_proof_url
  where account_id = p_account_id and signature_url = p_signature_url
    and status = 'pending' and payment_method is null;
end;
$$ language plpgsql security definer set search_path = public;
grant execute on function public.submit_contribution_with_payment(uuid, numeric, date, date, text, numeric, text, text, text, text) to authenticated;
