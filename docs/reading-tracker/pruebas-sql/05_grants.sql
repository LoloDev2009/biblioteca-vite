-- Permisos de las tablas PREEXISTENTES (las que ya tenía tu proyecto antes de
-- migration_12). Se corre UNA vez, antes de la migración. A propósito NO se
-- vuelve a correr después: las tablas nuevas tienen que andar solo con los
-- GRANT que trae migration_12.sql, como pasa en Supabase desde el 30/10/2026.
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated;
