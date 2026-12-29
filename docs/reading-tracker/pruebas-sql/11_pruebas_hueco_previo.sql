-- Demuestra el hueco que ya existía en `lecturas` ANTES de migration_13:
-- un usuario puede crear una lectura apuntando al libro de otro.
\set ON_ERROR_STOP on
\set QUIET on
begin;
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', true);
set local role authenticated;
do $$ begin
  insert into lecturas (libro_id, perfil_id) values ('b0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1');
  raise notice 'HUECO CONFIRMADO: sin migration_13, A pudo crear una lectura sobre el libro de B';
end $$;
rollback;
