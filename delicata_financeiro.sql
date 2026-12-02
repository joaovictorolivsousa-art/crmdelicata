-- =====================================================================
-- Delicata CRM — Módulo Financeiro (somente Dra. Raquel e Gerente Operacional)
-- Rode DEPOIS de delicata_crm_supabase.sql. Pode ser rodado uma vez só.
-- =====================================================================
create type public.fin_tipo   as enum ('receita', 'despesa');
create type public.fin_status as enum ('pago', 'pendente');

create table public.finance_entries (
  id               uuid primary key default gen_random_uuid(),
  tipo             public.fin_tipo   not null,
  descricao        text not null check (length(trim(descricao)) > 0),
  categoria        text not null,
  valor            numeric(12,2) not null check (valor > 0),
  data             date not null default public.today_br(),   -- vencimento / data do lançamento
  status           public.fin_status not null default 'pendente',
  pago_em          date,
  forma_pagamento  text,
  patient_id       uuid references public.patients(id) on delete set null,
  observacoes      text,
  created_by       uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index finance_entries_data on public.finance_entries (data desc);
create index finance_entries_status on public.finance_entries (status) where status = 'pendente';

-- Mantém pago_em coerente com o status
create function public.finance_before_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'pago' then
    new.pago_em := coalesce(new.pago_em, public.today_br());
  else
    new.pago_em := null;
  end if;
  return new;
end $$;

create trigger finance_entries_updated before update on public.finance_entries
  for each row execute function public.set_updated_at();
create trigger finance_entries_write before insert or update on public.finance_entries
  for each row execute function public.finance_before_write();

alter table public.finance_entries enable row level security;
revoke all on public.finance_entries from anon, authenticated;
grant select, insert, update, delete on public.finance_entries to authenticated;

create policy finance_select on public.finance_entries for select to authenticated
  using ((select public.is_manager()));
create policy finance_insert on public.finance_entries for insert to authenticated
  with check ((select public.is_manager()));
create policy finance_update on public.finance_entries for update to authenticated
  using ((select public.is_manager())) with check ((select public.is_manager()));
create policy finance_delete on public.finance_entries for delete to authenticated
  using ((select public.is_manager()));

-- Atualização em tempo real (ignora se a publicação não existir)
do $$ begin
  alter publication supabase_realtime add table public.finance_entries;
exception when others then null; end $$;
