# Reading Tracker — Etapa 2: Diseño técnico

Estado: **diseño + migraciones probadas**. No se tocó ningún archivo de la aplicación (`src/`).
Lo agregado en esta etapa: `migration_12.sql`, `migration_13_opcional_endurecer_lecturas.sql`, este documento y
la batería de pruebas SQL en `docs/reading-tracker/pruebas-sql/`.

## 0. Decisiones confirmadas

| # | Decisión |
|---|---|
| 1 | Se **extiende la tabla `lecturas`** (no hay tabla paralela de seguimiento). |
| 2 | **Una lectura por libro y perfil** (se mantiene `unique (libro_id, perfil_id)`). No hay relecturas. |
| 3 | **Sin audiolibros.** Formatos permitidos: `fisico` y `ebook`. El progreso es siempre por páginas. |
| 4 | El cronómetro vive en **`localStorage`**: un solo dispositivo. |
| 5 | **Selector de perfil** dentro del tracker, recordado en el navegador. |

## 1. Cómo probé las migraciones (y qué NO pude probar)

Levanté un **Postgres 16 local**, simulé lo mínimo de Supabase (`auth.users`, `auth.uid()`, roles `anon` y
`authenticated`), apliqué `schema.sql` y cargué datos con una lectura "vieja". Después corrí `migration_12.sql`
y una batería de pruebas con dos usuarios distintos, una cuenta desactivada y casos borde.

Resultado: **todas las pruebas pasan**, incluso corriendo ambas migraciones por segunda vez (son idempotentes).
Para confirmar que las pruebas sirven, quité a propósito un control de seguridad de la política RLS y la prueba
correspondiente falló; al restaurarlo volvió a pasar.

**Esquema real verificado.** Comparé el resultado de `00-verificar-esquema.sql` en tu proyecto (columnas, constraints,
índices, políticas RLS, triggers y funciones de `libros`, `lecturas` y `perfiles`) con lo que asumí en la Etapa 1:
**coincide en todo**. Tu base tiene 343 libros, 5 perfiles y 285 lecturas, y la migración está pensada para esos datos.

Lo que sigue sin poder probarse desde acá: la API REST real de tu proyecto (PostgREST), tu versión exacta de Postgres
(las pruebas corrieron en la 16; Supabase usa la 15 y no usé nada exclusivo de la 16) y el comportamiento en un
navegador o celular. Eso queda para tus comprobaciones manuales de la Etapa 5.

Para repetir la prueba en una máquina con Postgres: `bash docs/reading-tracker/pruebas-sql/correr_pruebas.sh`
(crea y borra una base descartable `bib_test`; **no lo apuntes a Supabase**).

## 2. Modelo de datos

```
auth.users ─┬─< libros ──< lecturas >── perfiles ──< objetivos_lectura
            │               │  (libro + perfil)
            │               └──< sesiones_lectura
```

### 2.1 `lecturas` (extendida)

Columnas nuevas; todas las existentes quedan igual.

| Columna | Tipo | Notas |
|---|---|---|
| `estado` | text, not null, default `'terminado'` | `por_leer` · `leyendo` · `terminado` |
| `fecha_inicio` | date | null en `por_leer` |
| `fecha_fin` | date | solo si `estado = 'terminado'` (constraint) |
| `pagina_actual` | integer ≥ 0 | tope: `libros.paginas` si existe (trigger) |
| `formato` | text | `fisico` · `ebook` · null |

- **Por qué `default 'terminado'`:** hasta hoy una fila significaba "leído". Con ese default, las filas existentes y
  las que inserta `cargar_lecturas.py` (solo libro + perfil) conservan su significado sin tocarlas. Probado (T1).
- **Lo que no se guarda (se calcula):** el porcentaje (`pagina_actual / libros.paginas`) y el total de páginas, que
  sigue viviendo solo en `libros.paginas`.
- **`fecha_lectura` (vieja) no se usa:** las filas migradas por `migration_10.sql` tienen ahí la fecha de la
  migración, no la real. Las lecturas viejas quedan con `fecha_fin = null` ("sin fecha") y no se inventa ninguna.
- **Puntuación y reseña:** siguen en `puntuacion` y `resena`. Terminar una lectura en el tracker las escribe en la
  misma fila que ya edita la ficha del libro. Por eso la sincronización con el catálogo es automática y no hay
  nada duplicado.
- **Restricciones:** estado válido, formato válido, `pagina_actual ≥ 0`, `fecha_fin ≥ fecha_inicio`, y solo un
  libro terminado puede tener `fecha_fin`.
- **Índices nuevos:** `(user_id)` y `(perfil_id, estado)`.

Transiciones de estado:

```
 (nueva) ──iniciar──▶ leyendo ──terminar──▶ terminado
    │                    ▲  ◀──reabrir────────┘
    └──agendar──▶ por_leer ──empezar─┘         (terminado → por_leer no existe)
```

Reabrir un libro terminado borra `fecha_fin`, conserva puntuación, reseña y sesiones, y deja `pagina_actual` donde
estaba (el usuario puede ajustarla).

### 2.2 `sesiones_lectura` (nueva)

Cuelga de `lecturas` (que ya identifica libro **y** perfil), así que **no repite `libro_id` ni `perfil_id`**.

| Columna | Notas |
|---|---|
| `lectura_id` | FK `on delete cascade` |
| `fecha` | día **local** del lector (la app lo calcula con la fecha del dispositivo, no en UTC) |
| `inicio_en`, `fin_en` | timestamptz, opcionales (el registro manual no tiene horas) |
| `pagina_inicial`, `pagina_final` | `final ≥ inicial`; `final ≤ libros.paginas` si se conoce |
| `duracion_segundos` | 1 a 86 400. Es el tiempo **real de lectura, sin pausas** |
| `paginas_leidas` | **generada**: `final − inicial` |
| `paginas_por_hora` | **generada**: `round(páginas × 3600 / segundos, 2)` |
| `notas`, `origen` (`manual`/`cronometro`) | |

Las dos columnas calculadas las mantiene Postgres: nunca pueden quedar inconsistentes con los datos de la sesión.

### 2.3 `objetivos_lectura` (nueva): objetivo diario por perfil

Se guarda como **historial** (`vigente_desde`), no como un único valor. El objetivo de un día D es la fila con
`vigente_desde` más reciente que sea ≤ D. Así, subir el objetivo de 30 a 60 minutos hoy **no rompe retroactivamente**
la racha de días cumplidos. Un único objetivo vigente por perfil y día (`unique (perfil_id, vigente_desde)`);
editar el objetivo el mismo día es un `upsert`.

### 2.4 Funciones (probadas)

Ambas son `security invoker`: corren con los permisos y la RLS de quien llama, así que no pueden tocar datos ajenos.

- **`iniciar_lectura(libro, perfil, estado='leyendo', fecha_inicio, formato)`**: crea la lectura o promueve
  `por_leer → leyendo`. Es **idempotente** (doble toque no duplica). Si el libro ya está terminado para ese perfil
  devuelve error `23505`: reabrir es una acción explícita.
- **`registrar_sesion_lectura(lectura, fecha, pag_inicial, pag_final, duración, inicio_en, fin_en, notas, origen)`**:
  guarda la sesión **y** actualiza la lectura en una sola transacción. El progreso solo sube (cargar una sesión vieja
  no lo hace retroceder), `por_leer` pasa a `leyendo`, un libro terminado no cambia de estado y `fecha_inicio`
  retrocede si se carga una sesión anterior. Esto es clave para el cronómetro: no puede quedar "sesión guardada y
  progreso sin actualizar".

### 2.5 RLS y seguridad

- `sesiones_lectura` y `objetivos_lectura` usan la misma política que el resto (`user_id = auth.uid()` y cuenta
  activa) **más** una verificación en `with check`: la sesión solo puede colgar de una lectura del mismo usuario y el
  objetivo solo de un perfil del mismo usuario. Probado: un segundo usuario no ve, no modifica, no borra ni puede
  insertar sobre datos del primero, y una cuenta desactivada no ve nada.
- **Límite que conviene tener claro:** los perfiles no inician sesión, todos cuelgan de la misma cuenta. **RLS
  aísla cuentas entre sí, no perfiles dentro de una cuenta.** La separación entre perfiles la garantiza el modelo
  (cada sesión, objetivo y lectura pertenece a exactamente un perfil, y borrar un perfil arrastra solo lo suyo,
  probado) y que **toda consulta de la app filtre por el perfil seleccionado**.
- **Permisos de la API (GRANT), cambio de Supabase.** Desde el **30/10/2026** Supabase dejó de otorgar permisos
  automáticos sobre las tablas nuevas del esquema `public`: sin un `GRANT` explícito la app recibe
  `permission denied` (42501) aunque la RLS esté bien. Esto **afecta a tu proyecto** y mi primera versión de la
  migración no lo contemplaba (lo detecté al revisar la documentación de Supabase). `migration_12` ahora otorga
  `select/insert/update/delete` sobre `sesiones_lectura` y `objetivos_lectura` solo a `authenticated` y
  `service_role`; **`anon` no tiene acceso**. Las tablas existentes conservan sus permisos y las columnas nuevas de
  `lecturas` los heredan. Probado: las pruebas pasan usando únicamente esos `GRANT`, y fallan si se los quito.
- **`migration_13` (opcional, recomendada):** encontré, y **confirmé con una prueba**, que la política que ya existe
  en `lecturas` no verifica que el `libro_id`/`perfil_id` sean del mismo usuario: alguien que conociera un UUID ajeno
  podría crear una lectura apuntando a él. El riesgo real es bajo (los UUID no se adivinan), pero "los datos de un
  perfil no se mezclan" es un requisito, así que agrego un trigger que lo impide. No cambia datos ni políticas.

## 3. Cómo aplicarlo en Supabase (cuando llegue el momento)

1. (Ya hecho) `00-verificar-esquema.sql`. Después de la migración, volvé a correrlo: la consulta 8 muestra los permisos de las tablas nuevas.
2. Correr `migration_12.sql` en el SQL Editor. Es **aditiva** (no borra ni cambia columnas existentes).
3. Correr `migration_13_opcional_endurecer_lecturas.sql` (recomendado).
4. **Recién después** desplegar el frontend nuevo.

Ese orden importa: con la migración aplicada y el frontend viejo todo sigue funcionando igual (todas las filas son
`terminado`). Al revés, el frontend nuevo fallaría. Además, mientras haya pestañas con el frontend viejo abierto, una
lectura "Leyendo" creada desde el nuevo se vería como "leída" hasta que recarguen.

## 4. Definiciones de las métricas

Hay varias frases ambiguas en el pedido, así que las dejo explícitas. **Si alguna no es lo que querés, decímelo
ahora y la cambio antes de implementar.** Todo se calcula por perfil, a partir de sesiones y lecturas reales.

| Indicador | Definición |
|---|---|
| Libros terminados | lecturas `terminado`. Por período: según `fecha_fin`. Las viejas sin fecha cuentan en "Todo" y se muestran aparte como "N sin fecha". |
| En lectura | lecturas `leyendo` (no depende del período) |
| Páginas leídas | suma de `paginas_leidas` de las sesiones del período |
| Tiempo total | suma de `duracion_segundos` |
| Promedio de páginas por día | páginas ÷ días corridos desde `max(inicio del período, primera sesión del perfil)` hasta `min(fin del período, hoy)` |
| Promedio de duración | tiempo total ÷ cantidad de sesiones |
| Velocidad promedio | total de páginas ÷ total de horas (no el promedio de velocidades, que distorsiona) |
| Racha actual | días consecutivos con ≥ 1 sesión, contando hacia atrás desde hoy; si hoy todavía no leíste, cuenta desde ayer (la racha no se rompe hasta que termina el día) |
| Récord de racha | la racha consecutiva más larga de todo el historial |
| Distribución por género | libros terminados del período agrupados por `libros.genero` (sin dato → "Sin género") |
| Libro más largo | libro terminado con mayor `libros.paginas` |
| Mes más activo | mes con más minutos (empate: más páginas) |
| Días con mayor actividad | minutos por día de la semana (lun–dom) y el mejor día puntual |
| Comparación entre períodos | mes vs mes anterior, año vs año anterior: diferencia y %, sin % si el anterior es 0 |

**Cosas a tener presentes:**

- Las lecturas viejas (anteriores al tracker) cuentan como "libros terminados" pero **no tienen sesiones**, así que
  no aportan páginas ni minutos al tracker. Es lo correcto ("datos reales"), pero el número de *páginas* del
  tracker va a diferir del de la página Estadísticas actual (que suma `libros.paginas` de libros leídos).
- Cada perfil tiene su propio objetivo, sus propias rachas y sus propias estadísticas.

**Objetivo diario**

- Minutos del día = segundos de sesiones de ese día ÷ 60. Cumplimiento = minutos ÷ objetivo (puede pasar de 100 %,
  ej. 45/30 = 150 %; la barra se llena al 100 % y el número muestra el valor real).
- Un día está "cumplido" si sus segundos ≥ objetivo vigente ese día × 60.
- Racha de objetivos: igual que la racha de lectura (hoy no la rompe hasta que termina el día) pero exigiendo el objetivo.
- Antes de que exista el primer objetivo no se evalúa ningún día.

**Calendario anual**

- Semanas que empiezan en lunes. Intensidad en 5 niveles (0 = sin lectura; 1–4 en cuartos del máximo diario del año
  mostrado). Un punto marca los días que cumplieron el objetivo. Tocar un día muestra sus sesiones.
- En móvil el calendario se desplaza horizontalmente, ya posicionado en la fecha de hoy.

## 5. Capa de datos y cálculos

### 5.1 `src/lib/seguimiento.js` (acceso a Supabase, sigue el estilo de `lib/lecturas.js`)

`listarLecturasDePerfil`, `obtenerLectura`, `iniciarLectura` (rpc), `actualizarProgreso`, `terminarLectura`,
`reabrirLectura`, `actualizarFormato`, `guardarPaginasTotales` (solo si `libros.paginas` está vacío; nunca pisa un
dato existente), `listarSesionesDePerfil`, `listarSesionesDeLectura`, `registrarSesion` (rpc), `editarNotasSesion`,
`eliminarSesion`, `obtenerObjetivos`, `guardarObjetivo` (upsert).

**Ojo con el límite de 1000 filas:** Supabase devuelve como máximo 1000 filas por consulta. Alguien que lee a diario
supera las 1000 sesiones en menos de 3 años y las estadísticas quedarían **silenciosamente** incompletas. Todas las
listas de sesiones se piden con un helper que pagina con `.range()` hasta traer todo.

### 5.2 Módulos puros (sin Supabase, por eso testeables con `node --test`, sin agregar dependencias)

- `src/lib/fechas.js`: fecha local en `YYYY-MM-DD` (sin `toISOString`, que es UTC y a las 21 h en Argentina ya da el
  día siguiente), semana, mes, rangos.
- `src/lib/trackerCalculos.js`: `calcularProgreso`, `duracionDeSesion`, `velocidad`, `resumenDePeriodo`,
  `rachas`, `serieMensual`, `comparar`, `cumplimientoDiario`, `rachaDeObjetivos`, `intensidadCalendario`,
  distribución por género, etc.

### 5.3 Cronómetro (`src/hooks/useCronometro.js`)

Estado en `localStorage['biblioteca:cronometro']`:
`{ lecturaId, perfilId, paginaInicial, inicioEnMs, acumuladoMs, reanudadoEnMs | null }`.

- El tiempo **se recalcula siempre desde marcas de tiempo** (`acumulado + ahora − reanudado`), nunca contando
  "ticks" de un `setInterval`, que se atrasan con la pestaña en segundo plano o la pantalla bloqueada. El intervalo
  de 1 s solo redibuja.
- Se escribe en `localStorage` solo al iniciar/pausar/reanudar, no en cada tick. Recargar o cerrar el navegador no
  pierde nada: al volver, el reloj sigue donde corresponde (si estaba corriendo, el tiempo cerrado cuenta como leído;
  si estaba pausado, no).
- Al finalizar se pide página final, notas y se muestra la duración (editable, por si se olvidó pausar) y se llama a
  `registrar_sesion_lectura`. **Si falla** (sin conexión, por ejemplo), la sesión queda en
  `localStorage['biblioteca:sesiones-pendientes']` con un aviso "Tenés 1 sesión sin guardar" y botones
  Reintentar / Descartar. Nunca se borra antes de confirmar el guardado.
- Un solo cronómetro por dispositivo; se sincroniza entre pestañas con el evento `storage`.
- Si la lectura se borró mientras corría el cronómetro, el guardado falla con un mensaje claro y se ofrece descartar.

### 5.4 Perfil seleccionado (`src/hooks/usePerfilTracker.js`)

`localStorage['biblioteca:tracker-perfil']`. Si el perfil guardado ya no existe, cae al primero; si no hay perfiles,
muestra un estado vacío que lleva a `/perfiles`. Mismo criterio que usa `Catalogo.jsx` para `biblioteca:orden`.

## 6. Interfaz

**Rutas nuevas:** `/lecturas` (dashboard) y `/lecturas/:id` (detalle de una lectura). Ítem de navegación
"Reading Tracker", agregado a `ENLACES_NAV` después de "Estadísticas" sin reordenar los existentes.

**Dashboard (`pages/ReadingTracker.jsx`)**, de arriba hacia abajo: selector de perfil y acciones principales
(Empezar lectura · Registrar sesión · Cronómetro) → objetivo diario → "Leyendo ahora" (tarjetas con portada y barra) →
indicadores → estadísticas temporales (mes/año, gráficos, comparación) → calendario anual → "Por leer" y "Terminados".

**Detalle (`pages/DetalleLectura.jsx`)**: portada, estado, fechas, progreso editable, tiempo total, páginas,
velocidad, historial de sesiones (con borrar/editar notas), notas, calificación y reseña, y acciones
(terminar, reabrir, pasar a por leer).

**Componentes nuevos** en `src/components/tracker/`: `SelectorPerfil`, `TarjetaLectura`, `ModalEmpezarLectura`
(selector de libro con búsqueda), `ModalSesionManual`, `Cronometro` + `ModalFinalizarSesion`, `ObjetivoDiario`,
`CalendarioActividad`, `GraficoBarras` (SVG/CSS propio), `ListaSesiones`, `ModalTerminarLectura`, `ModalBase`.

**Reutilizo tal cual:** `EmptyState`, `ErrorState`, `LoadingPagina/Seccion`, `ModalConfirmacion`, `toast`,
`useFocusTrap`, y las clases `metrica-card`, `grid-metricas`, `barra-fondo/barra-relleno`, `chip-filtro`,
`estado-pill`, `btn-secundario`, `modal-overlay/modal-caja`. `ModalInput` solo maneja un campo de texto, por eso
agrego un `ModalBase` para formularios (sin tocar los modales actuales).

**Estilos:** un archivo nuevo `src/tracker.css`, con todas las clases prefijadas `tk-`, que usa las variables del
`:root` existente (colores, sombras, radios, tipografías). Se importa desde las páginas del tracker. Así **no se
modifica ninguna regla de `index.css`** y es imposible romper el estilo de otras páginas. Sin librerías nuevas.

**Responsive:** mismos breakpoints que la app (≤480, ≤699, 700–999). En móvil: controles de mínimo 44–48 px, inputs
de 16 px (evita el zoom de iOS), botones del cronómetro grandes y a ancho completo, formularios en modal con
scroll interno, calendario con scroll horizontal, y gráficos que se reacomodan a una columna.

**Validaciones de formularios:** fecha no futura; páginas enteras; `inicial ≤ final ≤ total`; duración entre 1 min
y 24 h; objetivo entero de 1 a 1440; puntuación 0–5 en pasos de 0,5 (igual que hoy); notas con límite de largo.
La base de datos repite las reglas críticas, así que el cliente no es la única defensa.

## 7. Cambios en código existente (Etapa 4, listados ahora para que no haya sorpresas)

Todos mínimos. Hoy "hay fila en `lecturas`" = "leído", así que estos puntos pasan a filtrar `estado = 'terminado'`:

| Archivo | Cambio |
|---|---|
| `lib/lecturas.js` | `listarLecturasPorLibro` y `obtenerEstadisticasPorPerfil` filtran `terminado`. |
| `lib/libros.js` | `obtenerEstadisticas` (conteo de leídos, páginas, puntuación) filtra `terminado`. |
| `lib/lecturas.js` → `marcarLeidoPor` | **Bug latente a corregir:** hoy ignora el error `23505` ("ya existe"). Con el tracker, si ya hay una lectura `leyendo`, marcar como leído no haría nada y la UI diría que sí. Pasa a actualizar la fila existente a `terminado` (con `fecha_fin` y progreso al 100 %). |
| `lib/lecturas.js` → `quitarLecturaDe` y las acciones "no leído" del catálogo y de `LecturasLibro` | Borrar una lectura ahora arrastra sus sesiones. Si tiene sesiones, se pide confirmación diciendo cuántas se borran (hoy el atajo del catálogo borra sin preguntar). |
| `pages/Catalogo.jsx` | Acción "Empezar a leer" en el menú ⋯ de cada libro; badge "Leyendo" (cambio chico). |
| `components/LecturasLibro.jsx` | Muestra "Leyendo · 45 %" con enlace al tracker para lecturas no terminadas. |
| `pages/Perfiles.jsx` | El aviso al eliminar un perfil menciona también sesiones y objetivo. |
| `App.jsx` | Ítem de navegación y 2 rutas. |
| `schema.sql`, `README.md`, `pages/Ayuda.jsx` | Instalaciones nuevas incluyen lo del tracker; documentación y ayuda. |

`Estantes.jsx` y `Sagas.jsx` consumen `listarLecturasPorLibro`, así que quedan correctos solos con el filtro.
`scripts/python/*` no se tocan.

**Sincronización con el catálogo**, concretamente: `libros` ya no tiene campo de leído (lo eliminó `migration_11`), así
que "estado del libro" es derivado de `lecturas`. Empezar, avanzar y terminar escriben solo en `lecturas`
(y `libros.paginas` si estaba vacío); el catálogo lee de ahí. Puntuación y reseña no se copian a ningún lado.

## 8. Plan de verificación (Etapa 5)

- Pruebas SQL: ya existen y pasan (modelo, RLS, cascadas, idempotencia).
- Tests de los módulos puros con `node --test` (progreso, duración, velocidad, rachas incluyendo el borde "hoy sin
  leer", cambio de objetivo en el tiempo, semanas/meses, zonas horarias, 0 sesiones, división por cero).
- `vite build` sin errores.
- Prueba del cronómetro simulando recarga, pausa larga y reloj en segundo plano.
- Lo que **no** puedo hacer yo: probar contra tu Supabase real ni abrir un navegador/dispositivo físico. Te dejo una
  lista corta de comprobaciones manuales para vos (persistencia, un segundo usuario, el celular).

## 9. Qué sigue

**Etapa 3 — Implementación:** `fechas.js`, `trackerCalculos.js` (con sus tests), `seguimiento.js`, hooks, componentes,
páginas y `tracker.css`. Todavía sin tocar los archivos existentes.
