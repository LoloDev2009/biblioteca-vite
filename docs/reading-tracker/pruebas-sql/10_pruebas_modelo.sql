-- Pruebas del modelo de datos del Reading Tracker (migration_12.sql).
-- Para Postgres local con 00_stub_supabase + schema.sql + 05_grants + 06_fixtures.
-- Cada prueba corre dentro de una transacción que se revierte (rollback), así
-- que se pueden repetir. Cualquier fallo corta la ejecución con un mensaje.
\set ON_ERROR_STOP on
\set QUIET on

create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, true);
  execute 'set local role authenticated';
end $$;

-- Ejecuta una sentencia y exige que falle con el SQLSTATE esperado.
create or replace function pg_temp.expect_err(stmt text, expected text) returns void language plpgsql as $$
declare ok boolean := false;
begin
  begin
    execute stmt;
    ok := true;
  exception when others then
    if sqlstate <> expected then
      raise exception 'FALLO: se esperaba SQLSTATE % pero llegó % (%) en: %', expected, sqlstate, sqlerrm, stmt;
    end if;
  end;
  if ok then
    raise exception 'FALLO: se esperaba error % pero la sentencia anduvo: %', expected, stmt;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- T1. Compatibilidad hacia atrás
-- ---------------------------------------------------------------------------
begin;
do $$ declare r lecturas; begin
  select * into r from lecturas where id = 'a0000000-0000-0000-0000-0000000000c1';
  assert r.estado = 'terminado', 'T1: la lectura vieja debe quedar terminada';
  assert r.fecha_inicio is null and r.fecha_fin is null and r.pagina_actual is null and r.formato is null, 'T1: columnas nuevas null';
  assert r.puntuacion = 4.5 and r.resena = 'Muy bueno' and r.fecha_lectura = '2026-01-01', 'T1: datos viejos intactos';
end $$;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ declare r lecturas; begin
  -- igual que scripts/python/cargar_lecturas.py: solo libro + perfil
  insert into lecturas (libro_id, perfil_id)
  values ('a0000000-0000-0000-0000-0000000000b2', 'a0000000-0000-0000-0000-0000000000a1') returning * into r;
  assert r.estado = 'terminado', 'T1: insert viejo => terminado';
  assert r.user_id = 'a0000000-0000-0000-0000-000000000001', 'T1: user_id lo completa el trigger';
end $$;
rollback;
\echo OK T1 compatibilidad con filas e inserts existentes

-- ---------------------------------------------------------------------------
-- T2. iniciar_lectura
-- ---------------------------------------------------------------------------
begin;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ declare r lecturas; r2 lecturas; n int; begin
  r := iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1', 'leyendo', '2026-12-01', 'fisico');
  assert r.estado = 'leyendo' and r.fecha_inicio = '2026-12-01' and r.pagina_actual = 0 and r.formato = 'fisico', 'T2: leyendo nuevo';

  r2 := iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1');
  assert r2.id = r.id, 'T2: idempotente (misma fila)';
  select count(*) into n from lecturas where libro_id = 'a0000000-0000-0000-0000-0000000000b1' and perfil_id = 'a0000000-0000-0000-0000-0000000000a1';
  assert n = 1, 'T2: no se duplica la lectura';

  -- libro ya terminado (la lectura vieja) => error
  perform pg_temp.expect_err($q$ select iniciar_lectura('a0000000-0000-0000-0000-0000000000b3', 'a0000000-0000-0000-0000-0000000000a1') $q$, '23505');
  perform pg_temp.expect_err($q$ select iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1', 'terminado') $q$, '22023');

  -- por_leer y promoción a leyendo
  r := iniciar_lectura('a0000000-0000-0000-0000-0000000000b4', 'a0000000-0000-0000-0000-0000000000a1', 'por_leer');
  assert r.estado = 'por_leer' and r.fecha_inicio is null and r.pagina_actual is null, 'T2: por_leer';
  r2 := iniciar_lectura('a0000000-0000-0000-0000-0000000000b4', 'a0000000-0000-0000-0000-0000000000a1', 'por_leer');
  assert r2.id = r.id and r2.estado = 'por_leer', 'T2: por_leer idempotente';
  r2 := iniciar_lectura('a0000000-0000-0000-0000-0000000000b4', 'a0000000-0000-0000-0000-0000000000a1', 'leyendo', '2026-12-05', 'ebook');
  assert r2.id = r.id and r2.estado = 'leyendo' and r2.fecha_inicio = '2026-12-05' and r2.pagina_actual = 0 and r2.formato = 'ebook', 'T2: promoción';

  -- otro perfil, mismo libro => otra lectura (separación por perfil)
  r2 := iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a2');
  assert r2.id <> r.id, 'T2: cada perfil tiene su lectura';
end $$;
rollback;
\echo OK T2 iniciar_lectura (nueva, idempotente, terminado, por_leer, perfiles)

-- ---------------------------------------------------------------------------
-- T3. registrar_sesion_lectura
-- ---------------------------------------------------------------------------
begin;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ declare lec lecturas; s sesiones_lectura; r lecturas; begin
  lec := iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1', 'leyendo', '2026-12-10');

  s := registrar_sesion_lectura(lec.id, '2026-12-10', 0, 30, 3600, null, null, '  una nota  ', 'manual');
  assert s.paginas_leidas = 30 and s.paginas_por_hora = 30.00, 'T3: 30 págs en 1 h = 30 pph';
  assert s.notas = 'una nota', 'T3: notas recortadas';
  assert s.user_id = 'a0000000-0000-0000-0000-000000000001', 'T3: user_id del trigger';
  select * into r from lecturas where id = lec.id;
  assert r.pagina_actual = 30, 'T3: la lectura avanza con la sesión';

  s := registrar_sesion_lectura(lec.id, '2026-12-11', 30, 40, 1200);
  assert s.paginas_por_hora = 30.00, 'T3: 10 págs en 20 min = 30 pph';
  select * into r from lecturas where id = lec.id;
  assert r.pagina_actual = 40, 'T3: progreso 40';

  -- sesión vieja cargada a mano: no hace retroceder el progreso, sí la fecha de inicio
  s := registrar_sesion_lectura(lec.id, '2026-12-09', 5, 10, 600);
  select * into r from lecturas where id = lec.id;
  assert r.pagina_actual = 40, 'T3: el progreso no retrocede';
  assert r.fecha_inicio = '2026-12-09', 'T3: fecha_inicio retrocede';

  -- cronómetro: con horas y pausa (duración < fin - inicio)
  s := registrar_sesion_lectura(lec.id, '2026-12-12', 40, 55, 1500, '2026-12-12 20:00-03', '2026-12-12 20:35-03', null, 'cronometro');
  assert s.origen = 'cronometro' and s.duracion_segundos = 1500 and s.paginas_por_hora = 36.00, 'T3: cronómetro';

  -- validaciones
  perform pg_temp.expect_err(format($q$ select registrar_sesion_lectura(%L, '2026-12-13', 290, 301, 600) $q$, lec.id), '23514');   -- pasa del total
  perform pg_temp.expect_err(format($q$ select registrar_sesion_lectura(%L, '2026-12-13', 50, 60, 0) $q$, lec.id), '23514');       -- duración 0
  perform pg_temp.expect_err(format($q$ select registrar_sesion_lectura(%L, '2026-12-13', 50, 60, 86401) $q$, lec.id), '23514');   -- > 24 h
  perform pg_temp.expect_err(format($q$ select registrar_sesion_lectura(%L, '2026-12-13', 60, 50, 600) $q$, lec.id), '23514');     -- final < inicial
  perform pg_temp.expect_err(format($q$ select registrar_sesion_lectura(%L, '2026-12-13', -1, 5, 600) $q$, lec.id), '23514');     -- inicial negativa
  perform pg_temp.expect_err(format($q$ select registrar_sesion_lectura(%L, '2026-12-13', 50, 60, 600, '2026-12-13 10:00-03', '2026-12-13 09:00-03') $q$, lec.id), '23514'); -- fin < inicio
  perform pg_temp.expect_err(format($q$ select registrar_sesion_lectura(%L, '2026-12-13', 50, 60, 600, null, null, null, 'otro') $q$, lec.id), '23514');
  perform pg_temp.expect_err($q$ select registrar_sesion_lectura('a0000000-0000-0000-0000-00000000ffff', '2026-12-13', 0, 5, 60) $q$, 'P0002');
  select * into r from lecturas where id = lec.id;
  assert r.pagina_actual = 55, 'T3: las sesiones rechazadas no tocaron la lectura';
  assert (select count(*) from sesiones_lectura where lectura_id = lec.id) = 4, 'T3: solo 4 sesiones válidas';
end $$;
rollback;
\echo OK T3 registrar_sesion_lectura (cálculos, progreso, validaciones, atomicidad)

begin;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ declare lec lecturas; r lecturas; begin
  -- por_leer => leyendo al registrar una sesión
  lec := iniciar_lectura('a0000000-0000-0000-0000-0000000000b4', 'a0000000-0000-0000-0000-0000000000a1', 'por_leer');
  perform registrar_sesion_lectura(lec.id, '2026-12-03', 0, 12, 900);
  select * into r from lecturas where id = lec.id;
  assert r.estado = 'leyendo' and r.fecha_inicio = '2026-12-03' and r.pagina_actual = 12, 'T3b: por_leer => leyendo';

  -- libro sin total de páginas: sin tope
  lec := iniciar_lectura('a0000000-0000-0000-0000-0000000000b2', 'a0000000-0000-0000-0000-0000000000a1');
  perform registrar_sesion_lectura(lec.id, '2026-12-03', 0, 5000, 3600);

  -- libro terminado: estado intacto; fecha_inicio no pasa de fecha_fin
  perform registrar_sesion_lectura('a0000000-0000-0000-0000-0000000000c1', '2026-12-12', 0, 20, 600);
  select * into r from lecturas where id = 'a0000000-0000-0000-0000-0000000000c1';
  assert r.estado = 'terminado' and r.fecha_inicio = '2026-12-12', 'T3b: terminado conserva estado';
end $$;
rollback;

begin;
do $$ declare r lecturas; begin
  update lecturas set fecha_fin = '2026-12-01' where id = 'a0000000-0000-0000-0000-0000000000c1';
end $$;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ declare r lecturas; begin
  -- sesión POSTERIOR a la fecha de fin, con fecha_inicio vacía: no debe violar fecha_fin >= fecha_inicio
  perform registrar_sesion_lectura('a0000000-0000-0000-0000-0000000000c1', '2026-12-12', 0, 20, 600);
  select * into r from lecturas where id = 'a0000000-0000-0000-0000-0000000000c1';
  assert r.fecha_inicio = '2026-12-01' and r.fecha_fin = '2026-12-01', 'T3b: borde fecha_fin';
end $$;
rollback;
\echo OK T3b estados y bordes

-- ---------------------------------------------------------------------------
-- T4. Restricciones de lecturas
-- ---------------------------------------------------------------------------
begin;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ declare lec lecturas; begin
  lec := iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1', 'leyendo', '2026-12-10');
  perform pg_temp.expect_err(format($q$ update lecturas set estado = 'x' where id = %L $q$, lec.id), '23514');
  perform pg_temp.expect_err(format($q$ update lecturas set formato = 'audiolibro' where id = %L $q$, lec.id), '23514');
  perform pg_temp.expect_err(format($q$ update lecturas set fecha_fin = '2026-12-20' where id = %L $q$, lec.id), '23514');              -- leyendo no tiene fin
  perform pg_temp.expect_err(format($q$ update lecturas set estado = 'terminado', fecha_fin = '2026-12-01' where id = %L $q$, lec.id), '23514'); -- fin < inicio
  perform pg_temp.expect_err(format($q$ update lecturas set pagina_actual = -1 where id = %L $q$, lec.id), '23514');
  perform pg_temp.expect_err(format($q$ update lecturas set pagina_actual = 301 where id = %L $q$, lec.id), '23514');                    -- libro de 300
  update lecturas set pagina_actual = 300, estado = 'terminado', fecha_fin = '2026-12-20', puntuacion = 5 where id = lec.id;
  assert (select estado from lecturas where id = lec.id) = 'terminado', 'T4: terminar OK';
end $$;
reset role;
-- si después se corrige libros.paginas a menos que el progreso, editar la reseña no se bloquea
update libros set paginas = 10 where id = 'a0000000-0000-0000-0000-0000000000b1';
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
update lecturas set resena = 'ok' where libro_id = 'a0000000-0000-0000-0000-0000000000b1' and perfil_id = 'a0000000-0000-0000-0000-0000000000a1';
rollback;
\echo OK T4 restricciones de lecturas

-- ---------------------------------------------------------------------------
-- T5. RLS: un usuario no puede ver ni tocar lo de otro
-- ---------------------------------------------------------------------------
begin;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ declare lec lecturas; begin
  lec := iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1', 'leyendo', '2026-12-10');
  perform registrar_sesion_lectura(lec.id, '2026-12-10', 0, 30, 3600);
  insert into objetivos_lectura (perfil_id, minutos_diarios, vigente_desde) values ('a0000000-0000-0000-0000-0000000000a1', 30, '2026-12-01');
  create temp table _lec as select lec.id as id;
  grant select on _lec to authenticated;
end $$;
reset role;
select pg_temp.as_user('b0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ declare lid uuid; n int; begin
  select id into lid from _lec;
  assert (select count(*) from sesiones_lectura) = 0, 'T5: B no ve sesiones de A';
  assert (select count(*) from lecturas) = 0, 'T5: B no ve lecturas de A';
  assert (select count(*) from objetivos_lectura) = 0, 'T5: B no ve objetivos de A';
  perform pg_temp.expect_err(format($q$ select registrar_sesion_lectura(%L, '2026-12-13', 0, 5, 60) $q$, lid), 'P0002');
  perform pg_temp.expect_err(format($q$ insert into sesiones_lectura (lectura_id, fecha, pagina_inicial, pagina_final, duracion_segundos) values (%L, '2026-12-13', 0, 5, 60) $q$, lid), '42501');
  perform pg_temp.expect_err(format($q$ insert into sesiones_lectura (user_id, lectura_id, fecha, pagina_inicial, pagina_final, duracion_segundos) values ('a0000000-0000-0000-0000-000000000001', %L, '2026-12-13', 0, 5, 60) $q$, lid), '42501');
  perform pg_temp.expect_err($q$ select iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000a1') $q$, 'P0002');  -- libro de A
  perform pg_temp.expect_err($q$ select iniciar_lectura('b0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1') $q$, 'P0002');  -- perfil de A
  perform pg_temp.expect_err($q$ insert into objetivos_lectura (perfil_id, minutos_diarios, vigente_desde) values ('a0000000-0000-0000-0000-0000000000a1', 10, '2026-12-01') $q$, '42501');
  update sesiones_lectura set notas = 'hack'; get diagnostics n = row_count;
  assert n = 0, 'T5: B no puede modificar sesiones de A';
  delete from sesiones_lectura; get diagnostics n = row_count;
  assert n = 0, 'T5: B no puede borrar sesiones de A';
  -- y B sí puede trabajar con lo suyo
  perform iniciar_lectura('b0000000-0000-0000-0000-0000000000b1', 'b0000000-0000-0000-0000-0000000000a1');
end $$;
reset role;
-- A sigue viendo lo suyo intacto
do $$ begin
  assert (select count(*) from sesiones_lectura) = 1 and (select notas from sesiones_lectura) is null, 'T5: lo de A quedó intacto';
end $$;
rollback;
\echo OK T5 RLS: aislamiento entre usuarios

-- ---------------------------------------------------------------------------
-- T6. Objetivos (historial por perfil)
-- ---------------------------------------------------------------------------
begin;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ begin
  insert into objetivos_lectura (perfil_id, minutos_diarios, vigente_desde) values ('a0000000-0000-0000-0000-0000000000a1', 30, '2026-12-01');
  perform pg_temp.expect_err($q$ insert into objetivos_lectura (perfil_id, minutos_diarios, vigente_desde) values ('a0000000-0000-0000-0000-0000000000a1', 40, '2026-12-01') $q$, '23505');
  -- editar el objetivo el mismo día = upsert
  insert into objetivos_lectura (perfil_id, minutos_diarios, vigente_desde) values ('a0000000-0000-0000-0000-0000000000a1', 45, '2026-12-01')
    on conflict (perfil_id, vigente_desde) do update set minutos_diarios = excluded.minutos_diarios;
  assert (select minutos_diarios from objetivos_lectura where perfil_id = 'a0000000-0000-0000-0000-0000000000a1') = 45, 'T6: upsert';
  -- cambio de objetivo en otra fecha = historial
  insert into objetivos_lectura (perfil_id, minutos_diarios, vigente_desde) values ('a0000000-0000-0000-0000-0000000000a1', 60, '2026-12-15');
  assert (select count(*) from objetivos_lectura where perfil_id = 'a0000000-0000-0000-0000-0000000000a1') = 2, 'T6: historial';
  perform pg_temp.expect_err($q$ insert into objetivos_lectura (perfil_id, minutos_diarios, vigente_desde) values ('a0000000-0000-0000-0000-0000000000a2', 0, '2026-12-01') $q$, '23514');
  perform pg_temp.expect_err($q$ insert into objetivos_lectura (perfil_id, minutos_diarios, vigente_desde) values ('a0000000-0000-0000-0000-0000000000a2', 1441, '2026-12-01') $q$, '23514');
  -- cada perfil tiene el suyo
  insert into objetivos_lectura (perfil_id, minutos_diarios, vigente_desde) values ('a0000000-0000-0000-0000-0000000000a2', 15, '2026-12-01');
  assert (select minutos_diarios from objetivos_lectura where perfil_id = 'a0000000-0000-0000-0000-0000000000a2') = 15, 'T6: objetivos por perfil';
end $$;
rollback;
\echo OK T6 objetivos diarios

-- ---------------------------------------------------------------------------
-- T7. Separación por perfil y borrado en cascada
-- ---------------------------------------------------------------------------
begin;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ declare l1 lecturas; l2 lecturas; begin
  l1 := iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1');
  l2 := iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a2');
  perform registrar_sesion_lectura(l1.id, '2026-12-10', 0, 30, 3600);
  perform registrar_sesion_lectura(l2.id, '2026-12-10', 0, 10, 3600);
  perform registrar_sesion_lectura(l2.id, '2026-12-11', 10, 20, 3600);
  insert into objetivos_lectura (perfil_id, minutos_diarios, vigente_desde) values ('a0000000-0000-0000-0000-0000000000a1', 30, '2026-12-01');
  -- consulta por perfil: nunca se mezclan
  assert (select coalesce(sum(s.paginas_leidas),0) from sesiones_lectura s join lecturas l on l.id = s.lectura_id where l.perfil_id = 'a0000000-0000-0000-0000-0000000000a1') = 30, 'T7: perfil 1 = 30';
  assert (select coalesce(sum(s.paginas_leidas),0) from sesiones_lectura s join lecturas l on l.id = s.lectura_id where l.perfil_id = 'a0000000-0000-0000-0000-0000000000a2') = 20, 'T7: perfil 2 = 20';
  -- borrar el perfil 1 arrastra SOLO lo suyo
  delete from perfiles where id = 'a0000000-0000-0000-0000-0000000000a1';
  assert (select count(*) from sesiones_lectura) = 2, 'T7: quedan las sesiones del perfil 2';
  assert (select count(*) from objetivos_lectura) = 0, 'T7: el objetivo del perfil 1 se fue';
  -- borrar un libro arrastra lectura y sesiones
  delete from libros where id = 'a0000000-0000-0000-0000-0000000000b1';
  assert (select count(*) from sesiones_lectura) = 0, 'T7: borrar libro borra sesiones';
end $$;
rollback;
\echo OK T7 separación por perfil y cascadas

-- ---------------------------------------------------------------------------
-- T8. Cuenta desactivada
-- ---------------------------------------------------------------------------
begin;
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ declare lec lecturas; begin
  lec := iniciar_lectura('a0000000-0000-0000-0000-0000000000b1', 'a0000000-0000-0000-0000-0000000000a1');
  perform registrar_sesion_lectura(lec.id, '2026-12-10', 0, 30, 3600);
end $$;
reset role;
update cuentas set activa = false where user_id = 'a0000000-0000-0000-0000-000000000001';
select pg_temp.as_user('a0000000-0000-0000-0000-000000000001') \g /dev/null
do $$ begin
  assert (select count(*) from sesiones_lectura) = 0, 'T8: cuenta inactiva no ve sesiones';
  perform pg_temp.expect_err($q$ select iniciar_lectura('a0000000-0000-0000-0000-0000000000b2', 'a0000000-0000-0000-0000-0000000000a1') $q$, 'P0002');
end $$;
rollback;
\echo OK T8 cuenta desactivada

\echo === TODAS LAS PRUEBAS DEL MODELO PASARON ===
