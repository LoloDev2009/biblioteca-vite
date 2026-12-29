# Reading Tracker — Etapa 1: Análisis del proyecto

Estado: **solo análisis**. En esta etapa no se modificó ningún archivo de código ni de base de datos.
Lo único agregado al proyecto son los archivos de esta carpeta (`docs/reading-tracker/`).

> **Cómo se obtuvo este análisis.** Se clonó el repo y se leyeron `schema.sql`, `migration_2` a `migration_11`,
> `src/App.jsx`, `src/main.jsx`, el contexto de auth, todas las funciones de `src/lib/`, los componentes
> reutilizables, `Catalogo`, `DetalleLibro`, `Estadisticas`, `Perfiles` y `index.css`. Se verificó que el
> proyecto compila (`vite build`, 140 módulos, sin errores) antes de tocar nada.
>
> **Limitación importante.** No tengo acceso a tu proyecto real de Supabase. El esquema que figura abajo
> sale de `schema.sql` + migraciones, **no de tu base en producción**. Si en algún momento tocaste cosas a
> mano desde el panel, puede haber diferencias. Por eso incluyo `00-verificar-esquema.sql`: correlo en el
> SQL Editor y pasame el resultado antes de la Etapa 2.

---

## 1. Stack y estructura

| Aspecto | Realidad actual |
|---|---|
| Framework | React 18.3 + Vite 5.4 (JavaScript, sin TypeScript) |
| Routing | `react-router-dom` 6.26 (`BrowserRouter` en `main.jsx`) |
| Backend | Supabase (`@supabase/supabase-js` 2.45), cliente único en `src/lib/supabase.js` |
| Auth | Magic link o email+password, `AuthContext` expone `session`, `usuario`, `esAdmin` |
| Estilos | Un único `src/index.css` (1564 líneas), variables CSS en `:root`, sin librería de UI |
| Gráficos / íconos | **Ninguna librería.** Barras con `div` + CSS, emojis como íconos |
| Tests / linter | **No hay** (ni script `test` ni ESLint en `package.json`) |
| Escáner ISBN | `html5-qrcode`, cargado en un chunk aparte |

Estructura relevante:

```
src/
  App.jsx            ← shell: sidebar + <Routes>; ENLACES_NAV es un array fijo
  context/AuthContext.jsx
  lib/               ← una capa de acceso a datos por entidad (libros, lecturas, perfiles, prestamos…)
  pages/             ← una página por ruta
  components/        ← EmptyState, ErrorState, Loading, Modal*, ToastHost, LecturasLibro…
  hooks/useFocusTrap.js
```

**Convenciones que hay que respetar** (se repiten en todas las páginas):

- Los datos se piden en una función `cargar()` con tres estados: `cargando`, `error`, datos.
- Errores: `console.error('nombreFuncion (Pagina):', err)` y un mensaje amigable en pantalla o `toast.error(...)`.
- Cada módulo de `src/lib/*.js` exporta funciones `async` que lanzan el error de Supabase (`if (error) throw error`).
- Sin filtro manual por usuario: las políticas RLS y el trigger `set_user_id` se encargan.
- Textos en español rioplatense (voseo: "Cargá", "Agregalos").

## 2. Navegación y rutas

`App.jsx` define `ENLACES_NAV` (9 ítems + "Administración" si `esAdmin`) y las rutas dentro de `<Routes>`.
Agregar una página implica: una entrada en `ENLACES_NAV`, una o más `<Route>`, y el archivo en `pages/`.
La sidebar ya colapsa a menú hamburguesa por debajo de 700 px. No hay que tocar esa lógica.

Rutas actuales: `/`, `/libro/:id`, `/libro/:id/editar`, `/agregar`, `/prestamos`, `/estantes`, `/sagas`,
`/wishlist`, `/estadisticas`, `/perfiles`, `/ayuda`, `/admin`.

## 3. Esquema real (según `schema.sql` + migraciones 2–11)

### Tablas

**`libros`**: `id`, `user_id`, `titulo`*, `autor`, `portada_url`, `genero`, `isbn`, `estante`, `editorial`,
`favorito`, `anio_publicacion`, `ejemplares_totales`, `notas`, `descripcion`, **`paginas` (integer, nullable)**,
`idioma`, `saga`, `numero_saga`, `creado_en`.
Ya **no** tiene `leido`, `puntuacion` ni `resena` (los elimina `migration_11.sql`).

**`perfiles`**: `id`, `user_id`, `nombre`, `creado_en`. Único por `(user_id, nombre)`.

**`lecturas`** (hoy):

| columna | tipo | nota |
|---|---|---|
| `id` | uuid PK | |
| `user_id` | uuid → auth.users | lo completa el trigger |
| `libro_id` | uuid → libros, `on delete cascade` | nullable en el DDL |
| `perfil_id` | uuid → perfiles, `on delete cascade` | nullable en el DDL |
| `fecha_lectura` | date, default `current_date` | |
| `puntuacion` | numeric | sin `check`; la UI limita 0–5 en pasos de 0,5 |
| `resena` | text | |

Restricción: `unique (libro_id, perfil_id)` → **una sola lectura por libro y perfil**.

Otras: `prestamos`, `wishlist`, `tags`, `libro_tags`, `cuentas` (activa/inactiva), `super_admins`.

### Funciones y triggers existentes

`set_user_id()` (trigger `before insert` en las 7 tablas de datos), `cuenta_esta_activa(uid)`,
`crear_cuenta_para_nuevo_usuario()`, `es_super_admin()`, `admin_listar_usuarios()`,
`admin_set_usuario_activo()`, `buscar_libros(termino)`.

### Relaciones

```
auth.users ─┬─< libros ─┬─< prestamos
            │           ├─< libro_tags >─ tags
            │           └─< lecturas >─ perfiles
            ├─< perfiles
            ├─< wishlist, tags, cuentas
```

### RLS

Las 7 tablas de datos tienen una política `"acceso por usuario"` `for all`:
`user_id = auth.uid() and cuenta_esta_activa(user_id)` (tanto `using` como `with check`).

## 4. Hallazgo clave: qué significa hoy "una fila en `lecturas`"

El modelo actual dice (comentario de `schema.sql`): *"existe una fila para (libro, perfil) si y solo si ese
perfil lo leyó"*. **La existencia de la fila equivale a "leído"**, y el código de la app lo usa así en
muchos lugares:

| Archivo | Qué hace con esa suposición |
|---|---|
| `lib/lecturas.js` → `listarLecturasPorLibro()` | arma `libro_id → [perfil_id]`; lo consumen Catálogo, Estantes y Sagas |
| `lib/lecturas.js` → `obtenerEstadisticasPorPerfil()` | cuenta cada fila como libro leído y suma `libros.paginas` |
| `lib/libros.js` → `obtenerEstadisticas()` | `leidos`, `sinLeer`, `paginasLeidas`, `cantidadLecturas` |
| `pages/Catalogo.jsx` (≈116–141, 221–228, 447, 459, 492, 509) | filtro "leído/sin leer", filtro "leído por", badges, acción "marcar como leído" |
| `pages/Estantes.jsx:80`, `pages/Sagas.jsx:58,74` | marca ● de leído, contador de sagas, badge "Sin leer" |
| `components/LecturasLibro.jsx` | chips "¿Quién lo leyó?": crear fila = marcar leído |
| `scripts/python/cargar_lecturas.py` | inserta filas solo con `libro_id` + `perfil_id` |

**Consecuencia:** si el tracker guarda libros "Por leer" o "Leyendo" como filas de `lecturas`, el catálogo
y las estadísticas actuales los mostrarían **como leídos**. Hay que resolverlo en el diseño (Etapa 2), no
parchearlo después.

Opciones evaluadas:

- **A. Extender `lecturas`** con columnas nuevas (`estado`, `fecha_inicio`, `fecha_fin`, `pagina_actual`,
  `formato`…), con `estado` por defecto `'terminado'` para que las filas existentes y las que inserta el
  script Python sigan significando "leído". Las consultas de arriba pasan a filtrar `estado = 'terminado'`.
  - A favor: una sola fuente de verdad, sin duplicar puntuación/reseña, el catálogo se sincroniza solo.
  - En contra: hay que tocar ~6 puntos de código existente (todos listados arriba) de forma mínima.
- **B. Tabla nueva** de seguimiento, sincronizando a `lecturas` al terminar.
  - A favor: no toca nada existente.
  - En contra: duplica puntuación/reseña/fechas (lo que pediste evitar) y obliga a mantener dos tablas en sincronía.

**Recomendación: A.**

## 5. Puntos del modelo que condicionan el diseño

1. **`unique (libro_id, perfil_id)`**: impide registrar una relectura del mismo libro por el mismo perfil.
   Mantenerlo es lo más seguro (el código actual depende del error `23505`), pero significa "una lectura por
   libro y perfil". *Decisión pendiente.*
2. **Fechas de lecturas antiguas poco confiables.** `fecha_lectura` tiene default `current_date`, y
   `migration_10.sql` migró datos viejos sin fecha real: esas filas tienen la fecha del día en que se
   corrió la migración. Para "libros terminados por mes" conviene una columna nueva `fecha_fin` (nullable)
   y tratar las lecturas viejas sin `fecha_fin` como "sin fecha", en vez de dibujarlas en un mes falso.
3. **Total de páginas.** Ya existe en `libros.paginas` (nullable). Para no duplicar, el tracker debería
   usar esa columna como única fuente y, si está vacía, pedir el dato y guardarlo ahí. Sin total de páginas
   no hay porcentaje. *Decisión pendiente:* qué hacer con audiolibros (¿se mide por páginas equivalentes?).
4. **Los perfiles no son identidades de seguridad.** No inician sesión: todos cuelgan del mismo `user_id`.
   Por eso **RLS puede aislar a un usuario de otro, pero no a un perfil de otro dentro de la misma cuenta**.
   La separación entre perfiles se garantiza en el modelo (`perfil_id` obligatorio en cada tabla nueva) y en
   cada consulta, y RLS agrega un control extra: que el `perfil_id` pertenezca al mismo `user_id` (evita
   mezclar datos entre cuentas). Quiero que esto quede claro para no prometer algo que RLS no puede dar.
5. **No hay "perfil activo" en la UI.** Hoy los perfiles son etiquetas que se eligen puntualmente. El
   tracker necesita un selector de perfil a nivel de página. Propuesta: guardarlo en `localStorage`, igual
   que el catálogo ya hace con `biblioteca:orden` y `biblioteca:vista`.
6. **El cronómetro tiene que sobrevivir a recargas.** Propuesta: guardar en `localStorage` el estado mínimo
   (hora de inicio, ms acumulados, si está pausado, libro, perfil, página inicial) y recalcular el tiempo
   desde timestamps, nunca contando "ticks" de un `setInterval` (se desfasan con la pestaña en segundo plano).
   Limitación a tener en cuenta: no se compartiría entre dispositivos. Alternativa (más compleja): una fila
   "sesión en curso" en Supabase. *Decisión pendiente.*
7. **Zona horaria.** Estás en Argentina (UTC−3). El "día" de una sesión y las rachas deben calcularse con la
   fecha **local** del dispositivo, no con UTC; de lo contrario, leer a las 22 h contaría para el día siguiente.
8. **Eliminar un perfil** hoy borra sus lecturas en cascada y el mensaje de `Perfiles.jsx` lo advierte. Cuando
   existan sesiones también se borrarían; hay que actualizar ese texto en la Etapa 4.

## 6. Qué se puede reutilizar (y qué no existe)

**Componentes:** `EmptyState`, `ErrorState`, `LoadingPagina`/`LoadingSeccion`, `ModalConfirmacion`,
`ModalInput` (solo texto), `ToastHost` + `toast`, `useFocusTrap`.

**Clases CSS ya definidas:** `grid-metricas` + `metrica-card` (tarjetas de indicadores),
`barra-ranking` / `barra-fondo` / `barra-relleno` (barras de progreso), `chip-filtro`, `estado-pill`,
`form-lectura`, `btn-secundario`, `btn-danger`, `btn-eliminar`, `modal-*`, `skeleton-*`, `boton-flotante`.

**Tokens visuales:** `--petroleo` (acento), `--oliva` (éxito/leído), `--madera*` (títulos), `--crema*`,
`--borde*`, `--alerta*`, `--sombra-sm/md/lg`, `--radio`. Tipografías: Fraunces (títulos) e Inter (texto).

**Breakpoints existentes:** 700–999 px (tablet), ≤699 px (móvil, con controles de mínimo 44 px y
inputs de 16 px para evitar el zoom de iOS), ≤480 px.

**No existe y habrá que construir (sin dependencias nuevas):**
- Gráficos de barras/línea → SVG o CSS propio.
- Calendario tipo GitHub → grilla CSS.
- Input numérico/fecha/hora con validación, selector de perfil, selector de libro con búsqueda,
  y un modal con formulario (el `ModalInput` actual solo maneja un campo de texto).

## 7. Cosas que NO conviene mezclar con este trabajo

- La página **Estadísticas** actual es de la biblioteca (géneros, autores, wishlist, préstamos). Se deja
  intacta. Ojo: su número de "páginas leídas" se calcula distinto (suma `libros.paginas` de libros leídos)
  que el del tracker (suma de páginas de sesiones). Van a poder diferir; conviene saberlo.
- Los hallazgos de higiene del repo que te comenté antes (CSV y `.pyc` rastreados, `src/response.txt`)
  no se tocan sin que lo pidas.

## 8. Plan de etapas propuesto

| Etapa | Contenido | Entregable |
|---|---|---|
| 1. Análisis | Este documento | zip con `docs/` |
| 2. Diseño técnico | Tablas, columnas, relaciones, índices, RLS, `migration_12.sql` (borrador), estructura de componentes, funciones de cálculo | zip con docs + migración |
| 3. Implementación | Página, rutas, componentes, cálculos puros, cronómetro | zip con el código |
| 4. Integración | Supabase, perfiles, ajuste de las consultas del catálogo, acción "Empezar a leer" | zip |
| 5. Verificación | Tests de cálculos, build, script SQL para probar RLS, revisión responsive, informe final | zip + informe |

## 9. Decisiones que necesito de vos antes de la Etapa 2

1. **Modelo:** ¿vamos con la opción A (extender `lecturas`)?
2. **Relecturas:** ¿mantenemos una lectura por libro y perfil, o querés poder releer un libro?
3. **Páginas totales:** ¿usamos `libros.paginas` como única fuente? ¿Cómo tratamos audiolibros?
4. **Cronómetro:** ¿alcanza con `localStorage` (un solo dispositivo) o lo querés compartido entre dispositivos?
5. **Perfil activo:** ¿selector dentro del Reading Tracker, recordado en `localStorage`?
