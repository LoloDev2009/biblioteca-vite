-- DESHACER el Reading Tracker (revierte migration_12.sql y migration_13_opcional_*.sql).
-- Solo para emergencias. Ejecutar en el SQL Editor de Supabase.
--
-- ⚠️  LEÉ ESTO ANTES:
--   1. Primero volvé a desplegar la versión ANTERIOR de la app. Si no, la app nueva falla al faltar las tablas.
--   2. Se BORRA todo el seguimiento: sesiones, objetivos diarios, y las lecturas que están "por leer" o
--      "leyendo" (esos estados no existían antes: si se conservaran, la app vieja las mostraría como LEÍDAS).
--   3. Las lecturas TERMINADAS se conservan tal cual (con su puntuación y reseña). Se pierden solo las
--      columnas nuevas de ellas (fecha de inicio/fin, página actual, formato).
--   4. No se puede deshacer el deshacer. Si dudás, exportá antes las tablas lecturas y sesiones_lectura.
--
-- Probado: después de migrar y deshacer, el esquema queda idéntico al original.

begin;

-- Funciones (primero: devuelven el tipo de las tablas, así que las tablas no se pueden borrar antes)
drop function if exists registrar_sesion_lectura(uuid, date, integer, integer, integer, timestamptz, timestamptz, text, text);
drop function if exists iniciar_lectura(uuid, uuid, text, date, text);

-- Endurecimiento (migration_13) y validaciones del tracker
drop trigger if exists trg_validar_pertenencia_lectura on lecturas;
drop function if exists validar_pertenencia_lectura();
drop trigger if exists trg_validar_pagina_actual on lecturas;
drop function if exists validar_pagina_actual();

-- Tablas nuevas (arrastran sus políticas, índices y triggers)
drop table if exists sesiones_lectura;
drop table if exists objetivos_lectura;
drop function if exists validar_pagina_final_sesion();

-- Lecturas que solo existen en el modelo nuevo
delete from lecturas where estado <> 'terminado';

-- Índices y columnas nuevas de `lecturas` (al borrar las columnas caen sus restricciones)
drop index if exists idx_lecturas_user_id;
drop index if exists idx_lecturas_perfil_estado;
alter table lecturas drop column if exists estado;
alter table lecturas drop column if exists fecha_inicio;
alter table lecturas drop column if exists fecha_fin;
alter table lecturas drop column if exists pagina_actual;
alter table lecturas drop column if exists formato;

commit;
