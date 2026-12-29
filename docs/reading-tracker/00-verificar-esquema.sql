-- Reading Tracker — verificación del esquema real.
-- Solo LEE información del catálogo de Postgres: no modifica nada.
-- Ejecutar en Supabase → SQL Editor. Si el editor muestra solo el resultado
-- de la última consulta, corré cada bloque por separado.

-- 1) Columnas de las tablas que importan para el tracker.
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('libros', 'lecturas', 'perfiles')
order by table_name, ordinal_position;

-- 2) Constraints (únicos, claves foráneas, checks).
select conrelid::regclass as tabla, conname, pg_get_constraintdef(oid) as definicion
from pg_constraint
where connamespace = 'public'::regnamespace
  and conrelid::regclass::text in ('libros', 'lecturas', 'perfiles')
order by 1, 2;

-- 3) Índices.
select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in ('libros', 'lecturas', 'perfiles')
order by 1, 2;

-- 4) Políticas RLS y si RLS está activado.
select tablename, policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

select relname as tabla, relrowsecurity as rls_activado
from pg_class
where relnamespace = 'public'::regnamespace and relkind = 'r'
order by relname;

-- 5) Triggers sobre las tablas de datos.
select event_object_table as tabla, trigger_name, action_timing, event_manipulation
from information_schema.triggers
where trigger_schema = 'public'
order by 1, 2;

-- 6) Funciones propias.
select proname as funcion, prosecdef as security_definer
from pg_proc
where pronamespace = 'public'::regnamespace
order by 1;

-- 7) Cuántos datos hay (solo conteos; sirve para dimensionar y para
--    saber cuántas lecturas viejas tienen fecha poco confiable).
select
  (select count(*) from libros)                        as libros,
  (select count(*) from libros where paginas is null)  as libros_sin_paginas,
  (select count(*) from perfiles)                      as perfiles,
  (select count(*) from lecturas)                      as lecturas;

-- 8) Permisos (GRANT) sobre las tablas del tracker y las que ya existen.
--    Sirve para confirmar que `authenticated` puede operar y que `anon` no.
select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type) as permisos
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('libros', 'lecturas', 'perfiles', 'sesiones_lectura', 'objetivos_lectura')
  and grantee in ('anon', 'authenticated', 'service_role')
group by table_name, grantee
order by table_name, grantee;
