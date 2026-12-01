-- Additive: existing payment amounts and ledger rows remain untouched.
alter table public.payment_transactions add column if not exists payment_confirmation jsonb;
comment on column public.payment_transactions.payment_confirmation is 'Staff-confirmed actual payment destination and optional frozen acknowledgement; not an invoice or tax receipt.';
