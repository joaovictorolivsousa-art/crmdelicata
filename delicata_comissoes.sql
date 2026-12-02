-- =====================================================================
-- Delicata CRM — Agendamento completo + Comissões
-- Rode DEPOIS de todos os outros scripts (incluindo delicata_procedimentos.sql).
-- Pode ser executado mais de uma vez.
--
-- Regra de comissão (quem GANHA = quem AGENDOU, campo appointments.created_by):
--   1) Compareceu: consulta com situação Chegou / Em atendimento / Concluído.
--      Comissão = % de comparecimento x valor do procedimento agendado.
--   2) Compareceu e fechou: o paciente tem orçamento APROVADO até N dias depois
--      da consulta (N = "janela de fechamento", padrão 30). Cada orçamento é
--      creditado à última consulta em que o paciente compareceu antes da aprovação.
--      Comissão = % de fechamento x valor líquido do orçamento (itens - desconto).
--   As duas comissões se somam. Faltou / Remarcado / ainda não atendido = R$ 0.
-- =====================================================================

-- 1) Dados do agendamento (como na tela do sistema antigo)
alter table public.appointments
  add column if not exists procedure_id uuid references public.procedures(id) on delete set null,
  add column if not exists valor        numeric(12,2) check (valor is null or valor >= 0),
  add column if not exists categoria    text,
  add column if not exists tabela       text not null default 'PARTICULAR',
  add column if not exists atendimento  text not null default 'ATEND. CLINICO';

-- 2) Quem agendou não pode ser forjado: no INSERT vale sempre o usuário logado;
--    no UPDATE só Dra. Raquel/Gerente podem trocar.
create or replace function public.appointments_guard_agendou()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.created_by := auth.uid(); end if;
  elsif new.created_by is distinct from old.created_by and not public.is_manager() then
    new.created_by := old.created_by;
  end if;
  return new;
end $$;

drop trigger if exists appointments_guard_agendou on public.appointments;
create trigger appointments_guard_agendou before insert or update on public.appointments
  for each row execute function public.appointments_guard_agendou();

-- 3) Percentuais por usuário (só Dra. Raquel e Gerente enxergam e alteram)
create table if not exists public.commission_rules (
  profile_id     uuid primary key references public.profiles(id) on delete cascade,
  pct_compareceu numeric(5,2) not null default 0 check (pct_compareceu between 0 and 100),
  pct_fechou     numeric(5,2) not null default 0 check (pct_fechou between 0 and 100),
  ativo          boolean not null default true,
  updated_at     timestamptz not null default now()
);

create table if not exists public.commission_settings (
  id           boolean primary key default true check (id),
  janela_dias  integer not null default 30 check (janela_dias between 0 and 365)
);
insert into public.commission_settings (id) values (true) on conflict do nothing;

drop trigger if exists commission_rules_updated on public.commission_rules;
create trigger commission_rules_updated before update on public.commission_rules
  for each row execute function public.set_updated_at();

alter table public.commission_rules    enable row level security;
alter table public.commission_settings enable row level security;
revoke all on public.commission_rules, public.commission_settings from anon, authenticated;
grant select, insert, update, delete on public.commission_rules to authenticated;
grant select, update on public.commission_settings to authenticated;

drop policy if exists comm_rules_all on public.commission_rules;
create policy comm_rules_all on public.commission_rules for all to authenticated
  using ((select public.is_manager())) with check ((select public.is_manager()));
drop policy if exists comm_settings_select on public.commission_settings;
create policy comm_settings_select on public.commission_settings for select to authenticated
  using ((select public.is_manager()));
drop policy if exists comm_settings_update on public.commission_settings;
create policy comm_settings_update on public.commission_settings for update to authenticated
  using ((select public.is_manager())) with check ((select public.is_manager()));

-- 4) Relatório: uma linha por agendamento do período (só Dra. Raquel/Gerente recebem linhas)
create or replace function public.commission_report(p_from date, p_to date)
returns table (
  appointment_id      uuid,
  data                date,
  hora                time,
  paciente            text,
  procedimento        text,
  status              text,
  agendou_id          uuid,
  agendou_nome        text,
  valor               numeric,
  compareceu          boolean,
  valor_fechado       numeric,
  pct_compareceu      numeric,
  pct_fechou          numeric,
  comissao_compareceu numeric,
  comissao_fechou     numeric,
  comissao_total      numeric
)
language sql stable security definer set search_path = '' as $$
  with cfg as (
    select coalesce((select janela_dias from public.commission_settings limit 1), 30) as janela
  ),
  att as (
    select a.id, a.patient_id, a.data, a.hora
    from public.appointments a
    where a.status in ('chegou', 'atendimento', 'concluido') and a.patient_id is not null
  ),
  bud as (
    select b.id, b.patient_id,
           (b.aprovado_em at time zone 'America/Sao_Paulo')::date as dia,
           greatest(coalesce((select sum(i.qtd * i.valor) from public.budget_items i where i.budget_id = b.id), 0) - b.desconto, 0) as total
    from public.budgets b
    where b.status = 'aprovado' and b.aprovado_em is not null
  ),
  link as (
    select distinct on (bud.id) bud.id as budget_id, att.id as appt_id, bud.total
    from bud
    join att on att.patient_id = bud.patient_id
            and att.data <= bud.dia
            and att.data >= bud.dia - (select janela from cfg)
    order by bud.id, att.data desc, att.hora desc
  ),
  closed as (
    select appt_id, sum(total) as total from link group by appt_id
  )
  select a.id, a.data, a.hora,
         coalesce(pt.nome, ld.nome, '—'),
         a.procedimento,
         a.status::text,
         a.created_by,
         pf.nome,
         coalesce(a.valor, 0),
         (a.status in ('chegou', 'atendimento', 'concluido')),
         coalesce(c.total, 0),
         coalesce(r.pct_compareceu, 0),
         coalesce(r.pct_fechou, 0),
         case when a.status in ('chegou', 'atendimento', 'concluido')
              then round(coalesce(a.valor, 0) * coalesce(r.pct_compareceu, 0) / 100, 2) else 0 end,
         round(coalesce(c.total, 0) * coalesce(r.pct_fechou, 0) / 100, 2),
         (case when a.status in ('chegou', 'atendimento', 'concluido')
               then round(coalesce(a.valor, 0) * coalesce(r.pct_compareceu, 0) / 100, 2) else 0 end)
           + round(coalesce(c.total, 0) * coalesce(r.pct_fechou, 0) / 100, 2)
  from public.appointments a
  left join public.patients pt on pt.id = a.patient_id
  left join public.leads ld on ld.id = a.lead_id
  left join public.profiles pf on pf.id = a.created_by
  left join public.commission_rules r on r.profile_id = a.created_by and r.ativo
  left join closed c on c.appt_id = a.id
  where (select public.is_manager())
    and a.data between p_from and p_to
    and a.status <> 'remarcado'
  order by a.data desc, a.hora desc;
$$;
revoke execute on function public.commission_report(date, date) from public, anon;
grant execute on function public.commission_report(date, date) to authenticated;

-- 5) A Dra. Letícia aparece na agenda do sistema antigo; cadastra se ainda não existir
insert into public.professionals (nome, especialidade)
select 'Dra. Letícia', null
where not exists (select 1 from public.professionals p where lower(p.nome) in ('dra. letícia', 'dra. leticia'));
