-- Ejecutar esto en el SQL Editor de Supabase (Project > SQL Editor > New query)
-- Esquema completo y al día (incluye migration_2.sql a migration_12.sql y la
-- migration_13 opcional), con
-- autenticación desde el principio: cada usuario autenticado tiene su propia
-- biblioteca, completamente aislada de las demás. Si ya tenías una base
-- creada de antes, NO corras esto: usá las migraciones (migration_2.sql en
-- adelante, en orden) sobre tu base real.

create extension if not exists unaccent;

create table libros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  titulo text not null,
  autor text,
  portada_url text,
  genero text,
  isbn text,
  estante text,
  editorial text,
  favorito boolean not null default false,
  anio_publicacion integer,
  ejemplares_totales integer,
  notas text,
  descripcion text,
  paginas integer,
  idioma text,
  saga text,
  numero_saga numeric,
  creado_en timestamptz default now()
);

create table prestamos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  libro_id uuid references libros(id) on delete cascade,
  nombre_persona text not null,
  contacto text,
  fecha_prestamo date not null default current_date,
  fecha_limite date,
  fecha_devolucion date,
  notas text,
  creado_en timestamptz default now()
);

create table wishlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  titulo text not null,
  autor text,
  portada_url text,
  genero text,
  isbn text,
  editorial text,
  notas text,
  creado_en timestamptz default now()
);

create table tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  nombre text not null
);
create unique index tags_nombre_usuario_unico on tags (user_id, nombre);

create table libro_tags (
  user_id uuid not null references auth.users(id),
  libro_id uuid references libros(id) on delete cascade,
  tag_id uuid references tags(id) on delete cascade,
  primary key (libro_id, tag_id)
);

-- Perfiles de lectura: personas de tu casa (ej. "Yo", "Mamá", "Papá") que
-- no necesitan cuenta propia, solo sirven para marcar quién leyó cada libro.
create table perfiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  nombre text not null,
  creado_en timestamptz default now()
);
create unique index perfiles_nombre_usuario_unico on perfiles (user_id, nombre);

-- lecturas es la ÚNICA fuente de verdad sobre si un libro fue leído: existe
-- una fila para (libro_id, perfil_id) si y solo si ese perfil lo leyó. No hay
-- ningún "leído/puntuación/reseña general" a nivel libro — cada perfil tiene
-- su propia puntuación y reseña acá.
create table lecturas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  libro_id uuid references libros(id) on delete cascade,
  perfil_id uuid references perfiles(id) on delete cascade,
  fecha_lectura date default current_date,
  puntuacion numeric,
  resena text,
  unique (libro_id, perfil_id)
);

-- Índices útiles para búsqueda/filtro
create index idx_libros_titulo on libros using gin (to_tsvector('spanish', titulo));
create index idx_libros_autor on libros (autor);
create index idx_libros_genero on libros (genero);
create index idx_libros_user_id on libros (user_id);
create index idx_prestamos_libro_id on prestamos (libro_id);

-- Búsqueda multi-campo, sin distinguir mayúsculas ni acentos.
create or replace function buscar_libros(termino text)
returns setof libros
language sql
stable
as $$
  select *
  from libros
  where
    unaccent(lower(titulo)) like '%' || unaccent(lower(termino)) || '%'
    or unaccent(lower(coalesce(autor, ''))) like '%' || unaccent(lower(termino)) || '%'
    or unaccent(lower(coalesce(isbn, ''))) like '%' || unaccent(lower(termino)) || '%'
    or unaccent(lower(coalesce(saga, ''))) like '%' || unaccent(lower(termino)) || '%'
    or unaccent(lower(coalesce(genero, ''))) like '%' || unaccent(lower(termino)) || '%'
    or unaccent(lower(coalesce(idioma, ''))) like '%' || unaccent(lower(termino)) || '%'
    or unaccent(lower(coalesce(notas, ''))) like '%' || unaccent(lower(termino)) || '%'
$$;

-- ============================================================
-- Cuentas: permite desactivar el acceso de un usuario puntual sin
-- borrarle nada (lo usa el panel de super-admin). Se crea sola para
-- cada usuario nuevo que se registre.
-- ============================================================
create table cuentas (
  user_id uuid primary key references auth.users(id) on delete cascade,
  activa boolean not null default true,
  creado_en timestamptz default now()
);

alter table cuentas enable row level security;
create policy "ver mi propia cuenta" on cuentas for select using (user_id = auth.uid());

create or replace function crear_cuenta_para_nuevo_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into cuentas (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger trg_crear_cuenta after insert on auth.users
  for each row execute function crear_cuenta_para_nuevo_usuario();

create or replace function cuenta_esta_activa(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select activa from cuentas where user_id = uid), true)
$$;

-- ============================================================
-- Trigger: si el cliente no manda user_id al insertar, se completa
-- solo con el usuario logueado.
-- ============================================================
create or replace function set_user_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is null then
    new.user_id := auth.uid();
  end if;
  return new;
end;
$$;

create trigger trg_user_libros before insert on libros for each row execute function set_user_id();
create trigger trg_user_prestamos before insert on prestamos for each row execute function set_user_id();
create trigger trg_user_wishlist before insert on wishlist for each row execute function set_user_id();
create trigger trg_user_tags before insert on tags for each row execute function set_user_id();
create trigger trg_user_libro_tags before insert on libro_tags for each row execute function set_user_id();
create trigger trg_user_perfiles before insert on perfiles for each row execute function set_user_id();
create trigger trg_user_lecturas before insert on lecturas for each row execute function set_user_id();

-- ============================================================
-- RLS: cada usuario ve y edita solo lo suyo, y solo si su cuenta
-- está activa.
-- ============================================================
alter table libros enable row level security;
alter table prestamos enable row level security;
alter table wishlist enable row level security;
alter table tags enable row level security;
alter table libro_tags enable row level security;
alter table perfiles enable row level security;
alter table lecturas enable row level security;

create policy "acceso por usuario" on libros for all
  using (user_id = auth.uid() and cuenta_esta_activa(user_id))
  with check (user_id = auth.uid() and cuenta_esta_activa(user_id));
create policy "acceso por usuario" on prestamos for all
  using (user_id = auth.uid() and cuenta_esta_activa(user_id))
  with check (user_id = auth.uid() and cuenta_esta_activa(user_id));
create policy "acceso por usuario" on wishlist for all
  using (user_id = auth.uid() and cuenta_esta_activa(user_id))
  with check (user_id = auth.uid() and cuenta_esta_activa(user_id));
create policy "acceso por usuario" on tags for all
  using (user_id = auth.uid() and cuenta_esta_activa(user_id))
  with check (user_id = auth.uid() and cuenta_esta_activa(user_id));
create policy "acceso por usuario" on libro_tags for all
  using (user_id = auth.uid() and cuenta_esta_activa(user_id))
  with check (user_id = auth.uid() and cuenta_esta_activa(user_id));
create policy "acceso por usuario" on perfiles for all
  using (user_id = auth.uid() and cuenta_esta_activa(user_id))
  with check (user_id = auth.uid() and cuenta_esta_activa(user_id));
create policy "acceso por usuario" on lecturas for all
  using (user_id = auth.uid() and cuenta_esta_activa(user_id))
  with check (user_id = auth.uid() and cuenta_esta_activa(user_id));

-- ============================================================
-- Super-admin (vos, el dueño de la plataforma). Sin policies: solo se
-- administra a mano por SQL, nunca desde la app.
-- ============================================================
create table super_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  creado_en timestamptz default now()
);
alter table super_admins enable row level security;

create or replace function es_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from super_admins where user_id = auth.uid())
$$;

create or replace function admin_listar_usuarios()
returns table (
  user_id uuid,
  email text,
  activa boolean,
  creado_en timestamptz,
  cantidad_libros bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    u.id as user_id,
    u.email,
    c.activa,
    u.created_at as creado_en,
    (select count(*) from libros l where l.user_id = u.id) as cantidad_libros
  from auth.users u
  join cuentas c on c.user_id = u.id
  where es_super_admin()
  order by u.created_at desc
$$;

create or replace function admin_set_usuario_activo(user_id_param uuid, nueva_activa boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not es_super_admin() then
    raise exception 'No autorizado';
  end if;
  update cuentas set activa = nueva_activa where user_id = user_id_param;
end;
$$;

-- ============================================================
-- READING TRACKER (equivale a migration_12.sql + migration_13_opcional_*.sql)
-- Si cambiás algo en esas migraciones, replicalo acá: este archivo es la
-- instalación desde cero y tiene que quedar igual al resultado de correr todas.
-- ============================================================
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

-- ---- Endurecimiento de `lecturas` (migration_13_opcional_endurecer_lecturas.sql):
-- una lectura no puede apuntar al libro o al perfil de otro usuario.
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

-- ============================================================
-- Permisos de la API para TODAS las tablas y funciones.
-- Desde el 30/10/2026 Supabase ya no los otorga solo en las tablas nuevas del
-- esquema public: sin esto, la app recibe "permission denied". `anon` (sin
-- sesión) no recibe nada; la RLS sigue decidiendo qué filas ve cada usuario.
-- ============================================================
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

-- ============================================================
-- Después de correr esto y de registrarte en la app, convertite en
-- super-admin (con tu User UID de Authentication → Users):
--
--   insert into super_admins (user_id) values ('TU_USER_ID');
-- ============================================================
