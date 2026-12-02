-- =====================================================================
-- Delicata CRM — Módulo Clínico: Procedimentos, Odontograma, Evolução e Orçamentos
-- Rode DEPOIS de delicata_crm_supabase.sql e delicata_financeiro.sql.
-- Acesso: Odontograma/Orçamentos = toda a equipe (leitura); Evolução clínica,
-- catálogo de procedimentos e aprovação de orçamento = Dra. Raquel e Gerente.
-- =====================================================================
create type public.tooth_status  as enum ('existente', 'planejado', 'realizado');
create type public.budget_status as enum ('rascunho', 'aprovado', 'recusado');

-- Catálogo de procedimentos (valores a definir pela clínica na tela "Procedimentos")
create table public.procedures (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null check (length(trim(nome)) > 0),
  categoria  text not null default 'Geral',
  valor      numeric(12,2) not null default 0 check (valor >= 0),
  ativo      boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.procedures (nome, categoria) values
  ('Consulta / avaliação','Diagnóstico'),('Radiografia periapical','Diagnóstico'),('Radiografia panorâmica','Diagnóstico'),
  ('Profilaxia (limpeza)','Prevenção'),('Aplicação de flúor','Prevenção'),('Selante','Prevenção'),
  ('Restauração em resina','Dentística'),('Clareamento de consultório','Estética'),('Faceta / lente de contato','Estética'),
  ('Tratamento de canal','Endodontia'),('Raspagem periodontal','Periodontia'),('Extração simples','Cirurgia'),
  ('Extração de siso','Cirurgia'),('Implante unitário','Implantodontia'),('Coroa protética','Prótese'),
  ('Manutenção ortodôntica','Ortodontia'),('Instalação de aparelho','Ortodontia'),('Placa miorrelaxante','Prótese');

-- Odontograma (numeração FDI; face nula = dente inteiro)
create table public.tooth_records (
  id           uuid primary key default gen_random_uuid(),
  patient_id   uuid not null references public.patients(id) on delete cascade,
  dente        smallint not null check (dente in (11,12,13,14,15,16,17,18,21,22,23,24,25,26,27,28,31,32,33,34,35,36,37,38,41,42,43,44,45,46,47,48)),
  face         text check (face in ('V','L','M','D','O')),
  condicao     text not null,
  status       public.tooth_status not null default 'planejado',
  procedure_id uuid references public.procedures(id) on delete set null,
  observacoes  text,
  created_by   uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index tooth_records_patient on public.tooth_records (patient_id);

-- Evolução clínica (prontuário)
create table public.clinical_notes (
  id         uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  data       date not null default public.today_br(),
  texto      text not null check (length(trim(texto)) > 0),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index clinical_notes_patient on public.clinical_notes (patient_id, data desc);

-- Orçamentos
create table public.budgets (
  id               uuid primary key default gen_random_uuid(),
  patient_id       uuid not null references public.patients(id) on delete cascade,
  status           public.budget_status not null default 'rascunho',
  desconto         numeric(12,2) not null default 0 check (desconto >= 0),
  parcelas         smallint not null default 1 check (parcelas between 1 and 36),
  primeira_parcela date not null default public.today_br(),
  forma_pagamento  text,
  observacoes      text,
  aprovado_em      timestamptz,
  created_by       uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index budgets_patient on public.budgets (patient_id, created_at desc);

create table public.budget_items (
  id           uuid primary key default gen_random_uuid(),
  budget_id    uuid not null references public.budgets(id) on delete cascade,
  procedure_id uuid references public.procedures(id) on delete set null,
  descricao    text not null,
  dente        text,
  qtd          smallint not null default 1 check (qtd > 0),
  valor        numeric(12,2) not null default 0 check (valor >= 0)
);
create index budget_items_budget on public.budget_items (budget_id);

create trigger procedures_updated before update on public.procedures for each row execute function public.set_updated_at();
create trigger budgets_updated    before update on public.budgets    for each row execute function public.set_updated_at();

-- Aprovação atômica: marca como aprovado e gera as parcelas no Financeiro (só Dra. Raquel/Gerente)
create function public.approve_budget(p_budget_id uuid)
returns void language plpgsql set search_path = '' as $$
declare b public.budgets; v_total numeric(12,2); v_parc numeric(12,2); v_nome text; i int;
begin
  if not public.is_manager() then raise exception 'Apenas Dra. Raquel ou Gerente aprovam orçamentos.' using errcode = '42501'; end if;
  select * into b from public.budgets where id = p_budget_id for update;
  if not found then raise exception 'Orçamento não encontrado.'; end if;
  if b.status = 'aprovado' then raise exception 'Orçamento já aprovado.'; end if;
  select coalesce(sum(qtd * valor), 0) - b.desconto into v_total from public.budget_items where budget_id = b.id;
  if v_total <= 0 then raise exception 'O orçamento precisa ter valor total maior que zero.'; end if;
  select nome into v_nome from public.patients where id = b.patient_id;
  v_parc := round(v_total / b.parcelas, 2);
  for i in 1..b.parcelas loop
    insert into public.finance_entries (tipo, descricao, categoria, valor, data, status, forma_pagamento, patient_id)
    values ('receita', 'Orçamento · ' || v_nome || ' · parcela ' || i || '/' || b.parcelas, 'Procedimento',
            case when i = b.parcelas then v_total - v_parc * (b.parcelas - 1) else v_parc end,
            (b.primeira_parcela + ((i - 1) || ' months')::interval)::date, 'pendente', b.forma_pagamento, b.patient_id);
  end loop;
  update public.budgets set status = 'aprovado', aprovado_em = now() where id = b.id;
end $$;
revoke execute on function public.approve_budget(uuid) from public, anon;
grant execute on function public.approve_budget(uuid) to authenticated;

-- RLS
alter table public.procedures     enable row level security;
alter table public.tooth_records  enable row level security;
alter table public.clinical_notes enable row level security;
alter table public.budgets        enable row level security;
alter table public.budget_items   enable row level security;
revoke all on public.procedures, public.tooth_records, public.clinical_notes, public.budgets, public.budget_items from anon, authenticated;
grant select, insert, update, delete on public.procedures, public.tooth_records, public.clinical_notes, public.budgets, public.budget_items to authenticated;

create policy proc_read  on public.procedures for select to authenticated using ((select public.is_staff()));
create policy proc_write on public.procedures for all    to authenticated using ((select public.is_manager())) with check ((select public.is_manager()));

create policy tooth_read  on public.tooth_records for select to authenticated using ((select public.is_staff()));
create policy tooth_write on public.tooth_records for all    to authenticated using ((select public.is_manager())) with check ((select public.is_manager()));

create policy notes_all on public.clinical_notes for all to authenticated using ((select public.is_manager())) with check ((select public.is_manager()));

create policy budgets_read   on public.budgets for select to authenticated using ((select public.is_staff()));
create policy budgets_insert on public.budgets for insert to authenticated with check ((select public.is_staff()));
create policy budgets_update on public.budgets for update to authenticated
  using ((select public.is_staff()) and (status = 'rascunho' or (select public.is_manager())))
  with check ((select public.is_staff()));
create policy budgets_delete on public.budgets for delete to authenticated using ((select public.is_manager()));

create policy bitems_read  on public.budget_items for select to authenticated using ((select public.is_staff()));
create policy bitems_write on public.budget_items for all    to authenticated
  using (exists (select 1 from public.budgets b where b.id = budget_id and (b.status = 'rascunho' or (select public.is_manager()))))
  with check (exists (select 1 from public.budgets b where b.id = budget_id and (b.status = 'rascunho' or (select public.is_manager()))));

do $$ begin alter publication supabase_realtime add table public.tooth_records, public.budgets;
exception when others then null; end $$;
