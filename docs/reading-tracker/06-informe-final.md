# Reading Tracker — Informe final

Resumen: el módulo está **implementado, integrado y probado de punta a punta**, salvo lo que requiere un navegador, un celular
o tu proyecto real de Supabase (ver §7 y `05-checklist-pruebas-manuales.md`). No se hicieron commits en GitHub.

## 1. Funcionalidades implementadas

**Gestión de lecturas.** Iniciar una lectura desde el catálogo (menú ⋯ → «Empezar a leer», eligiendo perfil) o desde el
Reading Tracker (buscador de tu biblioteca). Varias lecturas simultáneas por perfil. Estados *por leer / leyendo / terminado*.
Progreso en porcentaje calculado automáticamente (página actual ÷ total del libro), actualizable en cualquier momento. Formato
físico o eBook. Al terminar: fecha de finalización, puntuación y reseña, que se guardan en la misma fila que ya usa la ficha del
libro (el catálogo queda sincronizado sin copiar datos).

**Sesiones de lectura.** Registro manual (fecha, páginas inicial y final, duración, notas) con vista previa de páginas leídas y
velocidad. Cronómetro con iniciar / pausar / reanudar / finalizar: mide solo el tiempo leído (sin las pausas), sobrevive a
recargas y cierres del navegador, se ve en el menú desde cualquier pantalla, y si el guardado falla la sesión queda a salvo
en el dispositivo hasta reintentarla. Ambos métodos alimentan el mismo historial, con velocidad en páginas por hora.

**Dashboard.** Libros terminados, leyendo ahora, páginas leídas, tiempo total, promedio de páginas por día, duración promedio
de sesión, racha actual y récord. Estadísticas por mes, año o todo el historial, con evolución en gráficos y comparación con
el período anterior; distribución por género, libro más largo, mes más activo, velocidad promedio y días de la semana con más actividad.

**Objetivo diario** en minutos, por perfil, que se guarda como historial (cambiarlo no reescribe los días pasados): minutos de
hoy, porcentaje de cumplimiento (puede superar el 100 %), barra, días cumplidos y racha de objetivos.

**Calendario anual** tipo GitHub con intensidad por minutos leídos, marca de objetivo cumplido, días sin actividad, y al tocar un
día se ven sus sesiones.

**Detalle de cada lectura**: portada, estado, fechas (editables), progreso, tiempo total, páginas, velocidad, tiempo estimado
para terminar, historial de sesiones (con notas editables y eliminación), «Mis notas», calificación y reseña, y acciones
(terminar, reabrir, pasar a «Por leer», quitar).

**Perfiles**: cada perfil tiene sus propias lecturas, sesiones, objetivo, rachas y estadísticas; nunca se mezclan.

**Experiencia de uso**: estados de carga, errores con mensajes claros, estados vacíos, confirmaciones, validaciones en cada
formulario, avisos al guardar, y actualización de datos sin recargar la página.

## 2. Decisiones que se tomaron

| Tema | Decisión |
|---|---|
| Modelo | Se **extiende `lecturas`** (no hay tabla paralela). Las filas existentes quedan «terminado». |
| Relecturas | Una lectura por libro y perfil. |
| Audiolibros | Fuera: solo físico y eBook; el progreso es siempre por páginas. |
| Cronómetro | En el navegador (un solo dispositivo). |
| Perfil activo | Selector dentro del tracker, recordado en el navegador. |
| Notas personales (detalle) | Las notas de las sesiones del libro, reunidas cronológicamente. |
| Lecturas anteriores al tracker | Cuentan como terminadas pero **sin fecha de fin** (no se inventa); se puede completar. |
| «Marcar como leído» desde el catálogo | Sin lectura previa: terminado sin fecha. Si estaba «leyendo»: se termina con fecha de hoy y 100 %. |

## 3. Archivos

### Creados (77 archivos)

**Base de datos (2)**
- `migration_12.sql`
- `migration_13_opcional_endurecer_lecturas.sql`

**Páginas (2)**
- `src/pages/DetalleLectura.jsx`
- `src/pages/ReadingTracker.jsx`

**Componentes — `src/components/tracker/` (23)**
`BarraProgreso.jsx`, `CalendarioActividad.jsx`, `Campo.jsx`, `Cronometro.jsx`, `Delta.jsx`, `EstadoLectura.jsx`, `GraficoBarras.jsx`, `IndicadorCronometro.jsx`, `ListaLecturasCompacta.jsx`, `ListaSesiones.jsx`, `Metrica.jsx`, `ModalBase.jsx`, `ModalEmpezarLectura.jsx`, `ModalFechasLectura.jsx`, `ModalFinalizarSesion.jsx`, `ModalSesionManual.jsx`, `ModalTerminarLectura.jsx`, `ObjetivoDiario.jsx`, `PanelPeriodo.jsx`, `Portada.jsx`, `SelectorPerfil.jsx`, `SesionesPendientes.jsx`, `TarjetaLectura.jsx`

**Hooks (3)**
- `src/hooks/useCronometro.js`
- `src/hooks/useHoy.js`
- `src/hooks/usePerfilTracker.js`

**Lógica y datos — `src/lib/` (11)**
`almacenamiento.js`, `cronometro.js`, `cronometroStore.js`, `errores.js`, `fechas.js`, `paginar.js`, `perfilTracker.js`, `seguimiento.js`, `trackerCalculos.js`, `trackerFormato.js`, `trackerValidaciones.js`

**Estilos (1)**
- `src/tracker.css`

**Pruebas — `tests/` (19)**: unitarias (`*.test.js`), de interfaz (`tests/ui/`) y de capa de datos real (`tests/api/`).

**Documentación y pruebas SQL — `docs/reading-tracker/` (16)**: análisis, diseño, implementación, integración, esta lista de comprobaciones, este informe, scripts de verificación y de deshacer, y la batería SQL.

### Modificados (10)
- `README.md`
- `package.json`
- `schema.sql`
- `src/App.jsx`
- `src/components/LecturasLibro.jsx`
- `src/lib/lecturas.js`
- `src/lib/libros.js`
- `src/pages/Ayuda.jsx`
- `src/pages/Catalogo.jsx`
- `src/pages/Perfiles.jsx`

## 4. Cambios en Supabase

Todo es **aditivo**: no se borra ni se modifica ninguna columna, tabla ni dato existente.

- **`lecturas`**: 5 columnas nuevas (`estado` con valor por defecto `terminado`, `fecha_inicio`, `fecha_fin`, `pagina_actual`,
  `formato`), 5 restricciones de validez, 2 índices (`user_id`; `perfil_id, estado`) y un trigger que impide que la página actual supere el total del libro.
  `fecha_lectura` (columna vieja) no se usa.
- **`sesiones_lectura`** (tabla nueva): cuelga de `lecturas` (que ya identifica libro y perfil), con páginas leídas y velocidad
  como columnas calculadas por la base, 2 índices, trigger de `user_id`, validación de página final y RLS.
- **`objetivos_lectura`** (tabla nueva): historial del objetivo diario por perfil, con RLS.
- **Funciones**: `iniciar_lectura` y `registrar_sesion_lectura` (se ejecutan con los permisos de quien las llama; solo para usuarios
  con sesión). `registrar_sesion_lectura` guarda la sesión **y** actualiza la lectura en una sola transacción.
- **RLS**: política «acceso por usuario» en las dos tablas nuevas, con verificación adicional de que la sesión cuelgue de una
  lectura del mismo usuario y el objetivo de un perfil del mismo usuario.
- **Permisos de la API**: `authenticated` y `service_role` sobre las dos tablas nuevas; **`anon` sin acceso**. Necesarios porque
  desde el 30/10/2026 Supabase ya no los otorga solo.
- **`migration_13` (opcional, recomendada)**: trigger que impide que una lectura apunte al libro o al perfil de otro usuario.
  Cierra un hueco que ya existía (confirmado con una prueba).
- **Límite a tener claro:** los perfiles comparten una misma cuenta, así que la base de datos aísla **cuentas** entre sí; la
  separación entre **perfiles** la garantizan el modelo (cada dato pertenece a un solo perfil) y que cada pantalla trabaje con
  el perfil elegido.

## 5. Migraciones a ejecutar

En el SQL Editor de Supabase, **en este orden**, y recién después desplegar la app:

1. `migration_12.sql`
2. `migration_13_opcional_endurecer_lecturas.sql` *(recomendada)*
3. Verificar con `docs/reading-tracker/00-verificar-esquema.sql` (consulta 8: permisos).

Instalación desde cero: `schema.sql` ya incluye todo. Marcha atrás de emergencia: `docs/reading-tracker/deshacer_reading_tracker.sql`
(ver advertencias dentro del archivo: borra el seguimiento nuevo).

## 6. Pruebas realizadas

| Qué | Cuántas | Resultado |
|---|---|---|
| Unitarias: cálculos, rachas, validaciones, cronómetro, paginación, errores (4 husos horarios) | 47 | ✅ |
| Interfaz en DOM simulado: dashboard, perfiles, sesión manual, cronómetro (pausa, recarga, fallo de red y reintento), objetivo, catálogo, ficha del libro, navegación (3 husos) | 25 | ✅ |
| Capa de datos real: `supabase-js` → PostgREST → Postgres con las migraciones (aislamiento entre usuarios por JWT, paginación con tope de 1000 filas, códigos de error, funciones existentes modificadas) | 12 | ✅ |
| Base de datos: modelo, RLS, cascadas, permisos, cuenta desactivada, restricciones | 10 × 3 escenarios | ✅ (actualización de tu esquema, migraciones repetidas e instalación nueva) |
| Esquema de instalación nueva **idéntico** al de la base migrada | 195 elementos | ✅ |
| **Deshacer** devuelve el esquema exactamente al original (conservando las lecturas terminadas con su puntuación) | 200 elementos | ✅ |
| Build de producción | — | ✅ (+11 KB comprimidos en la carga inicial; el tracker se descarga al abrirlo) |

**Las pruebas detectan errores reales:** se introdujeron a propósito 7 fallas (un control de seguridad RLS quitado, un permiso
revocado, el cronómetro borrado antes de confirmar el guardado, el viejo `marcarLeidoPor`, una consulta sin paginar, estadísticas
que cuentan lo que está en curso, y la confirmación de borrado eliminada) y en cada caso falló la prueba correspondiente.

Durante las pruebas aparecieron y se corrigieron: el hueco de `lecturas` sin validar pertenencia, los permisos que Supabase ya
no da solo, un bug latente de `marcarLeidoPor`, el tope de 1000 filas, y la variación de tiempo mostrada en segundos.

## 7. Pendiente y límites

**Pendiente (no lo puedo hacer yo):**
- **Verificación visual y en celular** del diseño responsive, la comodidad del cronómetro y el calendario. El CSS sigue los
  breakpoints y variables de tu app y compila, pero no lo vi renderizado.
- **Prueba contra tu proyecto real de Supabase.** Las pruebas usaron el mismo motor (PostgREST 16.8) pero no tu proyecto.
- Cronómetro con pantalla bloqueada en dispositivos reales (el cálculo se hace con marcas de tiempo, así que no depende de que
  la pestaña siga activa, pero no se probó en un iPhone/Android).

→ Todo eso está en `05-checklist-pruebas-manuales.md`, con los valores exactos que deberías ver.

**Límites conocidos (decisiones o cosas fuera de alcance):**
- El cronómetro no se comparte entre dispositivos.
- Borrar una sesión no recalcula la página actual (el progreso puede haberse cargado a mano).
- El registro manual no guarda hora de inicio/fin (solo el cronómetro lo hace).
- Las estadísticas de páginas del tracker salen de las sesiones, así que las lecturas anteriores al tracker no suman páginas ni
  minutos; y esa cifra puede diferir de la de la página *Estadísticas* existente (que suma las páginas de los libros leídos).
- Preexistente, sin tocar: con **más de 1000 libros** el catálogo no paginaría (hoy tenés 343).
- Posibles mejoras futuras: objetivo semanal o de libros (excluido a pedido), notas generales por libro, cronómetro compartido
  entre dispositivos, exportar el historial.
