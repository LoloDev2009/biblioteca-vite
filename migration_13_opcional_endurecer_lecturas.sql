-- OPCIONAL pero recomendado. Ejecutar en el SQL Editor de Supabase después
-- de migration_12.sql.
--
-- Cierra un hueco que ya existía en `lecturas` y que el tracker vuelve más
-- relevante: la política RLS actual solo verifica que `user_id` sea el del
-- usuario logueado, pero no que el `libro_id` y el `perfil_id` de la fila
-- también sean suyos. Quien conociera el UUID de un libro o un perfil ajeno
-- podría insertar una lectura apuntando a él. Los UUID no se pueden adivinar,
-- así que el riesgo es bajo, pero "los datos de un perfil no se mezclan" es un
-- requisito del tracker y esto lo garantiza a nivel de base de datos.
--
-- Qué hace: un trigger rechaza insertar/modificar una lectura cuyo libro o
-- perfil no pertenezcan al mismo usuario que la lectura.
--
-- No cambia ningún dato ni ninguna política existente. Es idempotente.
-- Compatible con scripts/python/cargar_lecturas.py (usa la service role pero
-- siempre con libros y perfiles del mismo usuario).

create or replace function validar_pertenencia_lectura()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.libro_id is not null
     and not exists (select 1 from libros where id = new.libro_id and user_id = new.user_id) then
    raise exception 'El libro no pertenece a este usuario.' using errcode = '42501';
  end if;
  if new.perfil_id is not null
     and not exists (select 1 from perfiles where id = new.perfil_id and user_id = new.user_id) then
    raise exception 'El perfil no pertenece a este usuario.' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- El nombre empieza con "trg_v..." para que corra DESPUÉS de trg_user_lecturas,
-- que es el que completa user_id cuando el cliente no lo manda (los triggers
-- del mismo momento se ejecutan en orden alfabético).
drop trigger if exists trg_validar_pertenencia_lectura on lecturas;
create trigger trg_validar_pertenencia_lectura
  before insert or update of libro_id, perfil_id, user_id on lecturas
  for each row execute function validar_pertenencia_lectura();
