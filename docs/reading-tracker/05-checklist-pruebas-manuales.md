# Reading Tracker — Qué verificar vos en testeo

Todo lo que se puede comprobar con programas ya está probado (ver `06-informe-final.md`). Esta lista es **lo que solo
una persona con tu Supabase y tu celular puede confirmar**. Tiempo estimado: ~45 minutos (30 en la compu, 15 en el celular).

Cómo leerla: las secciones **1 a 4 son críticas** (datos y seguridad): si algo falla, parás y me avisás. La sección **5
(celular)** es donde más probable es que aparezca algo, porque es lo único que no pude ver. Marcá cada casilla.

---

## 0. Antes de empezar

- [ ] **Copia de seguridad.** Exportá desde el panel de Supabase las tablas `libros`, `lecturas` y `perfiles`. La migración
  no borra ni cambia nada existente, pero la copia no cuesta nada. (Si algo saliera muy mal, existe
  `docs/reading-tracker/deshacer_reading_tracker.sql`, probado: ver `06-informe-final.md`.)
- [ ] **Línea base.** Antes de migrar, anotá de la página **Estadísticas** actual: *libros leídos* total y por perfil.
  Anotá también el resultado de `select count(*) from lecturas;` (en tu caso debería ser **285**).
- [ ] **Perfil descartable.** Creá un perfil llamado **«Prueba»** en *Perfiles*. Todas las pruebas de escritura las hacés ahí;
  con los perfiles reales solo mirás. Al final lo borrás.
- [ ] Tené a mano **un libro con páginas cargadas** (ideal: 300 páginas, así coinciden los números de abajo) y **uno sin
  páginas** (tenés 124 así).

## 1. Migración en Supabase (críticas)

Hacelo **en este orden**, y recién después desplegá la app nueva.

1. [ ] Correr `migration_12.sql` en el SQL Editor → debería terminar sin errores. *Si da error, no sigas: pasame el mensaje
   completo. Es seguro volver a correrla (es idempotente).*
2. [ ] Correr `migration_13_opcional_endurecer_lecturas.sql` → sin errores.
3. [ ] `select estado, count(*) from lecturas group by estado;` → **una sola fila: `terminado` = 285** (tu total). Si aparece
   cualquier otro estado, o el número cambió, **parar y avisarme**.
4. [ ] Volver a correr `00-verificar-esquema.sql`, consulta **8** (permisos): para `sesiones_lectura` y `objetivos_lectura`
   tiene que figurar `authenticated` con SELECT, INSERT, UPDATE y DELETE, y **no** tiene que figurar `anon`.
5. [ ] Página **Estadísticas** de la app (la vieja, sin tocar): *libros leídos* total y por perfil **idénticos a la línea base**.

## 2. Tus datos existentes siguen intactos (solo mirar, con perfiles reales)

- [ ] **Catálogo:** el filtro «Solo leídos» muestra la misma cantidad que antes. **Ningún** libro figura «Leyendo».
- [ ] **Ficha de un libro que ya tenías leído:** «¿Quién lo leyó?» igual que antes, con su puntuación y su reseña.
- [ ] **Reading Tracker → cada perfil real:** «Terminados (N)» coincide con los libros que ese perfil leyó; «Leyendo ahora» está
  vacío; en *Resumen general* dice «**N sin fecha de fin**» (son tus lecturas anteriores al tracker: es lo esperado).
- [ ] En el detalle de una lectura vieja: «Finalización: sin fecha». Con **Editar fechas** poné una fecha de hace unos meses →
  ese libro aparece en las estadísticas de ese mes/año. *(Después podés dejarla o quitarla.)*
- [ ] Un libro **sin páginas cargadas**: se puede empezar y registrar una sesión; la app ofrece cargar el total (opcional). Si lo
  cargás, queda guardado también en la ficha del libro. Si el libro **ya** tenía páginas, la app nunca las cambia.

## 3. Recorrido con el perfil «Prueba» (con valores esperados)

Usá un libro de **300 páginas**. Elegí el perfil «Prueba» arriba a la derecha.

| # | Hacé esto | Tenés que ver |
|---|---|---|
| 1 | **Objetivo diario** → «Definir objetivo» → `0` | Error «de 1 en adelante». No guarda. |
| 2 | Objetivo → `60` | «0 / 60 min hoy», «0 %», «te faltan 60 min» |
| 3 | **+ Empezar lectura** → buscá el libro escribiendo sin tildes → «Empezar a leerlo» | Aparece en «Leyendo ahora», «Página 0 de 300 · 0 %» |
| 4 | **Registrar sesión** → dejá todo vacío → Guardar | Errores en rojo bajo cada campo; no se guarda |
| 5 | Sesión: hoy, página inicial 0, final **301**, 30 min | «El libro tiene 300 páginas» |
| 6 | Sesión: hoy, 0 → **20**, **30** min (mirá la vista previa) | «20 páginas · 40 pág/h» → Guardar |
| 7 | Sesión: hoy, 20 → **50**, **45** min | Guardar |
| 8 | Mirá la tarjeta y el objetivo | «Página 50 de 300 · **16 %**», «**1 h 15 min** en 2 sesiones». Objetivo: «**75 / 60 min hoy**», «**125 %**», «¡Objetivo cumplido!» |
| 9 | *Resumen general* | Páginas leídas **50**; tiempo **1 h 15 min**; páginas por día **50**; duración promedio **38 min**; racha actual **1 día**; récord **1 día**; leyendo ahora **1** |
| 10 | *Estadísticas por período* → «Todo» | Velocidad promedio **40 pág/h**; sesiones **2**; «1 día con lectura» |
| 11 | *Calendario* → tocá el cuadrado de hoy | Se ven las 2 sesiones; el cuadrado de hoy tiene un puntito (objetivo cumplido) |
| 12 | Abrí el detalle del libro (tocá el título) | Velocidad **40 pág/h**; «Tiempo estimado para terminar» **~6 h 15 min**; historial con 2 sesiones |
| 13 | En el detalle: «Actualizar página actual» → `400` | «El libro tiene 300 páginas». Con `60` → guarda («Página 60 de 300 · 20 %») |
| 14 | **▶ Cronómetro** → dejalo 1 minuto → **⏸ Pausar** → esperá 1 minuto más → **▶ Reanudar** | El reloj no avanza durante la pausa. En el menú lateral aparece **⏱ con el tiempo** y te sigue a otras pantallas |
| 15 | **Recargá la página (F5)** con el cronómetro corriendo, y otra vez cerrando la pestaña y abriéndola | El tiempo sigue **donde corresponde** (lo que estuvo cerrado cuenta si estaba corriendo) |
| 16 | **■ Finalizar** → página final `70`, escribí una nota → Guardar | La sesión aparece en el historial como «⏱ cronómetro», con las horas de inicio y fin; el tiempo coincide con lo que mediste |
| 17 | **Marcar como terminado** → hoy, puntuación `4,5`, reseña «Muy bueno» | «Página 300 de 300 · 100 %», estado Terminado |
| 18 | **Ficha del libro** (en el catálogo) | «¿Quién lo leyó?»: **✓ Prueba** con puntuación 4,5 y la reseña (se sincronizó solo) |
| 19 | *Estadísticas por período* → «Mes» (el actual) | Libros terminados **1** (ya sumó el que terminaste); la comparación con el mes anterior muestra una variación positiva, con el tiempo en horas y minutos (no en segundos) |
| 20 | **Reabrir lectura** | Vuelve a «Leyendo»; la puntuación y las sesiones se conservan |
| 21 | Catálogo → menú ⋯ del libro → **Empezar a leer** (en un libro *sin* lectura) | Elegís el perfil; después el libro muestra la insignia **«Leyendo»** sin recargar |
| 22 | Catálogo → filtro «Más filtros» → **«Leyendo ahora»** | Solo los libros que alguien está leyendo |

## 4. Aislamiento y seguridad (críticas)

- [ ] **Entre perfiles.** Con «Prueba» ya cargado, cambiá el selector a un perfil real: **no** aparecen las sesiones, ni el objetivo,
  ni los puntos del calendario, ni los libros de «Prueba». Al volver a «Prueba», todo sigue ahí. Recargá la página: recuerda el
  último perfil elegido.
- [ ] **Sin sesión.** En una ventana privada sin ingresar, abrí la app: ves la pantalla de ingreso, no tus datos.
- [ ] **Entre cuentas** *(solo si tenés una segunda cuenta)*: copiá la dirección de un detalle (`/lecturas/…`), ingresá con la otra
  cuenta y pegala: tiene que decir **«No encontramos esta lectura»**. Su Reading Tracker no muestra nada de la primera cuenta.
- [ ] **Eliminar con aviso.** Intentá eliminar el perfil «Prueba» (al final de todo): el aviso debe mencionar sesiones y objetivo diario.

## 5. En el celular (lo único que no pude ver)

Probá con el mismo perfil «Prueba». Anotá cualquier cosa que se vea cortada, chica o incómoda.

**Cronómetro (lo más importante)**
- [ ] Los botones **Pausar / Finalizar / Iniciar** son grandes y se tocan cómodo con una mano. El reloj se lee bien.
- [ ] Iniciá el cronómetro, **bloqueá la pantalla 2–3 minutos**, desbloqueá: el tiempo tiene que ser el real (≈ 2–3 min más), no
  quedarse en el valor de antes.
- [ ] Con el cronómetro corriendo, **cerrá el navegador por completo**, volvé a abrir la app: el cronómetro sigue ahí.
- [ ] **Sin conexión:** activá el modo avión, finalizá una sesión → Guardar. Tiene que decir que no pudo comunicarse y ofrecer
  «Guardar en este dispositivo…». Aparece el aviso «Tenés 1 sesión sin guardar». Desactivá el modo avión → **Reintentar** → se guarda y el aviso desaparece.

**Formularios**
- [ ] Al abrir «Registrar sesión» o «Terminar lectura» el **teclado no tapa** el botón Guardar (se puede desplazar el formulario).
- [ ] Al tocar un campo numérico **no se hace zoom** de pantalla (iPhone) y se abre el teclado numérico.
- [ ] El buscador de «Empezar lectura» lista tus libros, se desplaza bien y se elige con un toque.

**Pantallas**
- [ ] **Dashboard:** las tarjetas, el objetivo y el cronómetro se apilan en una columna sin cortarse; nada se sale por la derecha.
- [ ] **Calendario:** se desplaza hacia los costados con el dedo, abre mostrando la semana de hoy, y tocar un día muestra sus sesiones.
- [ ] **Gráficos:** las barras de los 12 meses se leen; en la vista «Mes» (31 barras) no se pisan las etiquetas.
- [ ] **Menú lateral** (hamburguesa): «Reading Tracker» se ve completo y el indicador ⏱ no se corta ni empuja el texto.
- [ ] **Títulos y nombres largos** (probá con un libro de título muy largo): no rompen la tarjeta ni el encabezado.
- [ ] **Girá el celular** (horizontal) en el cronómetro y en el calendario: sigue usable.
- [ ] En una **tablet o ventana mediana** (700–1000 px): el cronómetro y el objetivo se acomodan sin superponerse.
- [ ] **Velocidad:** el dashboard de un perfil con mucho historial carga en pocos segundos.

## 6. Limpieza

- [ ] Borrá el perfil «Prueba» (el aviso menciona las sesiones). Después: `select count(*) from sesiones_lectura;` y
  `select count(*) from objetivos_lectura;` → vuelven a lo que tenías (0 si no usaste los reales).
- [ ] Si probaste «Editar fechas» en una lectura real y no querés dejarla, volvé a vaciarla.

## 7. Si algo falla, mandame

1. **Qué hacías** (pantalla y pasos) y **qué esperabas ver**.
2. **Captura** de lo que viste (en el celular, captura de pantalla).
3. El **mensaje de error en pantalla**, si hay.
4. Si podés: en la compu, tecla **F12 → pestaña Console**, y copiá las líneas en rojo (empiezan con el nombre de la función,
   por ejemplo `cargarDatos (ReadingTracker):`). Eso me dice exactamente qué consulta falló.

## 8. Dónde sospecho que puede aparecer algo

Es lo que más miraría yo, porque es donde el código está probado pero **el aspecto no lo vi**:

1. **Calendario en celular** (tamaño de los cuadrados y desplazamiento).
2. **Cronómetro con pantalla bloqueada** en iPhone (el cálculo no depende de que la pestaña siga activa, pero no lo probé en un dispositivo).
3. **Modales largos** (Terminar lectura, Sesión manual) en pantallas chicas con el teclado abierto.
4. **Títulos largos** en las tarjetas y en la lista de «Empezar lectura».
5. **Gráfico de 31 barras** (vista «Mes») en pantallas angostas.
6. **Primera carga** tras desplegar: las dos páginas del tracker se descargan al abrirlas, así que puede verse un «Cargando…» breve.

## 9. Criterio de aprobación

- **Aprobado** si pasan las secciones 1 a 4 completas y en la 5 no hay nada que impida usar el cronómetro y registrar sesiones.
- Cosas de aspecto (espaciados, tamaños) no bloquean: las anotás y las ajusto en una vuelta corta.
- **No aprobado** si cambió algún número de tu línea base (sección 1), si se ve información de otro perfil o cuenta, o si el
  cronómetro pierde una sesión.
