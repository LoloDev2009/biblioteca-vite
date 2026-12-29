# Reading Tracker — Etapa 4: Integración

Estado: **el Reading Tracker ya está conectado a la app** (menú, rutas, catálogo, ficha del libro) y probado.
Esta es la única etapa que modifica archivos existentes. Todos los cambios están listados abajo.

## 1. Qué cambió en archivos existentes

| Archivo | Cambio | Por qué |
|---|---|---|
| `src/App.jsx` | Ítem **Reading Tracker** en el menú (después de Estadísticas), rutas `/lecturas` y `/lecturas/:id`, e indicador ⏱ con el tiempo cuando hay un cronómetro en curso. Las dos páginas se cargan **bajo demanda**. | Acceso al módulo; que el cronómetro se vea desde cualquier pantalla; no engordar la carga inicial. |
| `src/lib/lecturas.js` | Todo lo que cuenta «leídos» ahora filtra `estado = 'terminado'`. Nueva `listarLecturasPorLibroConEstado()` (una sola consulta: leídos, leyendo y filas). `marcarLeidoPor` reescrita (ver §2). Las consultas se **paginan**. | Hasta ahora «hay una fila» significaba «leído»: sin esto, un libro en curso figuraría como leído. |
| `src/lib/libros.js` | `obtenerEstadisticas` cuenta solo lecturas terminadas (y pagina). | Mismo motivo. |
| `src/pages/Catalogo.jsx` | Acción **«Empezar a leer»** en el menú ⋯ de cada libro (elige perfil); insignia **«Leyendo»** donde decía «Sin leer»; filtro **«Leyendo ahora»**; confirmación antes de «Marcar como no leído» si hay sesiones. | Pedido: iniciar lectura desde el catálogo + sincronización. |
| `src/components/LecturasLibro.jsx` | Quien está leyendo el libro aparece como `📖 Nombre · 45 %` con enlace a su seguimiento y **no** cuenta como «lo leyó». «Quitar lectura» avisa cuántas sesiones se pierden. | Ficha del libro coherente con el tracker. |
| `src/pages/Perfiles.jsx` | El aviso al eliminar un perfil menciona sesiones y objetivo diario. | Se borran en cascada. |
| `src/pages/Ayuda.jsx`, `README.md` | Tema de ayuda y sección «Reading Tracker» (orden de activación, pruebas). | Documentación. |
| `schema.sql` | Incluye el tracker completo + permisos de la API para **todas** las tablas. | Instalaciones desde cero. |
| `package.json` | Scripts `npm test` y `npm run test:ui`. **No se agregaron dependencias.** | Correr las pruebas. |

`Estantes.jsx` y `Sagas.jsx` **no se tocaron**: usan `listarLecturasPorLibro`, que ahora devuelve solo los terminados.
`scripts/python/*` tampoco: sus inserts (libro + perfil) siguen siendo «terminado» por el valor por defecto.
`index.css` no se modificó (los estilos nuevos están en `tracker.css`).

## 2. Cambios de comportamiento que vas a notar

- **Un libro en curso ya no es «leído».** En el catálogo aparece «Leyendo» (antes de esto no existía el concepto). «Solo leídos»
  no lo incluye; «Sin leer» sí (todavía no lo terminaste).
- **«Marcar como leído» sobre un libro que se está leyendo lo termina.** Pone fecha de fin = hoy y el progreso en 100 % si se sabe
  el total de páginas, y conserva las sesiones. *(Este era un bug latente: la función vieja ignoraba el error «ya existe», así que
  con el tracker la pantalla habría dicho «marcado» sin cambiar nada. La prueba contra la base real lo confirma.)*
- **«Marcar como leído» sobre un libro sin lectura previa** lo crea como terminado **sin fecha**: no se inventa cuándo lo leíste
  (si lo importaste de a muchos, no se llena el mes actual con fechas falsas). Se puede completar en el detalle («Editar fechas»).
- **Quitar una lectura** (o marcar como no leído) **borra también sus sesiones**. Si las hay, la app lo avisa con el número exacto y
  pide confirmación. Antes, el atajo del catálogo borraba sin preguntar; ahora solo pregunta cuando de verdad se pierde algo.
- **Más de 1000 lecturas:** antes, las consultas de lecturas se cortaban en 1000 sin avisar (con 5 perfiles se llega rápido).
  Ahora se paginan.

## 3. Verificación

| Capa | Resultado |
|---|---|
| **SQL**: modelo, RLS, cascadas, permisos — sobre una base con tu esquema **anterior** + migraciones, sobre datos existentes | ✅ 10 pruebas |
| **SQL**: las migraciones corridas por segunda vez | ✅ idempotentes |
| **SQL**: instalación nueva con solo `schema.sql` | ✅ mismas pruebas; y el esquema resultante es **idéntico** al de la base migrada (195 elementos comparados: columnas, restricciones, índices, políticas, triggers, funciones y permisos) |
| **Unitarias** (cálculos, validaciones, cronómetro) | ✅ 47/47 en 4 husos horarios |
| **Interfaz** en DOM simulado | ✅ 24/24 en 3 husos. Las 9 nuevas cubren: menú y rutas, indicador del cronómetro entre pantallas, insignias del catálogo, filtro, «Empezar a leer», libro ya terminado, marcar/quitar con confirmación, y la ficha del libro. |
| **Capa de datos real** (`supabase-js` → PostgREST → Postgres) | ✅ 12/12. Las 4 nuevas prueban las funciones **existentes** modificadas, incluida la paginación con más de 1100 lecturas. |
| Build de producción | ✅ |

**Las pruebas detectan los errores que corrigen.** Reintroduje a propósito tres de ellos contra la base real y cada uno hizo fallar
la prueba correcta: (1) el `marcarLeidoPor` viejo, (2) la consulta sin paginar, (3) las estadísticas contando lo que está en curso.
En la interfaz, quitar la confirmación de borrado también hizo fallar su prueba. Restaurado, todo vuelve a pasar.

**Peso en la app** (producción): el bloque principal pasa de 461 KB a 496 KB (de 130,6 a 141,8 KB comprimido, +11 KB) y las dos
páginas del tracker (~15 KB comprimido) se descargan solo al abrirlas. El CSS crece 3 KB comprimido.

## 4. Hallazgos que no arreglé (no eran parte del pedido)

- `listarLibros()` y la consulta de libros de `obtenerEstadisticas` no paginan: con **más de 1000 libros** el catálogo se
  cortaría. Hoy tenés 343, así que no afecta, pero conviene saberlo.
- `schema.sql` (la instalación desde cero) no otorgaba permisos de la API a las tablas viejas, algo que desde el 30/10/2026
  hace falta en proyectos nuevos. **Esto sí lo agregué** (bloque final de permisos), porque estaba tocando ese archivo y sin eso una
  instalación nueva no habría funcionado.

## 5. Para poner en producción (orden)

1. `migration_12.sql` en el SQL Editor de Supabase. 2. `migration_13_opcional_endurecer_lecturas.sql` (recomendada).
3. **Recién después**, desplegar esta versión de la app. 4. Volver a correr `00-verificar-esquema.sql` y revisar la consulta 8
(permisos).

## 6. Qué falta (Etapa 5)

- **Prueba visual y en celular**, que no puedo hacer yo (no tengo navegador): aspecto, comodidad del cronómetro, el calendario
  en pantalla chica y los formularios. Te dejo una lista corta de comprobaciones manuales.
- Probar contra **tu** Supabase real (las pruebas usaron el mismo motor, no tu proyecto).
- Informe final con el listado completo que pediste (funcionalidades, archivos, cambios en Supabase, migraciones, pruebas y pendientes).
