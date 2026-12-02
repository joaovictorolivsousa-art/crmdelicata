-- =====================================================================
-- Delicata CRM — Acesso restrito à rede da clínica (por IP)
-- Rode DEPOIS dos outros scripts. Pode ser executado mais de uma vez.
--
-- Como funciona:
--  * A restrição nasce DESLIGADA. Gerente e Dra. Raquel (Proprietária) ligam em Equipe > Acesso por localização.
--  * Ligada, quem NÃO é Gerente/Dra. Raquel só lê e grava dados se o IP da requisição estiver em allowed_ips.
--    Gerente e Dra. Raquel entram de qualquer lugar (e conseguem corrigir a lista se o IP da clínica mudar).
--  * O IP vem do cabeçalho cf-connecting-ip, que a plataforma do Supabase define em toda requisição.
--    (x-forwarded-for NÃO é usado: o cliente consegue forjá-lo.)
--  * Se o IP não puder ser identificado, o acesso é negado (falha fechada).
--  * Fora de requisições HTTP (SQL Editor, Realtime, manutenção) a regra não se aplica.
-- =====================================================================

create table if not exists public.allowed_ips (
  id          uuid primary key default gen_random_uuid(),
  ip          inet not null unique,           -- um IP (200.1.2.3) ou faixa (200.1.2.0/28)
  descricao   text,
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid() references public.profiles(id) on delete set null
);

create table if not exists public.access_settings (
  id                 boolean primary key default true check (id),
  restringir_por_ip  boolean not null default false
);
insert into public.access_settings (id) values (true) on conflict do nothing;

-- IP do cliente nesta requisição (null se não houver requisição HTTP ou cabeçalho válido)
create or replace function public.client_ip()
returns inet language plpgsql stable set search_path = '' as $$
declare h text := current_setting('request.headers', true); v text;
begin
  if h is null or h = '' then return null; end if;
  v := nullif(btrim((h::json) ->> 'cf-connecting-ip'), '');
  if v is null then return null; end if;
  return v::inet;
exception when others then return null;
end $$;

create or replace function public.location_allowed()
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare h text := current_setting('request.headers', true); cip inet;
begin
  if not coalesce((select restringir_por_ip from public.access_settings limit 1), false) then return true; end if;
  if public.is_manager() then return true; end if;
  if h is null or h = '' then return true; end if;     -- sem requisição HTTP (ex.: Realtime)
  cip := public.client_ip();
  if cip is null then return false; end if;
  return exists (select 1 from public.allowed_ips a where a.ip >>= cip);
end $$;

-- Toda política que usa is_staff() passa a exigir o local permitido
create or replace function public.is_staff()
returns boolean language sql stable set search_path = '' as $$
  select public.app_role() is not null and public.location_allowed()
$$;

-- Estado de acesso para o app decidir se mostra a tela de bloqueio
create or replace function public.access_status()
returns table (restrito boolean, bloqueado boolean, ip text, isento boolean)
language plpgsql stable security definer set search_path = '' as $$
declare r boolean; mgr boolean; cip inet; ok boolean;
begin
  r   := coalesce((select restringir_por_ip from public.access_settings limit 1), false);
  mgr := public.is_manager();
  cip := public.client_ip();
  ok  := cip is not null and exists (select 1 from public.allowed_ips a where a.ip >>= cip);
  return query select r, (r and not mgr and not ok), host(cip), mgr;
end $$;

revoke execute on function public.client_ip(), public.location_allowed(), public.access_status() from public, anon;
grant  execute on function public.client_ip(), public.location_allowed(), public.access_status() to authenticated;
grant  execute on function public.is_staff() to authenticated;

alter table public.allowed_ips     enable row level security;
alter table public.access_settings enable row level security;
revoke all on public.allowed_ips, public.access_settings from anon, authenticated;
grant select, insert, delete on public.allowed_ips to authenticated;
grant select, update on public.access_settings to authenticated;

drop policy if exists allowed_ips_all on public.allowed_ips;
create policy allowed_ips_all on public.allowed_ips for all to authenticated
  using ((select public.is_manager())) with check ((select public.is_manager()));
drop policy if exists access_settings_select on public.access_settings;
create policy access_settings_select on public.access_settings for select to authenticated
  using ((select public.is_manager()));
drop policy if exists access_settings_update on public.access_settings;
create policy access_settings_update on public.access_settings for update to authenticated
  using ((select public.is_manager())) with check ((select public.is_manager()));
