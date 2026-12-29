# Reading Tracker — Etapa 3: Implementación

Estado: **página, componentes, cálculos, cronómetro y capa de datos terminados y probados.**
Todo está en **archivos nuevos**. **No se modificó ningún archivo existente** (comprobado con `git status`), así que
la app se comporta exactamente igual que antes: las rutas y el ítem de menú se agregan en la Etapa 4. Hasta
entonces las páginas nuevas existen pero no son accesibles desde la navegación.

## 1. Qué se construyó

### Cálculos y lógica (puros, sin Supabase ni DOM: se prueban con `node --test`)

| Archivo | Qué hace |
|---|---|
| `src/lib/fechas.js` | Fechas como `'YYYY-MM-DD'` en el día **local** (nunca `toISOString()`, que da el día en UTC); semanas lunes–domingo, rangos, formateo. |
| `src/lib/trackerCalculos.js` | Progreso, velocidad, rachas, objetivo vigente por día, cumplimiento, resumen por período, series por mes/año/día, comparación entre períodos, calendario anual. |
| `src/lib/trackerValidaciones.js` | Validación de cada formulario (mismas reglas que las restricciones de la base). |
| `src/lib/cronometro.js` + `cronometroStore.js` | Cronómetro por marcas de tiempo, guardado en `localStorage`, sesiones pendientes, sincronización entre pestañas. |
| `src/lib/errores.js`, `paginar.js`, `almacenamiento.js`, `perfilTracker.js`, `trackerFormato.js` | Mensajes de error en español, paginación de consultas, acceso seguro a `localStorage`, perfil recordado, formatos. |

### Acceso a datos

`src/lib/seguimiento.js`: todas las operaciones con Supabase (lecturas, sesiones, objetivos, total de páginas).
Mismo estilo que `lib/lecturas.js`. Las listas de sesiones están **paginadas**.

### Interfaz

- `src/pages/ReadingTracker.jsx` (dashboard) y `src/pages/DetalleLectura.jsx` (detalle de una lectura).
- `src/components/tracker/` (22 componentes): selector de perfil, tarjetas, cronómetro, modales de sesión
  manual / empezar / finalizar / terminar / editar fechas, objetivo diario, calendario anual, panel por período,
  gráfico de barras, historial de sesiones, sesiones pendientes.
- `src/hooks/`: `useCronometro`, `usePerfilTracker`, `useHoy`.
- `src/tracker.css`: estilos del módulo (clases `tk-*`) con las variables del `:root` existente. No se tocó `index.css`.

### Funcionalidades del pedido y dónde están

| Pedido | Resuelto en |
|---|---|
| Iniciar lectura desde el tracker | `ModalEmpezarLectura` (buscador sin acentos; ya listo para usarse también desde el catálogo en la Etapa 4) |
| Varias lecturas simultáneas, estados por leer / leyendo / terminado | `ReadingTracker`, `DetalleLectura` |
| Progreso automático, actualizable en cualquier momento | `calcularProgreso`, `FormProgreso`, y cada sesión lo avanza |
| Terminar: fecha de fin, puntuación y reseña | `ModalTerminarLectura` |
| Sesión manual con páginas leídas y velocidad automáticas | `ModalSesionManual` (vista previa en vivo) |
| Cronómetro: iniciar / pausar / reanudar / finalizar, sin perder la sesión | `Cronometro`, `ModalFinalizarSesion`, `SesionesPendientes` |
| Dashboard de indicadores | «Resumen general» (8 indicadores) |
| Estadísticas mensuales y anuales, evolución, comparación | `PanelPeriodo` |
| Género, libro más largo, mes más activo, velocidad, días con más actividad | `PanelPeriodo` |
| Objetivo diario en minutos, cumplimiento, días cumplidos, racha | `ObjetivoDiario` |
| Calendario anual tipo GitHub | `CalendarioActividad` |
| Detalle de cada lectura | `DetalleLectura` |
| Perfiles separados | todo se pide y se calcula por el perfil elegido |

## 2. Decisiones de implementación que conviene conocer

- **«Notas personales» del detalle** = las notas de las sesiones de ese libro, reunidas cronológicamente en «Mis notas».
  No agregué una columna nueva para esto. Si querías una nota general por libro y perfil, decímelo y se agrega a la migración.
- **Fecha de una sesión del cronómetro** = el día en que empezó (si cruza la medianoche cuenta para el día de inicio).
- **Duración al finalizar**: se guarda el tiempo exacto medido (con segundos). Solo si la editás se guarda el valor
  en minutos que escribiste.
- **Un solo cronómetro por dispositivo.** El cronómetro y las sesiones pendientes viven en `localStorage`.
- **Si el guardado falla** (sin conexión, etc.) el cronómetro **no se borra**: se muestra el error y se puede reintentar
  o «guardar en este dispositivo». Las sesiones guardadas así aparecen en un aviso hasta que se reintentan o se descartan.
  Un rechazo del servidor (por ejemplo una página inválida) se muestra en el formulario para corregirlo.
- **Borrar una sesión no recalcula la página actual** (el progreso puede haberse cargado a mano); el aviso lo dice y se
  ajusta desde «Progreso».
- **Total de páginas**: se pide en el momento (al empezar, al registrar una sesión o al terminar) solo si el libro no lo
  tiene, y se guarda en `libros.paginas` sin pisar nunca un valor existente.
- **Lecturas viejas** (anteriores al tracker) cuentan como «libros terminados», pero sin fecha de fin no aparecen en los
  gráficos por mes/año. En su detalle hay «Editar fechas» para completarla.
- Lo que no estaba en el pedido y agregué porque hace falta para usarlo: pasar una lectura en curso a «Por leer»,
  reabrir una terminada, quitar una lectura (con confirmación que dice cuántas sesiones se pierden), eliminar sesiones y
  editar su nota, formato (físico / eBook) editable, y una estimación del tiempo que falta para terminar (según tu
  velocidad promedio).

## 3. Cómo se verificó

| Capa | Qué prueba | Resultado |
|---|---|---|
| Cálculos, validaciones y cronómetro | 47 pruebas unitarias, incluyendo recarga de página, pausas largas, reloj que retrocede, medianoche, paginación y errores. Corridas en 4 husos horarios (Argentina, Nueva Zelanda, Los Ángeles, UTC). | ✅ 47/47 en los 4 |
| Interfaz | 15 recorridos en un DOM simulado (jsdom) con una base falsa: cifras del dashboard, cambio de perfil sin mezclar datos, sesión manual con validaciones, cronómetro con pausa y «recarga», fallo de red con sesión pendiente y reintento, objetivo diario, buscador, detalle, terminar/reabrir, completar fecha de fin, eliminar con confirmación. 3 husos × 3 repeticiones. | ✅ 15/15 siempre |
| Capa de datos real | 8 pruebas de `seguimiento.js` con `supabase-js` real contra **PostgREST + Postgres con las migraciones**: filtros sobre tablas relacionadas, funciones SQL, upsert, conteos, códigos de error, **aislamiento entre dos usuarios por JWT**, rol anónimo bloqueado, cascadas y paginación con tope de 1000 filas (trae 2301). | ✅ 8/8 |
| Base de datos | Batería SQL de la Etapa 2 (modelo, RLS, migraciones, idempotencia). | ✅ |
| Compilación | `npm run build` sin cambios; las páginas nuevas compilan con Vite/Rollup (124 módulos). | ✅ |

Para confirmar que las pruebas detectan errores, rompí a propósito dos garantías (borrar el cronómetro antes de
confirmar el guardado, y quitar un control de RLS) y las pruebas correspondientes fallaron; al restaurar volvieron a pasar.
Además, la prueba de interfaz me sirvió para descubrir un error mío en el propio test (una espera mal calculada que daba
fallos intermitentes según el huso horario); ya está corregido y repetido.

## 4. Lo que NO pude verificar

- **Cómo se ve.** No tengo un navegador ni un celular: el CSS sigue los breakpoints (≤480, ≤699, 700–999) y las variables
  de tu app, y compila, pero **no lo vi renderizado**. La prueba visual y de comodidad en el celular (cronómetro,
  calendario, formularios) tiene que hacerla una persona: es la parte de la Etapa 5 más importante para vos.
- **Tu Supabase real.** Probé contra PostgREST 16.8 (el mismo motor), no contra tu proyecto: tu versión exacta, tu
  autenticación y el SQL Editor pueden tener diferencias menores.
- **Dispositivos.** El cronómetro calcula por marcas de tiempo, así que no depende de que la pestaña siga activa, pero no
  lo probé con una pantalla bloqueada de verdad (iOS, Android) ni en modo privado de Safari (ahí `localStorage` puede
  fallar; la app lo detecta y avisa que el cronómetro no sobreviviría a una recarga).

## 5. Cómo correr las pruebas

```bash
node --test tests/*.test.js                       # unitarias (47)
npm install --no-save jsdom && node tests/ui/run.mjs     # interfaz (15) — no modifica package.json
bash docs/reading-tracker/pruebas-sql/correr_pruebas.sh  # SQL (requiere Postgres local; crea y borra bib_test)
POSTGREST_BIN=/ruta/postgrest bash tests/api/run.sh      # capa de datos real (requiere Postgres local y el binario de PostgREST)
```

(Las dos últimas crean y borran una base descartable en un Postgres **local**: nunca las apuntes a Supabase.)

## 6. Etapa 4 — Integración (lo único que modifica archivos existentes)

| Archivo | Cambio |
|---|---|
| `src/App.jsx` | Ítem «Reading Tracker» en `ENLACES_NAV` (después de «Estadísticas») y rutas `/lecturas` y `/lecturas/:id`. |
| `src/lib/lecturas.js` | `listarLecturasPorLibro` y `obtenerEstadisticasPorPerfil` filtran `terminado`; **`marcarLeidoPor`** actualiza una lectura existente en curso en vez de ignorar el error «ya existe»; `quitarLecturaDe` avisa cuántas sesiones se pierden. |
| `src/lib/libros.js` | `obtenerEstadisticas` cuenta solo lecturas terminadas. |
| `src/pages/Catalogo.jsx` | Acción «Empezar a leer» en el menú de cada libro (con `ModalEmpezarLectura`); insignia «Leyendo»; confirmación antes de «marcar como no leído» si hay sesiones. |
| `src/components/LecturasLibro.jsx` | Muestra «Leyendo · 45 %» con enlace al tracker; el botón de quitar avisa de las sesiones. |
| `src/pages/Perfiles.jsx` | El aviso de eliminar perfil menciona sesiones y objetivo. |
| `schema.sql`, `README.md`, `src/pages/Ayuda.jsx` | Instalaciones nuevas incluyen el tracker; documentación y ayuda. |
| `package.json` | Scripts `test` y `test:ui`. |

`Estantes.jsx` y `Sagas.jsx` quedan correctos solos con el filtro de `lecturas.js`. `scripts/python/*` no se toca.
