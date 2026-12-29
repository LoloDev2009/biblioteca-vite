-- Solo para probar en un Postgres LOCAL (no correr en Supabase, ahí ya existe).
-- Simula lo mínimo de Supabase que usa el proyecto: roles, auth.users y auth.uid().
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  created_at timestamptz not null default now()
);
-- Igual que Supabase: toma el usuario del JWT. Acepta tanto el claim suelto
-- (lo usan las pruebas SQL) como el JSON `request.jwt.claims` (lo setea PostgREST).
create or replace function auth.uid() returns uuid language sql stable as
$$ select coalesce(
     nullif(current_setting('request.jwt.claim.sub', true), ''),
     nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub'
   )::uuid $$;

grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
