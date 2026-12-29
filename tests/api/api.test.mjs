// Prueba de la capa de datos REAL (src/lib/seguimiento.js + supabase-js) contra
// PostgREST + Postgres con migration_12/13 aplicadas. Verifica lo que ni las
// pruebas SQL ni las de interfaz pueden: la forma exacta de las consultas
// (embeds, filtros sobre tablas relacionadas, rpc, upsert, count), los códigos
// de error que llegan a la app, el aislamiento entre usuarios vía JWT y la
// paginación con el tope de filas del servidor.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { firmarJWT, usarJWT } from './cliente.js'
import * as seg from '../../src/lib/seguimiento.js'
import * as lec from '../../src/lib/lecturas.js'
import * as lib from '../../src/lib/libros.js'
import { mensajeDeError } from '../../src/lib/errores.js'
import { fechaLocalISO, sumarDias } from '../../src/lib/fechas.js'

const sql = (consulta) => execFileSync(process.env.PSQL ?? 'psql', ['-X', '-q', '-t', '-A', '-d', process.env.DB_NAME ?? 'bib_api', '-c', consulta], { encoding: 'utf8' }).trim()

const UA = 'a0000000-0000-0000-0000-000000000001'
const UB = 'b0000000-0000-0000-0000-000000000001'
const A1 = 'a0000000-0000-0000-0000-0000000000a1' // perfil "Lolo"
const A2 = 'a0000000-0000-0000-0000-0000000000a2' // perfil "Mamá"
const B1 = 'b0000000-0000-0000-0000-0000000000a1'
const DUNE = 'a0000000-0000-0000-0000-0000000000b1' // 600 págs
const SINPAG = 'a0000000-0000-0000-0000-0000000000b2' // sin total
const LIBRO_B = 'b0000000-0000-0000-0000-0000000000b1'
const hoy = fechaLocalISO()
const jwtA = firmarJWT({ role: 'authenticated', sub: UA })
const jwtB = firmarJWT({ role: 'authenticated', sub: UB })
const jwtAnon = firmarJWT({ role: 'anon' })

async function rechazo(promesa) {
  try { await promesa } catch (e) { return e }
  assert.fail('se esperaba un error y la operación anduvo')
}

test.before(() => {
  sql(`delete from sesiones_lectura; delete from objetivos_lectura; delete from lecturas; delete from libros; delete from perfiles; delete from auth.users;`)
  sql(`insert into auth.users (id, email) values ('${UA}','a@t'),('${UB}','b@t');
       insert into perfiles (id,user_id,nombre) values ('${A1}','${UA}','Lolo'),('${A2}','${UA}','Mamá'),('${B1}','${UB}','Otro');
       insert into libros (id,user_id,titulo,paginas,genero) values
         ('${DUNE}','${UA}','Dune',600,'Ciencia ficción'),('${SINPAG}','${UA}','Sin páginas',null,null),('${LIBRO_B}','${UB}','Libro de B',100,null);`)
})

test('flujo completo del dueño: empezar, sesión, progreso, objetivo y terminar', async () => {
  usarJWT(jwtA)
  const l = await seg.iniciarLectura({ libroId: DUNE, perfilId: A1, estado: 'leyendo', fechaInicio: sumarDias(hoy, -3), formato: 'ebook' })
  assert.equal(l.estado, 'leyendo'); assert.equal(l.pagina_actual, 0); assert.equal(l.formato, 'ebook'); assert.equal(l.fecha_inicio, sumarDias(hoy, -3))
  assert.equal((await seg.iniciarLectura({ libroId: DUNE, perfilId: A1 })).id, l.id, 'idempotente: no duplica')

  const s = await seg.registrarSesion({ lecturaId: l.id, fecha: hoy, paginaInicial: 0, paginaFinal: 30, duracionSegundos: 3600, inicioEn: new Date(Date.now() - 3600e3).toISOString(), finEn: new Date().toISOString(), notas: ' buena ', origen: 'cronometro' })
  assert.equal(s.paginas_leidas, 30); assert.equal(Number(s.paginas_por_hora), 30); assert.equal(s.notas, 'buena'); assert.equal(s.origen, 'cronometro')

  const lec = await seg.obtenerLectura(l.id)
  assert.equal(lec.pagina_actual, 30, 'la RPC avanzó la lectura en la misma transacción')
  assert.equal(lec.libros.titulo, 'Dune'); assert.equal(lec.libros.paginas, 600, 'el embed de libros trae las páginas')

  assert.equal((await seg.listarLecturasDePerfil(A1)).length, 1)
  assert.equal(await seg.contarSesionesDeLectura(l.id), 1)

  await seg.actualizarProgreso(l.id, 120)
  assert.equal((await seg.obtenerLectura(l.id)).pagina_actual, 120)

  // objetivo: upsert del mismo día reemplaza; otro perfil tiene el suyo
  await seg.guardarObjetivo(A1, 30, hoy)
  await seg.guardarObjetivo(A1, 45, hoy)
  await seg.guardarObjetivo(A1, 20, sumarDias(hoy, -10))
  await seg.guardarObjetivo(A2, 15, hoy)
  const obj = await seg.obtenerObjetivos(A1)
  assert.deepEqual(obj.map((o) => [o.vigente_desde, o.minutos_diarios]), [[sumarDias(hoy, -10), 20], [hoy, 45]])
  assert.equal((await seg.obtenerObjetivos(A2)).length, 1)

  await seg.editarNotasSesion(s.id, 'otra nota')
  assert.equal((await seg.listarSesionesDeLectura(l.id))[0].notas, 'otra nota')

  // terminar / reabrir / por leer
  const e = await rechazo(seg.terminarLectura(l.id, { fechaFin: sumarDias(hoy, -9), paginaActual: 600 }))
  assert.equal(e.code, '23514', 'fecha_fin anterior a fecha_inicio la rechaza la base de datos')
  await seg.terminarLectura(l.id, { fechaFin: hoy, paginaActual: 600, puntuacion: 4.5, resena: 'Genial' })
  let t = await seg.obtenerLectura(l.id)
  assert.deepEqual([t.estado, t.fecha_fin, t.pagina_actual, Number(t.puntuacion), t.resena], ['terminado', hoy, 600, 4.5, 'Genial'])
  const yaTerminado = await rechazo(seg.iniciarLectura({ libroId: DUNE, perfilId: A1 }))
  assert.equal(yaTerminado.code, '23505'); assert.match(mensajeDeError(yaTerminado), /terminado/)
  await seg.reabrirLectura(l.id)
  t = await seg.obtenerLectura(l.id)
  assert.deepEqual([t.estado, t.fecha_fin, Number(t.puntuacion)], ['leyendo', null, 4.5], 'reabrir conserva la puntuación')
  await seg.pasarAPorLeer(l.id)
  assert.equal((await seg.obtenerLectura(l.id)).estado, 'por_leer')
  await seg.iniciarLectura({ libroId: DUNE, perfilId: A1, estado: 'leyendo', fechaInicio: hoy })
  assert.equal((await seg.obtenerLectura(l.id)).estado, 'leyendo')
})

test('las listas por perfil nunca mezclan perfiles (filtro sobre tabla relacionada)', async () => {
  usarJWT(jwtA)
  const l2 = await seg.iniciarLectura({ libroId: DUNE, perfilId: A2, fechaInicio: hoy }) // mismo libro, otro perfil
  await seg.registrarSesion({ lecturaId: l2.id, fecha: hoy, paginaInicial: 0, paginaFinal: 7, duracionSegundos: 600 })
  const de1 = await seg.listarSesionesDePerfil(A1)
  const de2 = await seg.listarSesionesDePerfil(A2)
  assert.equal(de2.length, 1); assert.equal(de2[0].paginas_leidas, 7)
  assert.ok(de1.length >= 1 && de1.every((s) => s.lectura_id !== l2.id), 'las sesiones de Mamá no aparecen en las de Lolo')
  assert.equal((await seg.listarLecturasDePerfil(A2)).length, 1)
})

test('códigos y mensajes de error tal como llegan a la app', async () => {
  usarJWT(jwtA)
  const l = (await seg.listarLecturasDePerfil(A1))[0]
  let e = await rechazo(seg.registrarSesion({ lecturaId: l.id, fecha: hoy, paginaInicial: 590, paginaFinal: 601, duracionSegundos: 600 }))
  assert.equal(e.code, '23514'); assert.match(mensajeDeError(e), /supera el total de páginas/)
  e = await rechazo(seg.registrarSesion({ lecturaId: l.id, fecha: hoy, paginaInicial: 5, paginaFinal: 4, duracionSegundos: 600 }))
  assert.equal(e.code, '23514'); assert.match(mensajeDeError(e), /no es válido/, 'CHECK genérico => mensaje genérico, no el técnico')
  e = await rechazo(seg.registrarSesion({ lecturaId: l.id, fecha: hoy, paginaInicial: 0, paginaFinal: 5, duracionSegundos: 0 }))
  assert.equal(e.code, '23514')
  e = await rechazo(seg.registrarSesion({ lecturaId: '00000000-0000-0000-0000-00000000ffff', fecha: hoy, paginaInicial: 0, paginaFinal: 5, duracionSegundos: 60 }))
  assert.equal(e.code, 'P0002'); assert.match(mensajeDeError(e), /No encontramos/)
  e = await rechazo(seg.actualizarProgreso(l.id, 601))
  assert.equal(e.code, '23514'); assert.match(mensajeDeError(e), /supera el total/)
})

test('total de páginas: solo se completa si estaba vacío, nunca pisa', async () => {
  usarJWT(jwtA)
  assert.equal(await seg.guardarPaginasTotales(SINPAG, 320), true)
  assert.equal(await seg.guardarPaginasTotales(SINPAG, 999), false, 'segunda vez: no pisa')
  assert.equal(await seg.guardarPaginasTotales(DUNE, 1), false, 'libro con páginas: no cambia')
  assert.equal(sql(`select paginas from libros where id='${SINPAG}'`), '320')
  assert.equal(sql(`select paginas from libros where id='${DUNE}'`), '600')
})

test('aislamiento: otro usuario no ve, no escribe y no puede colgarse de datos ajenos', async () => {
  usarJWT(jwtB)
  assert.deepEqual(await seg.listarLecturasDePerfil(A1), [])
  assert.deepEqual(await seg.listarSesionesDePerfil(A1), [])
  assert.deepEqual(await seg.obtenerObjetivos(A1), [])
  const lecturaDeA = sql(`select id from lecturas where perfil_id='${A1}' limit 1`)
  assert.equal(await seg.obtenerLectura(lecturaDeA), null)
  assert.equal((await rechazo(seg.registrarSesion({ lecturaId: lecturaDeA, fecha: hoy, paginaInicial: 0, paginaFinal: 5, duracionSegundos: 60 }))).code, 'P0002')
  assert.equal((await rechazo(seg.guardarObjetivo(A1, 99, hoy))).code, '42501')
  assert.equal((await rechazo(seg.iniciarLectura({ libroId: DUNE, perfilId: B1 }))).code, 'P0002', 'libro ajeno')
  assert.equal((await rechazo(seg.iniciarLectura({ libroId: LIBRO_B, perfilId: A1 }))).code, 'P0002', 'perfil ajeno')
  await seg.eliminarSesion('00000000-0000-0000-0000-00000000ffff') // no hace nada, no falla
  assert.equal(sql(`select count(*) from sesiones_lectura`) !== '0', true, 'nada de A se borró')
  // B sí puede con lo suyo
  const lb = await seg.iniciarLectura({ libroId: LIBRO_B, perfilId: B1, fechaInicio: hoy })
  assert.equal(lb.estado, 'leyendo')
})

test('un usuario sin sesión (anon) no tiene acceso a las tablas del tracker', async () => {
  usarJWT(jwtAnon)
  const e = await rechazo(seg.listarSesionesDeLectura('a0000000-0000-0000-0000-0000000000c1'))
  assert.equal(e.code, '42501', 'sin GRANT para anon: permission denied')
})

test('borrar sesión / lectura: el historial se va con la lectura (cascada)', async () => {
  usarJWT(jwtA)
  const l = (await seg.listarLecturasDePerfil(A2))[0]
  assert.equal(await seg.contarSesionesDeLectura(l.id), 1)
  const [s] = await seg.listarSesionesDeLectura(l.id)
  await seg.eliminarSesion(s.id)
  assert.equal(await seg.contarSesionesDeLectura(l.id), 0)
  await seg.registrarSesion({ lecturaId: l.id, fecha: hoy, paginaInicial: 7, paginaFinal: 9, duracionSegundos: 120 })
  await seg.eliminarLectura(l.id)
  assert.equal(sql(`select count(*) from sesiones_lectura where lectura_id='${l.id}'`), '0')
  assert.equal(await seg.obtenerLectura(l.id), null)
})

test('paginación: con tope de 1000 filas en el servidor se traen TODAS las sesiones', async () => {
  const lectura = sql(`select id from lecturas where perfil_id='${A1}' limit 1`)
  sql(`insert into sesiones_lectura (user_id, lectura_id, fecha, pagina_inicial, pagina_final, duracion_segundos)
       select '${UA}', '${lectura}', current_date - (g % 700), 0, 1, 60 + g from generate_series(1, 2300) g`)
  const total = Number(sql(`select count(*) from sesiones_lectura s join lecturas l on l.id = s.lectura_id where l.perfil_id='${A1}'`))
  usarJWT(jwtA)
  const t0 = Date.now()
  const todas = await seg.listarSesionesDePerfil(A1)
  assert.equal(todas.length, total, `trajo ${todas.length} de ${total}`)
  assert.ok(total > 2300, 'hay más de 2300 (más que 2 tandas del tope)')
  assert.equal(new Set(todas.map((s) => s.id)).size, total, 'sin duplicados ni huecos entre páginas')
  console.log(`   (${total} sesiones traídas en ${Date.now() - t0} ms)`)
  // y sin paginar, el servidor SÍ cortaría en 1000: se comprueba que el tope está activo
  const crudo = await (await fetch(`${process.env.API_URL ?? 'http://127.0.0.1:3000'}/sesiones_lectura?select=id`, { headers: { Authorization: `Bearer ${jwtA}` } })).json()
  assert.equal(crudo.length, 1000, 'el servidor de prueba corta en 1000, igual que Supabase por defecto')
})

// =========================================================================
// Etapa 4: las funciones EXISTENTES que ahora tienen que distinguir leído / en curso
// =========================================================================
const D1 = 'a0000000-0000-0000-0000-0000000000d1' // 100 págs: se está leyendo y tiene una sesión
const D2 = 'a0000000-0000-0000-0000-0000000000d2' // sin total de páginas: por leer
const D3 = 'a0000000-0000-0000-0000-0000000000d3' // 50 págs: se marca leído directo
const D4 = 'a0000000-0000-0000-0000-0000000000d4' // sin total de páginas: se está leyendo
const lecturaDe = (libro, perfil = A1) => sql(`select row_to_json(l) from lecturas l where libro_id='${libro}' and perfil_id='${perfil}'`)
const fila = (libro, perfil = A1) => { const t = lecturaDe(libro, perfil); return t ? JSON.parse(t) : null }

test('lecturas.js: solo lo TERMINADO cuenta como leído (en curso y por leer no)', async () => {
  sql(`delete from libros where id in ('${D1}','${D2}','${D3}','${D4}');
       insert into libros (id,user_id,titulo,paginas,genero) values
        ('${D1}','${UA}','D1',100,'Novela'),('${D2}','${UA}','D2',null,null),('${D3}','${UA}','D3',50,'Novela'),('${D4}','${UA}','D4',null,null);`)
  usarJWT(jwtA)
  const l1 = await seg.iniciarLectura({ libroId: D1, perfilId: A1, fechaInicio: sumarDias(hoy, -2) })
  await seg.registrarSesion({ lecturaId: l1.id, fecha: hoy, paginaInicial: 0, paginaFinal: 40, duracionSegundos: 1800 })
  await seg.iniciarLectura({ libroId: D2, perfilId: A1, estado: 'por_leer' })
  await seg.iniciarLectura({ libroId: D4, perfilId: A1, fechaInicio: hoy })
  await lec.marcarLeidoPor(D3, A1) // libro sin lectura previa

  const leidos = await lec.listarLecturasPorLibro()
  assert.deepEqual(leidos[D3], [A1], 'el marcado directo figura como leído')
  for (const id of [D1, D2, D4]) assert.equal(leidos[id], undefined, 'en curso / por leer NO es leído')

  const { leidos: l, leyendo, filas } = await lec.listarLecturasPorLibroConEstado()
  assert.deepEqual(l[D3], [A1]); assert.deepEqual(leyendo[D1], [A1]); assert.deepEqual(leyendo[D4], [A1])
  assert.equal(leyendo[D2], undefined)
  assert.equal(filas.find((f) => f.libro_id === D2).estado, 'por_leer')
  assert.deepEqual(Object.keys(filas[0]).sort(), ['estado', 'id', 'libro_id', 'perfil_id'])

  // estadísticas = lo que dice la base de datos contando SOLO terminadas
  const e = await lib.obtenerEstadisticas()
  const esperadoLeidos = Number(sql(`select count(distinct libro_id) from lecturas where estado='terminado' and user_id='${UA}'`))
  const esperadoLecturas = Number(sql(`select count(*) from lecturas where estado='terminado' and user_id='${UA}'`))
  const esperadoPaginas = Number(sql(`select coalesce(sum(distinct_l.paginas),0) from (select distinct b.id, b.paginas from lecturas l join libros b on b.id=l.libro_id where l.estado='terminado' and l.user_id='${UA}') distinct_l`))
  assert.equal(e.leidos, esperadoLeidos); assert.equal(e.cantidadLecturas, esperadoLecturas); assert.equal(e.paginasLeidas, esperadoPaginas)
  assert.equal(e.sinLeer, e.total - e.leidos)

  const porPerfil = (await lec.obtenerEstadisticasPorPerfil()).find((x) => x.perfil.id === A1)
  assert.equal(porPerfil.librosLeidos, Number(sql(`select count(*) from lecturas where estado='terminado' and perfil_id='${A1}'`)))
  assert.equal(porPerfil.paginasLeidas, Number(sql(`select coalesce(sum(b.paginas),0) from lecturas l join libros b on b.id=l.libro_id where l.estado='terminado' and l.perfil_id='${A1}'`)))

  const deD3 = await lec.listarLecturasDeLibro(D3)
  assert.equal(deD3.length, 1); assert.equal(deD3[0].estado, 'terminado'); assert.equal(deD3[0].libros.paginas, 50, 'trae el total de páginas del libro')
})

test('marcarLeidoPor: termina la lectura en curso (no la ignora), conserva las sesiones y es idempotente', async () => {
  usarJWT(jwtA)
  const antes = fila(D1)
  assert.equal(antes.estado, 'leyendo')
  await lec.marcarLeidoPor(D1, A1)
  const d = fila(D1)
  assert.deepEqual([d.estado, d.fecha_fin, d.pagina_actual], ['terminado', hoy, 100], 'terminó hoy y el progreso quedó al 100 %')
  assert.equal(await seg.contarSesionesDeLectura(d.id), 1, 'las sesiones se conservan')
  await lec.marcarLeidoPor(D1, A1) // otra vez
  assert.equal(sql(`select count(*) from lecturas where libro_id='${D1}' and perfil_id='${A1}'`), '1', 'sin duplicar')
  assert.equal(fila(D1).fecha_fin, hoy)

  await lec.marcarLeidoPor(D2, A1) // por leer => terminado, sin inventar fecha
  const p = fila(D2)
  assert.deepEqual([p.estado, p.fecha_fin, p.pagina_actual], ['terminado', null, null])

  await lec.marcarLeidoPor(D4, A1) // en curso en un libro sin total de páginas
  const q = fila(D4)
  assert.deepEqual([q.estado, q.fecha_fin, q.pagina_actual], ['terminado', hoy, 0], 'sin total no inventa un progreso')
})

test('quitarLecturaDe: borra la lectura y sus sesiones; el aviso previo cuenta las sesiones reales', async () => {
  usarJWT(jwtA)
  const d = fila(D1)
  assert.equal(await seg.contarSesionesDeLectura(d.id), 1)
  await lec.quitarLecturaDe(D1, A1)
  assert.equal(fila(D1), null)
  assert.equal(sql(`select count(*) from sesiones_lectura where lectura_id='${d.id}'`), '0', 'cascada')
  const { leidos } = await lec.listarLecturasPorLibroConEstado()
  assert.equal(leidos[D1], undefined)
})

test('libros leídos: con más de 1000 lecturas el mapa no se trunca (antes se cortaba sin avisar)', async () => {
  sql(`insert into libros (id,user_id,titulo,paginas)
       select ('c' || lpad(to_hex(g), 7, '0') || '-0000-0000-0000-000000000000')::uuid, '${UA}', 'masivo ' || g, 10 from generate_series(1, 1100) g;
       insert into lecturas (user_id, libro_id, perfil_id, estado)
       select '${UA}', id, '${A1}', 'terminado' from libros where titulo like 'masivo %'`)
  usarJWT(jwtA)
  const esperado = Number(sql(`select count(distinct libro_id) from lecturas where estado='terminado' and user_id='${UA}'`))
  assert.ok(esperado > 1100)
  const leidos = await lec.listarLecturasPorLibro()
  assert.equal(Object.keys(leidos).length, esperado, `devolvió ${Object.keys(leidos).length} de ${esperado}`)
  const e = await lec.obtenerEstadisticasPorPerfil()
  assert.equal(e.find((x) => x.perfil.id === A1).librosLeidos, Number(sql(`select count(*) from lecturas where estado='terminado' and perfil_id='${A1}'`)))
  sql(`delete from libros where titulo like 'masivo %'`)
})
