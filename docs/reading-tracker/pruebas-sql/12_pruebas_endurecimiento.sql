-- Pruebas de migration_13_opcional_endurecer_lecturas.sql
\set ON_ERROR_STOP on
\set QUIET on
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.expect_err(stmt text, expected text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin execute stmt; ok := true;
  exception when others then
    if sqlstate <> expected then
      raise exception 'FALLO: se esperaba SQLSTATE % pero llegó % (%) en: %', expected, sqlstate, sqlerrm, stmt;
    end if;
  end;
  if ok then raise exception 'FALLO: se esperaba error % pero anduvo: %', expected, stmt; end if;
end $$;

begin;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ declare r lecturas; begin
  perform pg_temp.expect_err($q$ insert into lecturas (libro_id, perfil_id) values ('b0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1') $q$, '42501');  -- libro ajeno
  perform pg_temp.expect_err($q$ insert into lecturas (libro_id, perfil_id) values ('a0000000-0000-0000-0000-0000000000b2', 'b0000000-0000-0000-0000-0000000000a1') $q$, '42501');  -- perfil ajeno
  perform pg_temp.expect_err($q$ update lecturas set libro_id = 'b0000000-0000-0000-0000-0000000000b1' where id = 'a0000000-0000-0000-0000-0000000000c1' $q$, '42501');
  -- lo legítimo sigue andando: insert viejo, RPC y edición de reseña
  insert into lecturas (libro_id, perfil_id) values ('a0000000-0000-0000-0000-0000000000b2', 'a0000000-0000-0000-0000-0000000000a1') returning * into r;
  assert r.estado = 'terminado', 'T10: insert legítimo';
  r := iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1');
  perform registrar_sesion_lectura(r.id, '2026-12-10', 0, 10, 600);
  update lecturas set resena = 'bien' where id = 'a0000000-0000-0000-0000-0000000000c1';
end $$;
reset role;
-- insert tipo service-role (sin RLS) con user_id explícito: coherente anda, incoherente no
insert into lecturas (user_id, libro_id, perfil_id) values ('b0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000a1');
do $$ begin
  perform pg_temp.expect_err($q$ insert into lecturas (user_id, libro_id, perfil_id) values ('a0000000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1') $q$, '42501');
end $$;
rollback;
\echo OK T10 migration_13: lecturas no puede apuntar a libros/perfiles ajenos
