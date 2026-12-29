-- Ejecutar en el SQL Editor de Supabase (después de migration_11.sql).
--
-- Reading Tracker: seguimiento de lecturas, sesiones de lectura y objetivo
-- diario de minutos.
--
-- Principios de diseño:
--   * NO se crea una tabla paralela de "lecturas en curso": se EXTIENDE
--     `lecturas`, que ya es la fuente de verdad por (libro, perfil). Así la
--     puntuación, la reseña y el estado "leído" del catálogo no se duplican.
--   * Compatible hacia atrás: todas las filas existentes (y las que sigue
--     insertando scripts/python/cargar_lecturas.py con solo libro+perfil)
--     quedan con estado 'terminado', que es lo que significaban hasta ahora.
--   * No se borra ni se modifica ninguna columna existente.
--   * Es idempotente: se puede correr más de una vez sin romper nada.
--
-- Cosas que se calculan en la app y NO se guardan (para no duplicar):
--   * porcentaje de progreso = pagina_actual / libros.paginas
--   * el total de páginas vive solo en libros.paginas

-- ============================================================
-- 1. lecturas: columnas de seguimiento
-- ============================================================
alter table lecturas add column if not exists estado text not null default 'terminado';
alter table lecturas add column if not exists fecha_inicio date;
alter table lecturas add column if not exists fecha_fin date;
alter table lecturas add column if not exists pagina_actual integer;
alter table lecturas add column if not exists formato text;

alter table lecturas drop constraint if exists lecturas_estado_valido;
alter table lecturas add constraint lecturas_estado_valido
  check (estado in ('por_leer', 'leyendo', 'terminado'));

alter table lecturas drop constraint if exists lecturas_formato_valido;
alter table lecturas add constraint lecturas_formato_valido
  check (formato is null or formato in ('fisico', 'ebook'));

alter table lecturas drop constraint if exists lecturas_pagina_actual_valida;
alter table lecturas add constraint lecturas_pagina_actual_valida
  check (pagina_actual is null or pagina_actual >= 0);

alter table lecturas drop constraint if exists lecturas_fechas_coherentes;
alter table lecturas add constraint lecturas_fechas_coherentes
  check (fecha_fin is null or fecha_inicio is null or fecha_fin >= fecha_inicio);

-- Solo un libro terminado puede tener fecha de finalización.
alter table lecturas drop constraint if exists lecturas_fin_solo_terminado;
alter table lecturas add constraint lecturas_fin_solo_terminado
  check (estado = 'terminado' or fecha_fin is null);

-- NOTA: `fecha_lectura` (columna vieja) no se usa en el tracker. Las filas
-- migradas por migration_10.sql tienen ahí la fecha en que se corrió esa
-- migración, no la fecha real de lectura, así que no es confiable para
-- estadísticas por mes. El tracker usa `fecha_fin`; las lecturas viejas
-- quedan con fecha_fin = null ("sin fecha") y no se inventa ninguna.

create index if not exists idx_lecturas_user_id on lecturas (user_id);
create index if not exists idx_lecturas_perfil_estado on lecturas (perfil_id, estado);

-- Que la página actual no supere el total de páginas del libro (si se
-- conoce). Un CHECK no puede mirar otra tabla, por eso es un trigger. Solo
-- valida cuando cambia pagina_actual, para no bloquear otras ediciones
-- (por ejemplo la reseña) si después se corrigió libros.paginas.
create or replace function validar_pagina_actual()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  total integer;
begin
  if new.pagina_actual is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.pagina_actual is not distinct from old.pagina_actual then
    return new;
  end if;
  select paginas into total from libros where id = new.libro_id;
  if total is not null and new.pagina_actual > total then
    raise exception 'La página actual (%) supera el total de páginas del libro (%).', new.pagina_actual, total
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validar_pagina_actual on lecturas;
create trigger trg_validar_pagina_actual
  before insert or update on lecturas
  for each row execute function validar_pagina_actual();

-- ============================================================
-- 2. sesiones_lectura: historial de sesiones
--
--    Cuelga de `lecturas` (que ya identifica libro + perfil), así que no
--    repite libro_id ni perfil_id. Las páginas leídas y la velocidad son
--    columnas generadas: no pueden quedar inconsistentes con los datos.
-- ============================================================
create table if not exists sesiones_lectura (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  lectura_id uuid not null references lecturas(id) on delete cascade,
  -- Día local del lector en que empezó la sesión (la app lo calcula con la
  -- fecha del dispositivo, no en UTC).
  fecha date not null,
  -- Opcionales: el registro manual no tiene horas, el cronómetro sí.
  inicio_en timestamptz,
  fin_en timestamptz,
  pagina_inicial integer not null check (pagina_inicial >= 0),
  pagina_final integer not null,
  -- Tiempo real de lectura, SIN contar las pausas (fin_en - inicio_en puede
  -- ser mayor si hubo pausas). Tope de 24 h para frenar errores de carga.
  duracion_segundos integer not null check (duracion_segundos between 1 and 86400),
  paginas_leidas integer generated always as (pagina_final - pagina_inicial) stored,
  paginas_por_hora numeric generated always as (
    round((pagina_final - pagina_inicial) * 3600.0 / nullif(duracion_segundos, 0), 2)
  ) stored,
  notas text,
  origen text not null default 'manual' check (origen in ('manual', 'cronometro')),
  creado_en timestamptz not null default now(),
  constraint sesiones_paginas_coherentes check (pagina_final >= pagina_inicial),
  constraint sesiones_horas_coherentes check (inicio_en is null or fin_en is null or fin_en >= inicio_en)
);

create index if not exists idx_sesiones_lectura_fecha on sesiones_lectura (lectura_id, fecha desc);
create index if not exists idx_sesiones_user_fecha on sesiones_lectura (user_id, fecha);

drop trigger if exists trg_user_sesiones_lectura on sesiones_lectura;
create trigger trg_user_sesiones_lectura before insert on sesiones_lectura
  for each row execute function set_user_id();

create or replace function validar_pagina_final_sesion()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  total integer;
begin
  select l.paginas into total
  from lecturas lec join libros l on l.id = lec.libro_id
  where lec.id = new.lectura_id;
  if total is not null and new.pagina_final > total then
    raise exception 'La página final (%) supera el total de páginas del libro (%).', new.pagina_final, total
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validar_pagina_final_sesion on sesiones_lectura;
create trigger trg_validar_pagina_final_sesion
  before insert or update on sesiones_lectura
  for each row execute function validar_pagina_final_sesion();

alter table sesiones_lectura enable row level security;

drop policy if exists "acceso por usuario" on sesiones_lectura;
create policy "acceso por usuario" on sesiones_lectura for all
  using (user_id = auth.uid() and cuenta_esta_activa(user_id))
  with check (
    user_id = auth.uid()
    and cuenta_esta_activa(user_id)
    -- la sesión solo puede colgar de una lectura del mismo usuario
    and exists (select 1 from lecturas l where l.id = lectura_id and l.user_id = auth.uid())
  );

-- ============================================================
-- 3. objetivos_lectura: objetivo diario de minutos, por perfil
--
--    Se guarda como HISTORIAL (vigente_desde) y no como un único valor:
--    si hoy pasás de 30 a 60 minutos, los días anteriores se siguen
--    evaluando contra 30 y la racha de objetivos cumplidos no se rompe
--    retroactivamente. El objetivo de un día D es la fila con
--    vigente_desde más reciente que sea <= D.
-- ============================================================
create table if not exists objetivos_lectura (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  perfil_id uuid not null references perfiles(id) on delete cascade,
  minutos_diarios integer not null check (minutos_diarios between 1 and 1440),
  vigente_desde date not null,
  creado_en timestamptz not null default now(),
  unique (perfil_id, vigente_desde)
);

create index if not exists idx_objetivos_user_id on objetivos_lectura (user_id);

drop trigger if exists trg_user_objetivos_lectura on objetivos_lectura;
create trigger trg_user_objetivos_lectura before insert on objetivos_lectura
  for each row execute function set_user_id();

alter table objetivos_lectura enable row level security;

drop policy if exists "acceso por usuario" on objetivos_lectura;
create policy "acceso por usuario" on objetivos_lectura for all
  using (user_id = auth.uid() and cuenta_esta_activa(user_id))
  with check (
    user_id = auth.uid()
    and cuenta_esta_activa(user_id)
    -- el perfil tiene que ser del mismo usuario
    and exists (select 1 from perfiles p where p.id = perfil_id and p.user_id = auth.uid())
  );

-- ============================================================
-- 4. Funciones (security invoker: corren con los permisos y la RLS de
--    quien las llama, así que nunca pueden tocar datos de otro usuario).
-- ============================================================

-- Empieza (o agenda) la lectura de un libro para un perfil.
--   * Si no existía la lectura: la crea con el estado pedido.
--   * Si existía 'por_leer' y se pide 'leyendo': la promueve.
--   * Si ya estaba 'leyendo', o se pide 'por_leer' sobre algo existente:
--     devuelve la fila tal cual (idempotente, sirve ante doble clic).
--   * Si el libro ya está 'terminado' para ese perfil y se pide empezarlo:
--     error. Hay una sola lectura por libro y perfil; para volver a abrirla
--     la app usa una acción explícita de "reabrir".
create or replace function iniciar_lectura(
  p_libro_id uuid,
  p_perfil_id uuid,
  p_estado text default 'leyendo',
  p_fecha_inicio date default null,
  p_formato text default null
)
returns lecturas
language plpgsql
set search_path = public
as $$
declare
  v_lectura lecturas%rowtype;
begin
  if p_estado not in ('por_leer', 'leyendo') then
    raise exception 'Estado inválido para iniciar una lectura: %', p_estado using errcode = '22023';
  end if;

  -- Con RLS, si el libro o el perfil no son del usuario no se ven y esto falla.
  perform 1 from libros where id = p_libro_id;
  if not found then
    raise exception 'Libro no encontrado' using errcode = 'P0002';
  end if;
  perform 1 from perfiles where id = p_perfil_id;
  if not found then
    raise exception 'Perfil no encontrado' using errcode = 'P0002';
  end if;

  select * into v_lectura from lecturas
  where libro_id = p_libro_id and perfil_id = p_perfil_id
  for update;

  if not found then
    insert into lecturas (libro_id, perfil_id, estado, fecha_inicio, formato, pagina_actual)
    values (
      p_libro_id, p_perfil_id, p_estado,
      case when p_estado = 'leyendo' then coalesce(p_fecha_inicio, current_date) end,
      p_formato,
      case when p_estado = 'leyendo' then 0 end
    )
    returning * into v_lectura;
    return v_lectura;
  end if;

  if p_estado = 'leyendo' then
    if v_lectura.estado = 'terminado' then
      raise exception 'Este libro ya está terminado para este perfil.' using errcode = '23505';
    end if;
    if v_lectura.estado = 'por_leer' then
      update lecturas set
        estado = 'leyendo',
        fecha_inicio = coalesce(p_fecha_inicio, current_date),
        pagina_actual = coalesce(pagina_actual, 0),
        formato = coalesce(p_formato, formato)
      where id = v_lectura.id
      returning * into v_lectura;
    end if;
  end if;

  return v_lectura;
end;
$$;

-- Registra una sesión y actualiza la lectura en la MISMA transacción, para
-- que una sesión guardada nunca deje el progreso desactualizado (ni al revés).
--   * pagina_actual solo sube (greatest): cargar a mano una sesión vieja no
--     hace retroceder el progreso.
--   * por_leer pasa a leyendo; un libro terminado no cambia de estado.
--   * fecha_inicio retrocede si se carga una sesión anterior a la registrada.
create or replace function registrar_sesion_lectura(
  p_lectura_id uuid,
  p_fecha date,
  p_pagina_inicial integer,
  p_pagina_final integer,
  p_duracion_segundos integer,
  p_inicio_en timestamptz default null,
  p_fin_en timestamptz default null,
  p_notas text default null,
  p_origen text default 'manual'
)
returns sesiones_lectura
language plpgsql
set search_path = public
as $$
declare
  v_lectura lecturas%rowtype;
  v_sesion sesiones_lectura%rowtype;
begin
  select * into v_lectura from lecturas where id = p_lectura_id for update;
  if not found then
    raise exception 'Lectura no encontrada' using errcode = 'P0002';
  end if;

  insert into sesiones_lectura (
    lectura_id, fecha, inicio_en, fin_en,
    pagina_inicial, pagina_final, duracion_segundos, notas, origen
  )
  values (
    p_lectura_id, p_fecha, p_inicio_en, p_fin_en,
    p_pagina_inicial, p_pagina_final, p_duracion_segundos,
    nullif(btrim(p_notas), ''), p_origen
  )
  returning * into v_sesion;

  update lecturas set
    pagina_actual = greatest(coalesce(pagina_actual, 0), p_pagina_final),
    estado = case when estado = 'por_leer' then 'leyendo' else estado end,
    fecha_inicio = case
      when fecha_inicio is null then least(p_fecha, coalesce(fecha_fin, p_fecha))
      else least(fecha_inicio, p_fecha)
    end
  where id = p_lectura_id;

  return v_sesion;
end;
$$;

revoke execute on function iniciar_lectura(uuid, uuid, text, date, text) from public;
revoke execute on function registrar_sesion_lectura(uuid, date, integer, integer, integer, timestamptz, timestamptz, text, text) from public;
grant execute on function iniciar_lectura(uuid, uuid, text, date, text) to authenticated;
grant execute on function registrar_sesion_lectura(uuid, date, integer, integer, integer, timestamptz, timestamptz, text, text) to authenticated;

-- ============================================================
-- 5. Permisos de la API
--
--    Desde el 30/10/2026 Supabase ya NO otorga permisos automáticos sobre las
--    tablas nuevas del esquema public: sin un GRANT explícito, la app recibe
--    "permission denied" (42501) aunque la RLS esté bien. Las tablas que ya
--    existían (libros, lecturas, perfiles…) conservan los suyos, y las
--    columnas nuevas de `lecturas` los heredan.
--    Solo se habilita a `authenticated` (usuarios logueados) y a
--    `service_role` (scripts del servidor). `anon` NO tiene acceso. La RLS
--    sigue decidiendo qué filas ve cada usuario.
-- ============================================================
grant select, insert, update, delete on sesiones_lectura to authenticated, service_role;
grant select, insert, update, delete on objetivos_lectura to authenticated, service_role;
