-- =====================================================================
-- CRM Clínica Delicata — banco de dados para Supabase (PostgreSQL)
--
-- Como usar:
--   1. Crie um projeto novo no Supabase.
--   2. Abra SQL Editor, cole este arquivo inteiro e execute (Run).
--   3. Crie os 4 usuários em Authentication > Users e rode o bloco
--      "10. Criar os perfis de acesso" no final deste arquivo.
--
-- Perfis (um usuário por setor):
--   crc        -> leads, pacientes, agenda, tarefas
--   recepcao   -> pacientes, agenda, tarefas
--   gerente    -> tudo + dashboard
--   dona       -> tudo + dashboard
--
-- Segurança: RLS ativo em todas as tabelas. Sem perfil ativo = sem acesso.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 0. Extensões
-- ---------------------------------------------------------------------
create extension if not exists pg_trgm    with schema extensions;  -- busca por nome
create extension if not exists btree_gist with schema extensions;  -- evita conflito de horário


-- ---------------------------------------------------------------------
-- 1. Tipos
-- ---------------------------------------------------------------------
create type public.user_role          as enum ('crc', 'gerente', 'dona', 'recepcao');
create type public.lead_stage         as enum ('novo', 'contato', 'agendado', 'orcamento', 'fechado', 'perdido');
create type public.lead_source        as enum ('instagram', 'indicacao', 'google', 'whatsapp', 'passante', 'convenio', 'outro');
create type public.patient_status     as enum ('ativo', 'tratamento', 'retorno', 'inativo');
create type public.appointment_status as enum ('agendado', 'confirmado', 'chegou', 'atendimento', 'concluido', 'faltou', 'remarcado');
create type public.task_priority      as enum ('alta', 'media', 'baixa');


-- ---------------------------------------------------------------------
-- 2. Perfis de acesso (liga o login do Supabase ao setor)
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  nome        text not null,
  role        public.user_role not null,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Opcional: garante no máximo um usuário ativo por setor.
-- create unique index profiles_um_por_setor on public.profiles (role) where ativo;


-- ---------------------------------------------------------------------
-- 3. Funções auxiliares de acesso
-- ---------------------------------------------------------------------
create function public.today_br()
returns date
language sql stable
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- Setor do usuário logado (null se não tem perfil ativo)
create function public.app_role()
returns public.user_role
language sql stable security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid()) and p.ativo
$$;

create function public.has_any_role(roles public.user_role[])
returns boolean
language sql stable
set search_path = ''
as $$ select coalesce(public.app_role() = any(roles), false) $$;

create function public.is_staff()
returns boolean
language sql stable
set search_path = ''
as $$ select public.app_role() is not null $$;

-- Gerente Operacional e Dentista (Proprietária)
create function public.is_manager()
returns boolean
language sql stable
set search_path = ''
as $$ select public.has_any_role(array['gerente', 'dona']::public.user_role[]) $$;

revoke execute on function
  public.app_role(), public.has_any_role(public.user_role[]), public.is_staff(), public.is_manager()
  from public, anon;
grant execute on function
  public.app_role(), public.has_any_role(public.user_role[]), public.is_staff(), public.is_manager()
  to authenticated;


-- ---------------------------------------------------------------------
-- 4. Tabelas do CRM
-- ---------------------------------------------------------------------
create table public.professionals (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  especialidade text,
  ativo         boolean not null default true,
  created_at    timestamptz not null default now()
);

create table public.patients (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null check (length(trim(nome)) > 0),
  telefone       text,
  telefone_digits text generated always as (regexp_replace(coalesce(telefone, ''), '\D', '', 'g')) stored,
  email          text,
  nascimento     date,
  tratamento     text,
  status         public.patient_status not null default 'ativo',
  ultima_visita  date,
  observacoes    text,
  created_by     uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table public.leads (
  id                  uuid primary key default gen_random_uuid(),
  nome                text not null check (length(trim(nome)) > 0),
  telefone            text,
  origem              public.lead_source not null default 'outro',
  interesse           text,
  etapa               public.lead_stage not null default 'novo',
  etapa_atualizada_em timestamptz not null default now(),
  proximo_contato     date,
  motivo_perda        text,
  observacoes         text,
  patient_id          uuid references public.patients(id) on delete set null,  -- preenchido ao virar paciente
  responsavel         uuid default auth.uid() references public.profiles(id) on delete set null,
  created_by          uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- Histórico de movimentação no funil
create table public.lead_events (
  id       bigint generated always as identity primary key,
  lead_id  uuid not null references public.leads(id) on delete cascade,
  de       public.lead_stage,
  para     public.lead_stage not null,
  por      uuid references public.profiles(id) on delete set null,
  em       timestamptz not null default now()
);

create table public.appointments (
  id                    uuid primary key default gen_random_uuid(),
  patient_id            uuid references public.patients(id) on delete restrict,
  lead_id               uuid references public.leads(id) on delete set null,   -- avaliação de quem ainda é lead
  professional_id       uuid references public.professionals(id) on delete set null,
  data                  date not null,
  hora                  time not null,
  duracao_min           integer not null default 30 check (duracao_min between 5 and 480),
  inicio                timestamp generated always as (data + hora) stored,
  fim                   timestamp generated always as (data + hora + make_interval(mins => duracao_min)) stored,
  procedimento          text,
  status                public.appointment_status not null default 'agendado',
  status_atualizado_em  timestamptz not null default now(),
  observacoes           text,
  created_by            uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint appointments_tem_paciente_ou_lead check (patient_id is not null or lead_id is not null),
  -- Impede dois atendimentos sobrepostos para o mesmo profissional.
  -- Remova esta regra se a clínica trabalha com encaixes.
  constraint appointments_sem_conflito
    exclude using gist (professional_id with =, tsrange(inicio, fim) with &&)
    where (status not in ('faltou', 'remarcado'))
);

create table public.tasks (
  id                uuid primary key default gen_random_uuid(),
  titulo            text not null check (length(trim(titulo)) > 0),
  nota              text,
  responsavel_role  public.user_role not null,          -- setor responsável
  prazo             date,
  prioridade        public.task_priority not null default 'media',
  feita             boolean not null default false,
  feita_em          timestamptz,
  patient_id        uuid references public.patients(id) on delete set null,
  lead_id           uuid references public.leads(id) on delete set null,
  created_by        uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 5. Índices
-- ---------------------------------------------------------------------
create index patients_nome_trgm      on public.patients using gin (nome extensions.gin_trgm_ops);
create index patients_telefone       on public.patients (telefone_digits);
create index patients_status         on public.patients (status);
create index patients_ultima_visita  on public.patients (ultima_visita);
create index patients_nascimento_md  on public.patients ((extract(month from nascimento)), (extract(day from nascimento)));

create index leads_etapa             on public.leads (etapa);
create index leads_proximo_contato   on public.leads (proximo_contato) where etapa not in ('fechado', 'perdido');
create index leads_created_at        on public.leads (created_at);
create index lead_events_lead        on public.lead_events (lead_id, em);

create index appointments_data       on public.appointments (data, hora);
create index appointments_patient    on public.appointments (patient_id);
create index appointments_status     on public.appointments (status);

create index tasks_setor_abertas     on public.tasks (responsavel_role) where not feita;
create index tasks_prazo             on public.tasks (prazo) where not feita;


-- ---------------------------------------------------------------------
-- 6. Gatilhos (automações)
-- ---------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_updated     before update on public.profiles     for each row execute function public.set_updated_at();
create trigger patients_updated     before update on public.patients     for each row execute function public.set_updated_at();
create trigger leads_updated        before update on public.leads        for each row execute function public.set_updated_at();
create trigger appointments_updated before update on public.appointments for each row execute function public.set_updated_at();
create trigger tasks_updated        before update on public.tasks        for each row execute function public.set_updated_at();

-- Leads: marca a data da mudança de etapa
create function public.leads_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.etapa is distinct from old.etapa then
    new.etapa_atualizada_em := now();
  end if;
  return new;
end $$;

create trigger leads_stage_time before update on public.leads
  for each row execute function public.leads_before_update();

-- Leads: registra o histórico do funil
create function public.leads_log_stage()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.lead_events (lead_id, de, para, por) values (new.id, null, new.etapa, auth.uid());
  elsif new.etapa is distinct from old.etapa then
    insert into public.lead_events (lead_id, de, para, por) values (new.id, old.etapa, new.etapa, auth.uid());
  end if;
  return null;
end $$;

create trigger leads_stage_log after insert or update of etapa on public.leads
  for each row execute function public.leads_log_stage();

-- Agenda: marca a hora da mudança de status
create function public.appointments_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    new.status_atualizado_em := now();
  end if;
  return new;
end $$;

create trigger appointments_status_time before update on public.appointments
  for each row execute function public.appointments_before_update();

-- Agenda: efeitos em leads e pacientes
--   * agendar uma avaliação move o lead para "agendado"
--   * concluir uma consulta atualiza a última visita do paciente
create function public.appointments_effects()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.lead_id is not null then
    update public.leads
       set etapa = 'agendado'
     where id = new.lead_id and etapa in ('novo', 'contato');
  end if;

  if new.status = 'concluido'
     and new.patient_id is not null
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    update public.patients
       set ultima_visita = greatest(coalesce(ultima_visita, new.data), new.data),
           status = case when status in ('retorno', 'inativo') then 'ativo' else status end
     where id = new.patient_id;
  end if;

  return null;
end $$;

create trigger appointments_side_effects after insert or update of status on public.appointments
  for each row execute function public.appointments_effects();

-- Tarefas: data de conclusão
create function public.tasks_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.feita and (tg_op = 'INSERT' or not old.feita) then
    new.feita_em := now();
  elsif not new.feita then
    new.feita_em := null;
  end if;
  return new;
end $$;

create trigger tasks_done_time before insert or update on public.tasks
  for each row execute function public.tasks_before_write();

-- Converte um lead em paciente (uso: supabase.rpc('convert_lead_to_patient', { p_lead_id }))
create function public.convert_lead_to_patient(p_lead_id uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  l   public.leads;
  pid uuid;
begin
  select * into l from public.leads where id = p_lead_id;
  if not found then
    raise exception 'Lead não encontrado ou sem permissão de acesso';
  end if;
  if l.patient_id is not null then
    return l.patient_id;
  end if;

  insert into public.patients (nome, telefone, tratamento, observacoes)
  values (l.nome, l.telefone, l.interesse, l.observacoes)
  returning id into pid;

  update public.leads set patient_id = pid, etapa = 'fechado' where id = p_lead_id;
  return pid;
end $$;

revoke execute on function public.convert_lead_to_patient(uuid) from public, anon;
grant  execute on function public.convert_lead_to_patient(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 7. Regras de acesso (RLS)
-- ---------------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.professionals enable row level security;
alter table public.patients      enable row level security;
alter table public.leads         enable row level security;
alter table public.lead_events   enable row level security;
alter table public.appointments  enable row level security;
alter table public.tasks         enable row level security;

-- Permissões de tabela: só usuários logados; anônimo nunca acessa.
revoke all on public.profiles, public.professionals, public.patients, public.leads,
              public.lead_events, public.appointments, public.tasks from anon;

grant select, insert, update, delete on public.patients, public.leads, public.appointments,
                                        public.tasks, public.professionals to authenticated;
grant select, insert, update          on public.profiles to authenticated;
grant select                          on public.lead_events to authenticated;

-- profiles: todo mundo da equipe vê nomes e setores; só gestores alteram
create policy profiles_select on public.profiles for select to authenticated
  using ((select public.is_staff()));
create policy profiles_insert on public.profiles for insert to authenticated
  with check ((select public.is_manager()));
create policy profiles_update on public.profiles for update to authenticated
  using ((select public.is_manager())) with check ((select public.is_manager()));

-- professionals: equipe lê; gestores gerenciam
create policy professionals_select on public.professionals for select to authenticated
  using ((select public.is_staff()));
create policy professionals_write on public.professionals for all to authenticated
  using ((select public.is_manager())) with check ((select public.is_manager()));

-- patients: CRC, Recepção, Gerente e Proprietária; exclusão só gestores
create policy patients_select on public.patients for select to authenticated
  using ((select public.is_staff()));
create policy patients_insert on public.patients for insert to authenticated
  with check ((select public.is_staff()));
create policy patients_update on public.patients for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create policy patients_delete on public.patients for delete to authenticated
  using ((select public.is_manager()));

-- leads: CRC, Gerente e Proprietária (Recepção não acessa); exclusão só gestores
create policy leads_select on public.leads for select to authenticated
  using ((select public.has_any_role(array['crc', 'gerente', 'dona']::public.user_role[])));
create policy leads_insert on public.leads for insert to authenticated
  with check ((select public.has_any_role(array['crc', 'gerente', 'dona']::public.user_role[])));
create policy leads_update on public.leads for update to authenticated
  using ((select public.has_any_role(array['crc', 'gerente', 'dona']::public.user_role[])))
  with check ((select public.has_any_role(array['crc', 'gerente', 'dona']::public.user_role[])));
create policy leads_delete on public.leads for delete to authenticated
  using ((select public.is_manager()));

-- lead_events: leitura para quem vê leads; gravação só pelo gatilho
create policy lead_events_select on public.lead_events for select to authenticated
  using ((select public.has_any_role(array['crc', 'gerente', 'dona']::public.user_role[])));

-- appointments: os quatro perfis; exclusão só gestores
create policy appointments_select on public.appointments for select to authenticated
  using ((select public.is_staff()));
create policy appointments_insert on public.appointments for insert to authenticated
  with check ((select public.is_staff()));
create policy appointments_update on public.appointments for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create policy appointments_delete on public.appointments for delete to authenticated
  using ((select public.is_manager()));

-- tasks: gestores veem todas; os demais veem as do próprio setor e as que criaram
create policy tasks_select on public.tasks for select to authenticated
  using (
    (select public.is_manager())
    or responsavel_role = (select public.app_role())
    or created_by = (select auth.uid())
  );
create policy tasks_insert on public.tasks for insert to authenticated
  with check ((select public.is_staff()) and created_by = (select auth.uid()));
create policy tasks_update on public.tasks for update to authenticated
  using (
    (select public.is_manager())
    or responsavel_role = (select public.app_role())
    or created_by = (select auth.uid())
  )
  with check (
    (select public.is_manager())
    or responsavel_role = (select public.app_role())
    or created_by = (select auth.uid())
  );
create policy tasks_delete on public.tasks for delete to authenticated
  using ((select public.is_manager()) or created_by = (select auth.uid()));


-- ---------------------------------------------------------------------
-- 8. Dashboard (Dentista (Proprietária) e Gerente Operacional)
--
-- Views com security_invoker: respeitam o RLS de quem consulta.
-- Cada view traz "where public.is_manager()", então CRC e Recepção
-- recebem resultado vazio.
-- Uso no app:  supabase.from('vw_dash_kpis').select('*').single()
-- ---------------------------------------------------------------------

-- 8.1 Indicadores do dia (uma linha)
create or replace view public.vw_dash_kpis with (security_invoker = true) as
select
  (select count(*) from public.appointments a
    where a.data = public.today_br() and a.status <> 'remarcado')                         as consultas_hoje,
  (select count(*) from public.appointments a
    where a.data = public.today_br()
      and a.status in ('confirmado', 'chegou', 'atendimento', 'concluido'))                as confirmadas_hoje,
  (select count(*) from public.appointments a
    where a.data between public.today_br() and public.today_br() + 6
      and a.status in ('agendado', 'confirmado'))                                          as consultas_proximos_7d,
  (select count(*) from public.appointments a
    where a.data between public.today_br() and public.today_br() + 6
      and a.status = 'agendado')                                                           as sem_confirmacao_7d,
  (select count(*) from public.appointments a
    where a.data between public.today_br() - 30 and public.today_br()
      and a.status = 'faltou')                                                             as faltas_30d,
  (select round(100.0 * count(*) filter (where a.status = 'concluido')
                / nullif(count(*) filter (where a.status in ('concluido', 'faltou')), 0), 1)
     from public.appointments a
    where a.data between public.today_br() - 30 and public.today_br())                     as taxa_comparecimento_30d,
  (select count(*) from public.leads l
    where l.etapa not in ('fechado', 'perdido'))                                           as leads_abertos,
  (select count(*) from public.leads l
    where l.created_at >= now() - interval '7 days')                                       as leads_novos_7d,
  (select count(*) from public.leads l
    where l.etapa not in ('fechado', 'perdido')
      and l.proximo_contato < public.today_br())                                           as leads_contato_atrasado,
  (select round(100.0 * count(*) filter (where l.etapa = 'fechado')
                / nullif(count(*), 0), 1)
     from public.leads l
    where l.etapa in ('fechado', 'perdido')
      and l.etapa_atualizada_em >= now() - interval '90 days')                             as conversao_90d,
  (select count(*) from public.patients p
    where p.status in ('ativo', 'tratamento'))                                             as pacientes_ativos,
  (select count(*) from public.patients p
    where p.created_at >= now() - interval '30 days')                                      as pacientes_novos_30d,
  (select count(*) from public.patients p
    where p.status = 'retorno'
       or (p.status in ('ativo', 'tratamento')
           and p.ultima_visita < public.today_br() - 180))                                 as pacientes_para_reativar,
  (select count(*) from public.tasks t where not t.feita)                                  as tarefas_abertas,
  (select count(*) from public.tasks t
    where not t.feita and t.prazo < public.today_br())                                     as tarefas_atrasadas
where public.is_manager();

-- 8.2 Funil de leads por etapa (inclui etapas vazias, na ordem do funil)
create or replace view public.vw_dash_funil with (security_invoker = true) as
select s.etapa, count(l.id) as qtd
from unnest(enum_range(null::public.lead_stage)) with ordinality as s(etapa, ord)
left join public.leads l on l.etapa = s.etapa
where public.is_manager()
group by s.etapa, s.ord
order by s.ord;

-- 8.3 Origem dos leads e conversão por canal
create or replace view public.vw_dash_leads_origem with (security_invoker = true) as
select
  l.origem,
  count(*)                                                       as total,
  count(*) filter (where l.etapa = 'fechado')                    as fechados,
  count(*) filter (where l.etapa = 'perdido')                    as perdidos,
  count(*) filter (where l.etapa not in ('fechado', 'perdido'))  as abertos,
  round(100.0 * count(*) filter (where l.etapa = 'fechado')
        / nullif(count(*) filter (where l.etapa in ('fechado', 'perdido')), 0), 1) as taxa_conversao
from public.leads l
where public.is_manager()
group by l.origem
order by total desc;

-- 8.4 Agenda dos últimos 6 meses (volume, faltas e taxa de falta)
create or replace view public.vw_dash_agenda_mensal with (security_invoker = true) as
select
  m.mes::date as mes,
  count(a.id) filter (where a.status <> 'remarcado')   as total,
  count(a.id) filter (where a.status = 'concluido')    as concluidas,
  count(a.id) filter (where a.status = 'faltou')       as faltas,
  round(100.0 * count(a.id) filter (where a.status = 'faltou')
        / nullif(count(a.id) filter (where a.status in ('concluido', 'faltou')), 0), 1) as taxa_falta
from generate_series(
       date_trunc('month', public.today_br()::timestamp) - interval '5 months',
       date_trunc('month', public.today_br()::timestamp),
       interval '1 month') as m(mes)
left join public.appointments a on date_trunc('month', a.data::timestamp) = m.mes
where public.is_manager()
group by m.mes
order by m.mes;

-- 8.5 Próximos 7 dias: carga e confirmações pendentes
create or replace view public.vw_dash_proximos_dias with (security_invoker = true) as
select
  d.dia::date as dia,
  count(a.id) filter (where a.status in ('agendado', 'confirmado')) as consultas,
  count(a.id) filter (where a.status = 'confirmado')                as confirmadas,
  count(a.id) filter (where a.status = 'agendado')                  as aguardando_confirmacao
from generate_series(
       public.today_br()::timestamp,
       (public.today_br() + 6)::timestamp,
       interval '1 day') as d(dia)
left join public.appointments a on a.data = d.dia::date
where public.is_manager()
group by d.dia
order by d.dia;

-- 8.6 Tarefas por setor
create or replace view public.vw_dash_tarefas_setor with (security_invoker = true) as
select
  r.setor,
  count(t.id) filter (where not t.feita)                                           as abertas,
  count(t.id) filter (where not t.feita and t.prazo < public.today_br())           as atrasadas,
  count(t.id) filter (where t.feita and t.feita_em >= now() - interval '30 days')  as concluidas_30d
from unnest(enum_range(null::public.user_role)) with ordinality as r(setor, ord)
left join public.tasks t on t.responsavel_role = r.setor
where public.is_manager()
group by r.setor, r.ord
order by r.ord;

-- 8.7 Leads que precisam de atenção (contato vencido ou parados há 7+ dias)
create or replace view public.vw_dash_leads_atencao with (security_invoker = true) as
select
  l.id, l.nome, l.telefone, l.origem, l.interesse, l.etapa, l.proximo_contato,
  (public.today_br() - (l.etapa_atualizada_em at time zone 'America/Sao_Paulo')::date) as dias_na_etapa
from public.leads l
where public.is_manager()
  and l.etapa not in ('fechado', 'perdido')
  and (l.proximo_contato < public.today_br()
       or l.etapa_atualizada_em < now() - interval '7 days')
order by l.proximo_contato nulls last, l.etapa_atualizada_em;

-- 8.8 Pacientes para reativar (retorno pendente ou 180+ dias sem visita)
create or replace view public.vw_dash_reativacao with (security_invoker = true) as
select
  p.id, p.nome, p.telefone, p.tratamento, p.status, p.ultima_visita,
  (public.today_br() - p.ultima_visita) as dias_sem_visita
from public.patients p
where public.is_manager()
  and (p.status = 'retorno'
       or (p.status in ('ativo', 'tratamento') and p.ultima_visita < public.today_br() - 180))
order by p.ultima_visita nulls first;

-- 8.9 Aniversariantes dos próximos 7 dias
create or replace view public.vw_dash_aniversariantes with (security_invoker = true) as
select
  p.id, p.nome, p.telefone, p.nascimento,
  (nb.prox - public.today_br())                                           as dias_ate,
  (extract(year from nb.prox)::int - extract(year from p.nascimento)::int) as idade_que_faz
from public.patients p
cross join lateral (
  select case when c.c1 >= public.today_br() then c.c1 else c.c2 end as prox
  from (
    select
      (p.nascimento + make_interval(years => y.n))::date     as c1,
      (p.nascimento + make_interval(years => y.n + 1))::date as c2
    from (
      select extract(year from public.today_br())::int - extract(year from p.nascimento)::int as n
    ) y
  ) c
) nb
where public.is_manager()
  and p.nascimento is not null
  and p.status <> 'inativo'
  and nb.prox - public.today_br() <= 7
order by dias_ate, p.nome;

-- Permissões das views: apenas usuários logados (o filtro de gestor está na própria view)
revoke all on
  public.vw_dash_kpis, public.vw_dash_funil, public.vw_dash_leads_origem, public.vw_dash_agenda_mensal,
  public.vw_dash_proximos_dias, public.vw_dash_tarefas_setor, public.vw_dash_leads_atencao,
  public.vw_dash_reativacao, public.vw_dash_aniversariantes
  from anon;
grant select on
  public.vw_dash_kpis, public.vw_dash_funil, public.vw_dash_leads_origem, public.vw_dash_agenda_mensal,
  public.vw_dash_proximos_dias, public.vw_dash_tarefas_setor, public.vw_dash_leads_atencao,
  public.vw_dash_reativacao, public.vw_dash_aniversariantes
  to authenticated;


-- ---------------------------------------------------------------------
-- 9. Tempo real (o app recebe mudanças sem recarregar)
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table
  public.patients, public.leads, public.appointments, public.tasks;


-- ---------------------------------------------------------------------
-- 10. Criar os perfis de acesso
--
-- Passo a passo:
--   a) Em Authentication > Users > Add user, crie 4 usuários (e-mail + senha),
--      marcando "Auto Confirm User".
--   b) Copie o UUID de cada um e troque os valores abaixo.
--   c) Execute este bloco (descomente antes de rodar).
-- ---------------------------------------------------------------------
-- insert into public.profiles (id, nome, role) values
--   ('UUID-DO-USUARIO-CRC',        'CRC',                 'crc'),
--   ('UUID-DO-USUARIO-GERENTE',    'Gerente Operacional', 'gerente'),
--   ('UUID-DO-USUARIO-PROPRIETARIA',       'Dentista (Proprietária)',     'dona'),
--   ('UUID-DO-USUARIO-RECEPCAO',   'Recepcionista',       'recepcao');

-- Profissional inicial da agenda
insert into public.professionals (nome, especialidade) values ('Dentista (Proprietária)', 'Clínica geral');


-- ---------------------------------------------------------------------
-- 11. Testes rápidos (opcional)
--   select * from public.vw_dash_kpis;          -- logado como Proprietária/Gerente: 1 linha
--   select * from public.vw_dash_kpis;          -- logado como CRC/Recepção: vazio
--   select * from public.leads;                 -- Recepção: vazio (sem acesso)
-- ---------------------------------------------------------------------
