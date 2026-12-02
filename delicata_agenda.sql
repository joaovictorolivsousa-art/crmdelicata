-- =====================================================================
-- Delicata CRM — Agenda semanal: bloqueios de horário (ex.: Almoço, Fechado)
-- Rode depois dos scripts anteriores.
-- =====================================================================
create table public.agenda_blocks (
  id              uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.professionals(id) on delete cascade,
  data            date not null,
  hora            time not null,
  duracao_min     integer not null default 30 check (duracao_min between 5 and 720),
  motivo          text not null check (length(trim(motivo)) > 0),
  created_by      uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index agenda_blocks_data on public.agenda_blocks (data, professional_id);

alter table public.agenda_blocks enable row level security;
revoke all on public.agenda_blocks from anon, authenticated;
grant select, insert, update, delete on public.agenda_blocks to authenticated;
create policy blocks_select on public.agenda_blocks for select to authenticated using ((select public.is_staff()));
create policy blocks_write  on public.agenda_blocks for all    to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));

do $$ begin alter publication supabase_realtime add table public.agenda_blocks;
exception when others then null; end $$;
